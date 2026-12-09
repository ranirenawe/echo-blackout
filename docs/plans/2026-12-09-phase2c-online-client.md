# Phase 2c: Online play in the browser — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the browser, a player gets a guest account automatically, presses **Find match**, waits in a queue screen, and plays an online match that feels as responsive as offline (own movement predicted, everyone else smooth), with upgrade picks, the end screen and shop/tree progress all coming from the server. Proven by an end-to-end test with two real browser tabs playing each other.

**Architecture:** `client/net/` holds the HTTP API client, a reconnecting `GameSocket`, and `NetView`, which turns snapshots into a `Game`-shaped object so the existing renderer, HUD and effects draw online matches unchanged. `NetView` remaps the viewer's team and slot to 0 (the renderer's "you"), interpolates other actors 100 ms in the past, and predicts your own movement with the shared `moveEntity`, reconciling on each snapshot. The controller gets an online driver next to the offline one.

**Tech Stack:** existing client (TypeScript, Canvas 2D), browser `fetch`/`WebSocket`, `ws` in Node tests, Playwright for two-tab e2e.

**Spec:** `docs/design/online-multiplayer.md` §2, §4 (anti-goal: online must not feel worse than offline), §7.3, §7.5, §8.

## Global Constraints

- Online needs `VITE_SERVER_URL` at build time. **When it is unset, the game behaves exactly as today** (offline, local profile, rewards) — the live site keeps working until 2d sets the URL.
- When it is set: progress lives on the server (`/me`); shop, tree, loadout and settings go through the API; **offline practice gives no rewards**; v1 local progress is not imported.
- Inputs are sent every simulation tick (60/s) with an increasing `seq`; the client never sends more than 60/s (server limit 90).
- Other actors are drawn 100 ms (6 ticks) behind the newest snapshot, interpolated between the two snapshots around that time.
- Your own character: predicted with the same movement code as the server; on each snapshot, reset to the server state and replay inputs newer than `ack`.
- Online matches can't be paused: Esc opens a menu (Resume / Surrender) while the match keeps running.
- Display names: 3–16 letters, numbers, `_`, unique, and a basic word filter (server-side).
- The session token lives in `localStorage` (`eb.token`); it is never put in a URL.

## Review Focus

1. Packet loss / late snapshots: interpolation must hold the last known position (no snapping to 0,0, no NaN) when the buffer runs dry, and recover when snapshots resume.
2. A player on team 1 (or arena slot 3) sees themselves as "you" with the right colours, score order, light cones and kill-cam; the perspective remap must cover every field the HUD reads.
3. Connection drops mid-match: a "Reconnecting…" banner, automatic rejoin within 60 s, prediction history reset (seq restarts at 0 after reconnect).
4. The server URL is unreachable or the token is invalid/expired: the client gets a fresh guest account or falls back to "Online unavailable" — never a broken menu.
5. Offline mode with `VITE_SERVER_URL` unset is byte-for-byte the same behaviour as before (existing e2e + soak stay green).

---

### Task 1: Shared movement function

**Files:** Modify `shared/sim/simulation.ts` · Test: `tests/sim.test.ts`

**Interfaces:** Produces `moveEntity(g: Pick<Game, 'world'>, e: Entity, inp: Input): boolean` (speed, sneak, dash, position, walk, collision, history, facing, light; returns true when a footstep would sound). `stepEntity` calls it and keeps everything else (events, cooldowns, skills, shooting).

- [ ] **Step 1: Test** — record a fingerprint (positions/hp of every actor after 4000 ticks, seeds 1–3, blackout + duo + arena) **before** the change and assert it is unchanged after; a test that `moveEntity` with a fixed input sequence ends where `stepEntity` does for the same entity.
- [ ] **Step 2: Run** — fingerprint test passes on the current code (it pins behaviour); the `moveEntity` test fails (missing export).
- [ ] **Step 3: Implement.** **Step 4: Run** both + full suite. **Step 5: Commit** `Split movement out of the simulation step for client prediction`

### Task 2: Snapshot fields the HUD needs

**Files:** Modify `shared/net/protocol.ts`, `server/game/snapshot.ts` · Test: `tests/server/snapshot.test.ts`

