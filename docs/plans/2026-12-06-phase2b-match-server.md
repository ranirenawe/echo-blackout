# Phase 2b: Online match rooms, matchmaking and netcode (server side) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Players connected over WebSocket can press Find match, get matched (with bots filling empty slots after 15 s), and play a full server-run match that sends each player only what their team can see, ending with rewards saved to their account. Proven with headless WebSocket clients; the browser client comes in 2c.

**Architecture:** `shared/net/protocol.ts` defines and validates every message (JSON). `server/game/` holds a `Room` (one match: runs the shared `tick` at 60 Hz, sends a per-player fog-filtered snapshot every 3 ticks), a `Matchmaker` (one queue per mode), and `server/ws.ts` which authenticates sockets and routes messages. Time is injected (`Clock`), so tests step rooms and queues instantly.

**Tech Stack:** `ws` 8, existing Fastify app and `Db`, shared simulation.

**Spec:** `docs/design/online-multiplayer.md` §2, §4, §7.3, §7.4, §7.5 (rewards on server), §8.

## Global Constraints

- Server simulates at 60 Hz (`TPS`), snapshots every 3 ticks (20/s).
- Queue: start when full, or 15 s after the first player joined, filling empty slots with bots. Bots get ordinary names and outfits, not labeled.
- Ranked: match players within ±1 tier (`tierOf`) at first; any tier after 7.5 s. RP changes only if the enemy team had at least one other human; otherwise `rpDelta = 0` (XP and coins still given).
- Pick phase: 10 s per player; no pick = random (`resolvePickPhase`).
- Disconnect: a bot takes over immediately; rejoining within 60 s puts you back. A ranked leave counts as a loss. Surrender counts as a loss.
- Online matches can't be paused.
- Fog: a player's snapshot never contains an enemy entity, echo, decoy or bullet their team can't see (`teamSees`). Sound/flash events (`shot`, `step`) still leak position, as in the game's rules.
- WebSocket origin must equal `ALLOWED_ORIGIN`; the session token is sent in the first message (`hello`), never in the URL.
- Input messages: at most 90/s per connection (60 expected); more → connection closed.
- Rewards are computed and saved on the server only (`computeRewards` + `grantRewards`).

## Review Focus

1. A player who disconnects mid-loop: their character keeps playing as a bot, the match still ends, and they still get (loss/win) rewards saved; rejoining within 60 s resumes control.
2. Two sockets for the same account (two tabs): the second `hello` replaces the first; the account can't be in two queues or two seats.
3. Garbage, oversized or out-of-order messages never throw inside the room loop (one bad client must not stop a match for others).
4. A player queued in one mode who leaves the queue (cancel or disconnect) is not put into a match later.
5. Snapshots during `replay`/`pick`/`rewind` states, and after match end, don't crash and don't leak hidden enemies.

---

### Task 1: Humans in chosen slots; deterministic shuffles

**Files:** Modify `shared/sim/match.ts`, `shared/sim/tick.ts`, `shared/sim/upgrades.ts`, `shared/sim/drops.ts`, `shared/types.ts`, `shared/rng.ts`, `client/game/controller.ts` · Test: `tests/sim.test.ts`, `tests/rng.test.ts`

**Interfaces:**
- Produces: `PlayerSetup` gains `slot: number`. `Game.humans: number` → `Game.humanSlots: number[]`. `createMatch({ queue, seed, humans })` puts each human in `h.slot`; every other slot is a bot whose loadout is `botLoadout(rng, <loadout of a random human>)`. `shuffle<T>(rng, arr): T[]` (Fisher–Yates, copy) in `shared/rng.ts` replaces every `sort(() => rng() - 0.5)`.
- `tick` records dead humans via `g.humanSlots.includes(e.slot)`; `enterPickPhase` offers cards to each slot in `humanSlots`.