**Interfaces:** `NetSnapshot` gains `sudden: boolean`, `kill: { killer: number; victim: number } | null` (actor ids, only in `replay`), `owned: string[]` (your own upgrades), `echoes: number[]` (echo count per team), `rewindT: number`, `frozen: number[]`.

- [ ] **Step 1: Tests:** after a pick, `owned` lists the picked card; during `replay` `kill` names two ids, otherwise null; `echoes` matches `g.echoRecs` per team; snapshots still < 4 KB. **Step 2–4** RED → implement → GREEN. **Step 5: Commit** `Send the HUD's match details in snapshots`

### Task 3: API client and reconnecting socket

**Files:** Create `client/net/api.ts`, `client/net/socket.ts`, `client/net/config.ts` · Test: `tests/server/client-net.test.ts` (runs the real server)

**Interfaces:**
- `SERVER_URL: string | null` (from `import.meta.env.VITE_SERVER_URL`, trailing slash removed; `null` when unset).
- `class Api { constructor(base: string, store: { get(): string | null; set(t: string | null): void }); ensureGuest(): Promise<{ user; profile }>` (uses the stored token, or creates a guest when there is none or it gets 401); `act(act, id)`, `settings(patch)`, `rename(name)` → `{ profile }` or throws `ApiError(code)` }
- `class GameSocket { constructor(url: string, token: () => string | null, opts?: { WebSocketImpl?, backoffMs?: number[] }); on(type, fn); send(m: ClientMsg); close(); readonly state: 'connecting'|'open'|'reconnecting'|'closed'; rtt: number }` — sends `hello` on every (re)connect; reconnects with backoff 0.5/1/2/4 s; stops on close code 4001/4002; pings every 2 s for `rtt`.

- [ ] **Step 1: Tests** (server on port 0, `ws` as `WebSocketImpl` with the allowed origin): `ensureGuest` creates and stores a token, then reuses it; with a stored token that the server deleted it makes a new guest; `act` with no coins throws `ApiError('cannot')`; the socket gets `welcome`, reconnects after the server side drops it (state goes `reconnecting` → `open` and `hello` is resent), stops after 4002; `rtt` becomes a number.
- [ ] **Step 2–4** RED → implement → GREEN. **Step 5: Commit** `Add the browser API client and reconnecting game socket`

### Task 4: NetView — prediction, interpolation, perspective

**Files:** Create `client/net/netView.ts` · Test: `tests/netview.test.ts`

**Interfaces:**
- `class NetView { constructor(info: MatchInfo); readonly g: Game; onSnapshot(s: NetSnapshot, arrivedAt: number): void; localInput(i: Input): number /* returns seq */; frame(now: number): void /* updates g for rendering */; drainEvents(): SimEvent[]; resetPrediction(): void }`
- `g` looks like a local match to the renderer: `g.player` is you (team 0, slot 0 after remap), `g.bots` everyone else by remapped slot, `g.echoes`, `g.decoys`, `g.bullets`, `g.drops`, `g.barriers`, `g.zones`, `g.score` (remapped), `g.state`, `g.loop`, `g.sudden`, `g.kill`, `g.owned[0]`, `g.echoRecs` counts, `g.frozen`, `g.snaps` (kill-cam frames recorded from interpolated views), `g.world` (built from the map id + barriers).
- `remapTeam(team, myTeam)` / `remapSlot(slot, mySlot)`: swap the viewer's value with 0, everything else unchanged.

- [ ] **Step 1: Tests** (an in-process `Room` on the manual clock, messages delivered through a 80 ms-delay pipe, the NetView fed by it):
  - predicted own position stays within 2 px of the server's after each reconciliation while walking into walls and dashing (no rubber-banding when client and server agree);
  - when the server disagrees (input dropped on purpose), the next snapshot corrects within one reconciliation;
  - other actors never move more than (max speed × 3.2 dash × frame time + 1 px) between frames; with snapshots paused for 500 ms nothing becomes NaN and the last position is held, then motion resumes;
  - viewer in slot 1 (team 1) of a 1v1: `g.player.team === 0`, `g.score` is `[my score, their score]`, the enemy is `team 1`; arena slot 3 → `g.player.slot === 0`;
  - kill-cam: after a kill, `g.state === 'replay'` and `g.snaps` holds ≥ 120 frames with the victim in them.
- [ ] **Step 2–4** RED → implement → GREEN. **Step 5: Commit** `Predict, interpolate and remap online matches for the renderer`

### Task 5: Online match in the controller, HUD and screens

**Files:** Modify `client/game/controller.ts`, `client/input/keyboard.ts`, `client/render/hud.ts`, `client/render/scene.ts`, `client/main.ts`, `index.html` (reconnecting banner) · Create `client/game/online.ts` · Test: `e2e/online.spec.ts` (Task 7 runs it end to end; here: unit tests where logic is pure)

**Interfaces:** `startOnlineMatch(info: MatchInfo, sock: GameSocket)`; `runTick()` calls the online driver when an online match is active: read input → `NetView.localInput` → `sock.send({t:'input'})`; `NetView.frame` each render; events from `drainEvents()` go to the same `applyEvents`. Server `pick` → the existing pick screen with a countdown from `msLeft`, keys 1–3 send `{t:'pick'}`. Server `end` → the existing end screen built from the server's `rewards`, `levelsGained`, and `PROFILE` replaced by the returned profile. Esc → menu without pausing. Space doesn't skip the kill-cam online. HUD: opponent text shows names instead of "vs bot (gun, skill)"; upgrades from `g.owned[0]`.

- [ ] **Step 1: Tests:** a vitest for `pickCountdown(msLeft, elapsed)` text and for the end-screen title from server rewards (`win`/`loss`/`draw`/arena place).
- [ ] **Step 2–4** RED → implement → GREEN; offline e2e + soak still pass. **Step 5: Commit** `Play online matches in the browser`

### Task 6: Menu: Find match, queue screen, account, server progress

**Files:** Modify `client/ui/hub.ts`, `client/ui/pages.ts`, `client/core/profile.ts`, `client/ui/settings.ts`, `index.html`, `client/style.css`, `server/names.ts` (word filter) · Create `client/ui/account.ts`, `client/core/progressStore.ts` · Test: `tests/progress-store.test.ts`, `tests/server/auth.test.ts`

**Interfaces:**
- `progressStore.apply(action): Promise<boolean>` — offline (no server URL): `applyAction` + `saveProfile` (today's behaviour); online: optimistic `applyAction` then `Api.act`, replace `PROFILE` with the server's profile (or roll back on error with a toast).
- Play page: online → **Find match** (selected mode) and **Practice vs bots** (no rewards, says so); offline build → today's **Play**.
- Queue overlay: mode name, elapsed seconds, "Bots join at 0:15", **Cancel**.
- Account chip (top right): name, "Guest" tag, rename field with server errors shown (`bad_name`, `name_taken`).
- Server: names containing a filtered word (small list in `server/names.ts`, case-insensitive, also with digits as letters: 0→o, 1→i, 3→e, 4→a, 5→s) → 400 `bad_name`.

- [ ] **Step 1: Tests:** progressStore offline = old behaviour; online = calls the API and adopts the server profile, rolls back on `cannot`; server rejects `B4dW0rd`-style names.
- [ ] **Step 2–4** RED → implement → GREEN. **Step 5: Commit** `Add Find match, the queue screen and the account panel`

### Task 7: Two browsers play each other (e2e) + docs

**Files:** Create `e2e/online.spec.ts` · Modify `playwright.config.ts` (second web server: `npm run server` with PGlite in a temp dir; Vite with `VITE_SERVER_URL=http://localhost:8787` on port 5174 for the online project, the existing offline project unchanged on 5173), `.github/workflows/ci.yml`, `README.md` (netcode section: prediction/reconciliation/interpolation, screenshots of the queue and online HUD)

- [ ] **Step 1: Test:** two browser contexts open the online build, each gets a guest name, both press Find match on BLACKOUT, both see the match start within 3 s, the HUD shows the other's name, a few seconds of movement in one tab moves that player in the other tab (read via the dev hook `__dbg`), one surrenders through Esc → both reach an end screen; no console errors in either tab.
- [ ] **Step 2: Run** — FAIL until wiring is complete; fix and re-run until it passes; then prove it can fail (e.g. break the input send) and restore.
- [ ] **Step 3:** screenshots for the README; README netcode section.
- [ ] **Step 4: Run** everything: unit (both databases), build, both e2e projects. **Step 5: Commit** `Test two browsers playing each other online`