- [ ] **Step 1: Tests:** `createMatch` with humans in slots 0 and 1 of queue `blackout` → slot 1 is team 1 and named after the second human; with humans at slots 0 and 2 of `duo` → names land in slots 0 and 2, `humanSlots = [0, 2]`, slots 1 and 3 are bots; entering the pick phase gives `offers` keys `[0, 2]`. `shuffle` with a counting RNG calls it exactly `arr.length - 1` times, and returns a permutation.
- [ ] **Step 2: Run** `npx vitest run tests/sim.test.ts tests/rng.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.** The offline controller passes `slot: 0`.
- [ ] **Step 4: Run** full unit suite + `npm run test:e2e` — Expected: pass (offline unchanged).
- [ ] **Step 5: Commit** `Let a match place human players in any slot`

### Task 2: Protocol

**Files:** Create `shared/net/protocol.ts` · Test: `tests/protocol.test.ts`

**Interfaces — Produces:**
- `ClientMsg` = `{t:'hello', token}` | `{t:'queue', queue}` | `{t:'cancel'}` | `{t:'input', seq, i: Input}` | `{t:'pick', index}` | `{t:'surrender'}` | `{t:'ping', at}`
- `ServerMsg` = `{t:'welcome', user}` | `{t:'queued', queue, since}` | `{t:'start', match: MatchInfo}` | `{t:'snap', s: NetSnapshot}` | `{t:'pick', offers: {id,name,desc}[], endsAt}` | `{t:'end', rewards: Rewards, levelsGained, profile}` | `{t:'pong', at}` | `{t:'error', code}`
- `MatchInfo { id, queue, mode, slot, team, slots: {name, team, look, trail}[], tps: 60 }`
- `NetSnapshot { tick, state, loop, score, ack, me: NetActor|null, actors: NetActor[], bullets: NetBullet[], drops, barriers, zones, events: SimEvent[], timeLeft }` — `ack` = last input `seq` the server applied for this player.
- `parseClientMsg(raw: string): ClientMsg | null` — null for non-JSON, unknown `t`, wrong types, numbers not finite, strings > 64 chars, `raw.length > 1024`. `Input` fields clamped (`mx,my` to −1..1).

- [ ] **Step 1: Tests:** valid messages round-trip; `'{'`, `'{"t":"nope"}'`, input with `mx: "1"`, `aim: NaN` (as `null`), a 2 KB string → null; `mx: 5` → clamped to 1.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS. **Step 5: Commit** `Define the online message protocol`

### Task 3: Fog-filtered snapshots

**Files:** Create `server/game/snapshot.ts` · Test: `tests/server/snapshot.test.ts`

**Interfaces:**
- Consumes: `teamSees(g, team, x, y, tgt)`, `NetSnapshot`.
- Produces: `buildSnapshot(g: Game, slot: number, ack: number, sinceTick: number): NetSnapshot` — own team's actors always; enemy actors, echoes, decoys and bullets only if `teamSees`; events with `tick >= sinceTick`, minus `hit`/`kill` details about hidden enemies' positions except what the rules leak (`shot`, `step`, and events involving the viewer's team).

- [ ] **Step 1: Tests (the fog test):** run a seeded `blackout` match with bot inputs for 3000 ticks; at every 3rd tick, for slot 0, every enemy in the snapshot must satisfy `teamSees(g, 0, …)` at that tick, and every enemy that `teamSees` is present; own actor always present; snapshots during `replay` and `pick` and `over` don't throw. Size check: a snapshot JSON is under 4 KB.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS. **Step 5: Commit** `Send each player only what their team can see`

### Task 4: Match room

**Files:** Create `server/game/room.ts`, `server/game/clock.ts` · Test: `tests/server/room.test.ts`

**Interfaces:**
- `interface Clock { now(): number; every(ms: number, fn: () => void): () => void; after(ms: number, fn: () => void): () => void }` — `realClock`, and `manualClock()` with `advance(ms)` for tests.
- `interface Seat { userId: string; name: string; slot: number; profile: Profile; send(m: ServerMsg): void | null /* null = disconnected */ }`
- `class Room { constructor(opts: { queue, seed, seats: Seat[], clock: Clock, onEnd(results: SeatResult[]): Promise<void> }); input(userId, seq, i); pick(userId, index); surrender(userId); disconnect(userId); reconnect(userId, send): boolean; readonly over: boolean }`
- `SeatResult { userId, slot, rewards: Rewards }` — `rpDelta` forced to 0 when no human on the enemy team; leavers in ranked get the loss rewards.

- [ ] **Step 1: Tests (manual clock):** a 1v1 with one seat runs to `matchEnd` when the seat sends nothing (bot plays it) and `onEnd` gets a result; seat receives `start`, then a `snap` every 3 ticks; inputs with `seq` lower than the last applied are ignored and `ack` reflects the highest; pick phase: no pick for 10 s → match continues; disconnect then `reconnect` within 60 s resumes `snap` messages, after 60 s `reconnect` returns false; `surrender` ends with a loss; a `send` that throws does not stop the room; ranked with two humans on opposite teams keeps `rpDelta`, with one human it's 0.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** (inputs: latest per slot applied each tick; a disconnected seat is simply absent from the input map). **Step 4: Run** — PASS. **Step 5: Commit** `Run online matches in server rooms`

### Task 5: Matchmaker

**Files:** Create `server/game/matchmaker.ts` · Test: `tests/server/matchmaker.test.ts`

**Interfaces:**
- `class Matchmaker { constructor(opts: { clock: Clock, startRoom(queue: string, seats: Omit<Seat,'slot'>[] → assigned slots): void }); join(p: { userId, name, profile, send }, queue): void; leave(userId): void; queueOf(userId): string | null }`
- Slot assignment: humans alternate teams (team 0 first slot, then team 1 first slot, …); arena slots 0..3 in order.

- [ ] **Step 1: Tests:** 2 joins on `blackout` → room starts at once with 2 humans in slots 0 and 1; 1 join → nothing for 14.9 s, a room with 1 human at 15 s; `duo` with 3 joins → starts at 15 s with humans in slots 0, 2, 1 (teams 0, 1, 0); leave before 15 s → no room; joining a second queue moves you out of the first; ranked `solo`: RP 0 and RP 450 don't match before 7.5 s, do match after; each player gets `queued` on join.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS. **Step 5: Commit** `Add matchmaking with bot fill after 15 seconds`

### Task 6: WebSocket endpoint

**Files:** Create `server/ws.ts` · Modify `server/app.ts` (attach to `app.server`, `/play`), `server/main.ts`, `package.json` (`ws`, `@types/ws`) · Test: `tests/server/ws.test.ts`

**Interfaces:**
- `attachGame(app, { db, allowedOrigin, clock })` — on upgrade at `/play`: reject other origins (403); first message must be `hello` within 5 s with a valid token (`userForToken`) else close 4001; then routes `queue`/`cancel` to the Matchmaker and `input`/`pick`/`surrender` to the player's Room; a second socket for the same user closes the first (4002) and takes over its seat/queue; on room end: `grantRewards` per human seat, one `matches` row, then send `end` with the new profile.
- Input flood: > 90 `input` messages within any 1 s window → close 4008.

- [ ] **Step 1: Tests** (server on port 0, `ws` clients): wrong origin refused; no hello → closed 4001; bad token → 4001; two clients queue `blackout` → both get `start` with different slots and teams, then `snap`s; a second socket for the same token closes the first with 4002; 200 inputs in a burst → 4008; invalid JSON doesn't close the socket (gets `error`).
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS. **Step 5: Commit** `Add the WebSocket game endpoint`

### Task 7: Full match end to end + load check

**Files:** Create `tests/server/fullmatch.test.ts`, `scripts/loadtest.ts` · Modify `package.json` (`loadtest`), `README.md` (online architecture, protocol, how fog is enforced, load numbers)

- [ ] **Step 1: Test:** two headless clients (guests via HTTP) queue `blackout`, play with random inputs, all on a manual clock advanced as fast as possible, until `end`; both get `end`; `/me` profiles show XP > 0 and exactly one has a win; `matches` has one row; one client disconnects mid-match and the other still gets `end`.
- [ ] **Step 2: Run** — expected to pass once Tasks 1–6 are in; if it passes on first run, prove it can fail by breaking `grantRewards` wiring, then restore (ledger it).
- [ ] **Step 3:** `scripts/loadtest.ts`: start N rooms of bots-only seats on the real clock in-process, report mean/p99 tick time and the N where a tick exceeds 16.7 ms; put the numbers in the README.
- [ ] **Step 4: Run** everything (both databases), build, e2e. **Step 5: Commit** `Test a full online match end to end`
