# Phase 1: Shared Simulation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the game simulation runnable without a browser (on a Node server, many matches at once), with no visible change to the offline game.

**Architecture:** Split the code into `shared/` (simulation, AI, geometry, data, types) and `client/` (everything that touches the DOM, canvas, audio or the saved profile). The simulation stops using module-level globals and stops calling presentation code: every function receives the match state explicitly, randomness comes from a seeded generator on the match, and the sim reports what happened through a typed event list that the client turns into sound, particles, popups and screens.

**Tech Stack:** TypeScript 5 (strict), Vite 6, Vitest 3, Playwright 1.63.

**Spec:** `docs/design/online-multiplayer.md` (sections 7.1, 7.2, 8, phase 1 of 9)

## Global Constraints

- Offline gameplay must be unchanged: same rules, numbers, AI behaviour, visuals and sounds. The existing e2e tests (`e2e/menus.spec.ts`, `e2e/soak.spec.ts`) and unit tests stay green at the end of every task.
- Nothing in `shared/` may import from `client/`, touch `window`, `document`, `localStorage`, `performance`, canvas, or Web Audio, or call `Math.random`. (Checked by a test in Task 7.)
- `tsc` strict with the current flags (`noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`) passes after every task.
- Commits are authored as `Rani Renawe <271217264+ranirenawe@users.noreply.github.com>` (already set in the repo's git config), unsigned, with no AI attribution lines.
- Production build contains no debug hooks (`window.__dbg`, `window.__autopilot`), same as today.

## Review Focus

1. **Two matches at once** must not share any state (walls, barriers, RNG, visibility cache). A test in Task 4 runs two matches interleaved and compares each to a solo run with the same seed.
2. **Starting a second match after the first** (Play again, back to menu then Play) must not leak effects, barriers or echoes from the previous match. Covered by Task 5's client test and the existing menu e2e test.
3. **Kill-cam replay and the upgrade pick screen** must still appear after a kill (they move from sim-driven DOM calls to events). Task 6 adds an e2e assertion that `#pick` becomes visible after a loop ends.
4. **Sounds that depend on who made them** (your own shots quieter for echoes, your own footsteps quiet, "killsting" only for your kills) must keep the same rules once they come from events. Task 5's mapping test asserts each case.
5. **Arena respawn and spawn protection** run through the same refactored tick. The soak test already covers arena; Task 7's Node soak includes arena too.

---

## File structure after this phase

```
shared/
  types.ts                  (moved from src/types.ts; Game loses visual fields, gains events/rng/world)
  rng.ts                    NEW  seeded RNG
  events.ts                 NEW  SimEvent union
  config/*                  (moved from src/config; cosmetics.ts keeps only data, trail particles move to client)
  world/world.ts            NEW  World object (replaces world/walls.ts globals)
  world/geometry.ts         (moved; functions take a World)
  stats.ts                  NEW  buildStats, botLoadout, xpNeed (moved out of core/profile.ts)
  sim/match.ts              createMatch, startLoop, endRound, afterRound, finishMatch, respawn
  sim/tick.ts, simulation.ts, ai.ts, skills.ts, drops.ts, upgrades.ts, visibility.ts
  sim/rewards.ts            NEW  computeRewards (pure)
client/
  main.ts, style.css, debug.ts, env.d.ts
  core/dom.ts, core/profile.ts (load/save/apply rewards)
  game/controller.ts        NEW  owns the current match, runs ticks, routes events, shows screens
  game/fx.ts                NEW  event -> sound/particles/popups/shake (replaces src/game/effects.ts)
  audio/, input/, render/, ui/  (moved from src/)
tests/   unit tests (paths updated) + new ones
e2e/     unchanged specs, updated hooks
```

Shared types used across tasks (defined in Task 2 and Task 3, listed here so every task sees them):

```ts
// shared/rng.ts
export type Rng = () => number;                       // uniform [0, 1)
export function createRng(seed: number): Rng;         // mulberry32
export function pick<T>(rng: Rng, arr: readonly T[]): T;

// shared/world/world.ts
export interface World { id: string; w: number; h: number; walls: Rect[]; spawns: Spawn[]; spawnPool?: [number, number][];
  dropSpots: [number, number][]; segsStatic: Seg[]; segs: Seg[]; allWalls: Rect[]; }
export function createWorld(mapId: string): World;
export function setBarriers(world: World, barriers: { x: number; y: number; w: number; h: number }[]): void;

// shared/events.ts  (every event carries the tick it happened on)
export type SimEvent =
  | { type: 'shot'; tick: number; by: number; x: number; y: number; ang: number; gun: string; echo: boolean }
  | { type: 'step'; tick: number; by: number; x: number; y: number; echo: boolean }
  | { type: 'wallHit'; tick: number; x: number; y: number; ang: number }
  | { type: 'hit'; tick: number; target: number; by: number; x: number; y: number; ang: number; kind: 'flesh' | 'shield' | 'protected' | 'echo' | 'late' }
  | { type: 'kill'; tick: number; victim: number; killer: number; x: number; y: number; vx: number; vy: number }
  | { type: 'echoDown'; tick: number; target: number; x: number; y: number }
  | { type: 'decoyPop'; tick: number; target: number; x: number; y: number }
  | { type: 'skill'; tick: number; by: number; skill: string; x: number; y: number; tx?: number; ty?: number }
  | { type: 'dropSpawn'; tick: number; drop: string; x: number; y: number }
  | { type: 'dropPick'; tick: number; drop: string; by: number; x: number; y: number }
  | { type: 'respawn'; tick: number; by: number; x: number; y: number }
  | { type: 'pickPhase'; tick: number }
  | { type: 'loopStart'; tick: number; loop: number }
  | { type: 'rewind'; tick: number }
  | { type: 'matchEnd'; tick: number };
```

Every `Actor` gets a stable numeric `id: number` (unique within a match, assigned by `nextId(game)`), used by events and by the visibility cache (replacing `__id`).

---

### Task 1: Split the repo into `shared/` and `client/`

Pure move: no logic changes. Gets the boundary in place so later diffs are small.

**Files:**
- Move: `src/config/*`, `src/types.ts`, `src/world/*` → `shared/…` (same file names)
- Move: everything else in `src/` → `client/…` (same relative paths); `src/game/*` → `client/game/*` for now (moves to `shared/sim` in Task 4)
- Modify: `index.html` (`/src/main.ts` → `/client/main.ts`), `tsconfig.json` (`include`), all import paths, `tests/*.test.ts`, `README.md` architecture tree
- Test: existing suites

**Interfaces:**
- Produces: the directory layout above; no signature changes.

- [ ] **Step 1:** `git mv` the files as listed; update every relative import (`tsc` lists the broken ones).
- [ ] **Step 2:** Run `npm run typecheck && npm test && npm run build && npm run test:e2e`. Expected: all pass, same counts as before (27 unit, 3 e2e).
- [ ] **Step 3:** Commit: `git commit -m "Split code into shared/ and client/"`

---

### Task 2: Seeded RNG and per-match World

**Files:**
- Create: `shared/rng.ts`, `shared/world/world.ts`
- Delete: `shared/world/walls.ts`
- Modify: `shared/world/geometry.ts` (every function takes `world: World` as its first parameter), `shared/types.ts` (`Game` gains `world: World; rng: Rng`), every caller in `client/game/*` and `client/render/*` (use `G.world`), `shared/stats.ts` (create: move `buildStats`, `botLoadout`, `xpNeed` from `client/core/profile.ts`; `botLoadout(rng: Rng, profile: { nodes: string[]; gun: string })`)
- Test: `tests/geometry.test.ts` (update to `createWorld`), `tests/rng.test.ts` (new), `tests/progression.test.ts` (import from `shared/stats`)

**Interfaces:**
- Produces: `createRng`, `pick`, `World`, `createWorld`, `setBarriers` (signatures in the header); geometry: `castRay(world, ox, oy, dx, dy, max)`, `los(world, ax, ay, bx, by)`, `inWall(world, x, y)`, `collide(world, e)`, `angDiff(a, b)` (unchanged).

- [ ] **Step 1: Write failing tests** in `tests/rng.test.ts`:
  - `createRng(42)` twice produces identical first 100 values; `createRng(43)` differs in the first value.
  - every value is `>= 0` and `< 1` over 10 000 draws.
  - `pick(createRng(1), ['a','b','c'])` returns an element of the array, and 3 000 picks hit each element at least 800 times.
  And in `tests/geometry.test.ts`: replace `setMap('blackout')` with `const world = createWorld('blackout')`; add **`two worlds are independent`**: `setBarriers(a, [{x:140,y:80,w:20,h:40}])` makes `los(a,100,100,200,100)` false while `los(b,100,100,200,100)` stays true.
- [ ] **Step 2:** `npx vitest run` → FAIL (modules missing).
- [ ] **Step 3:** Implement `shared/rng.ts` (mulberry32, same constants as `rng()` in `client/render/world.ts`, which then imports it) and `shared/world/world.ts`; convert geometry to take a `World`.
- [ ] **Step 4:** Wire it: `newMatch` creates `G.world = createWorld(mode)` and `G.rng = createRng(seed)` with `seed = Math.floor(Math.random() * 2**31)` chosen in the client; replace every `Math.random()` in `client/game/*` and `shared/` with `G.rng()` / `pick(G.rng, …)`, except visual-only particle randomness in `client/game/effects.ts` (stays client-side). `emitTrail` and trail particles move to `client/render/trails.ts`.
- [ ] **Step 5:** `npm run typecheck && npm test && npm run test:e2e` → all pass.
- [ ] **Step 6:** Commit: `git commit -m "Add seeded RNG and per-match World"`

---

### Task 3: Simulation events instead of presentation calls

**Files:**
- Create: `shared/events.ts` (the `SimEvent` union from the header), `client/game/fx.ts`
- Modify: `client/game/simulation.ts`, `skills.ts`, `drops.ts`, `match.ts` (`respawn`), `tick.ts`, `upgrades.ts`: every `sfx`, `burst`, `cone`, `smoke`, `ring`, `onKill`, `toast`, `G.shake`, `G.hurt` call is replaced by `emit(G, event)`
- Modify: `shared/types.ts`: `Game` gains `events: SimEvent[]` and `nextId: number`; `Actor` gains `id: number`; **remove** `parts, rings, tparts, corpses, decals, popups, toasts, trails, shake, hurt` from `Game` (they move to the `Fx` store)
- Delete: `client/game/effects.ts` (its contents move into `fx.ts`)
- Test: `tests/fx.test.ts` (new)

**Interfaces:**
- Consumes: `World`, `Rng` from Task 2.
- Produces:
  - `emit(g: Game, e: SimEvent): void` in `shared/events.ts` (pushes to `g.events`).
  - `client/game/fx.ts`: `interface Fx { parts; rings; tparts; corpses; decals; popups; toasts; trails; shake: number; hurt: number }` (same element types as today), `createFx(): Fx`, `applyEvents(fx: Fx, g: Game, events: SimEvent[], viewer: number): void` (viewer = your actor id), `stepFx(fx: Fx): void`.
  - Render functions read effects from the `Fx` store instead of `G`.

- [ ] **Step 1: Write failing tests** in `tests/fx.test.ts`, calling `applyEvents` with a stub `sfx` (inject via `setSound(fn)` exported from `fx.ts`):
  - `shot` by the viewer → sound `shot` with `vol 1`; `shot` with `echo: true` → `vol 0.55`; viewer's shot sets `fx.shake >= 1.5`.
  - `step` by the viewer → `vol 0.35`; by an echo → `0.25`; by anyone else → `0.8`.
  - `hit` on the viewer with `kind 'flesh'` → sound `hurt`, `fx.shake === 9`, `fx.hurt === 1`; on someone else → sound `hit` at (x, y).
  - `kill` where killer is the viewer → sounds `kill` and `killsting`, popup text starts with `ELIMINATED `; where the viewer is the victim → popup starts with `ELIMINATED BY`.
  - `dropSpawn` → one toast `"<DROP NAME> dropped"`; toasts never exceed 3.
- [ ] **Step 2:** `npx vitest run tests/fx.test.ts` → FAIL.
- [ ] **Step 3:** Implement `fx.ts` by moving each removed presentation call into the matching event handler, with the same numbers (particle counts, colors, volumes, `maxD`) as the code it replaces. The kill/toast/arena-score text rules come from the old `simulation.ts` lines 82–87.
- [ ] **Step 4:** Client main loop: after each `tick()`, `applyEvents(fx, G, G.events, G.player.id); G.events.length = 0`; `stepFx(fx)` once per tick.
- [ ] **Step 5:** `npm run typecheck && npm test && npm run test:e2e` → all pass. Play one Blackout and one Arena match in `npm run dev` and compare by eye with the live site: shots, hits, kill popups, drops, skills and screen shake look and sound the same.
- [ ] **Step 6:** Commit: `git commit -m "Report simulation events instead of drawing and playing sounds"`

---

### Task 4: No global match state; move the simulation into `shared/sim`

**Files:**
- Move: `client/game/{tick,simulation,ai,skills,drops,upgrades,match}.ts` → `shared/sim/`; `client/game/helpers.ts` → split (`who` → `shared/sim/names.ts`; `lookOf`, `inZone` → client and `shared/sim/visibility.ts`)
- Create: `shared/sim/visibility.ts` (`teamSees` and the per-tick cache, moved out of `ai.ts`)
- Modify: every function in `shared/sim/*` takes `g: Game` as its first parameter; no module imports `G`
- Create: `client/game/controller.ts` (holds `export let G: Game | null`, `setMatch`, `clearMatch`; everything the client used to import from `game/match`)
- Test: `tests/sim.test.ts` (new)

**Interfaces:**
- Consumes: `emit`, `SimEvent` (Task 3), `World`/`Rng` (Task 2).
- Produces (all in `shared/sim/`):
  - `interface PlayerSetup { name: string; loadout: { nodes: string[]; gun: string; skill: string }; trail: string; look: Look | null }`
  - `createMatch(opts: { queue: string; seed: number; humans: PlayerSetup[] }): Game` (slot 0..humans.length-1 are humans, the rest bots via `botLoadout(g.rng, humans[0].loadout)`; in phase 1 `humans.length === 1`)
  - `tick(g: Game, inputs: Map<number, Input>): void` (inputs keyed by slot; slots without an input use `botInput`)
  - `botInput(g: Game, b: Entity): Input`, `teamSees(g: Game, team: number, x: number, y: number, tgt?: Actor): boolean`
  - `drawUpgrades(g: Game, slot: number): Upgrade[]`, `choosePick(g: Game, slot: number, index: number): void`, `resolvePickPhase(g: Game): void` (bots pick, `loop++`, state `rewind`)
  - Game state values unchanged: `'play' | 'pick' | 'replay' | 'rewind' | 'paused' | 'over'`.

- [ ] **Step 1: Write failing tests** in `tests/sim.test.ts` (Node, no DOM):
  - **`a full Blackout match runs headless`**: `createMatch({queue:'blackout', seed:7, humans:[setup]})`; loop `tick(g, new Map())` (every slot bot-driven), auto-choosing `choosePick(g, 0, 0)` + `resolvePickPhase(g)` whenever `g.state === 'pick'` and skipping replays (`g.state === 'replay'` → `afterRound(g)`), up to 80 000 ticks → `g.state === 'over'`.
  - **`same seed, same match`**: two runs with seed 7 end with identical `g.score` and identical `g.player.x/y` after 3 000 ticks.
  - **`matches don't share state`**: run match A (seed 1, `blackout`) and match B (seed 2, `arena`) interleaved tick by tick; each ends with the same score and positions as running it alone.
- [ ] **Step 2:** `npx vitest run tests/sim.test.ts` → FAIL.
- [ ] **Step 3:** Move the files and thread `g` through every function (`tsc` finds every use of the removed `G` import). DOM side effects left in `match.ts` / `upgrades.ts` (`showPick`, `releaseMouse`, `$('end')`, audio, `saveProfile`) move to `client/game/controller.ts`, which reacts to `pickPhase`, `rewind` and `matchEnd` events.
- [ ] **Step 4:** `npm run typecheck && npm test` → all pass.
- [ ] **Step 5:** Commit: `git commit -m "Run matches without global state"`

---

### Task 5: Pure rewards, client profile applies them

**Files:**
- Create: `shared/sim/rewards.ts`
- Modify: `shared/sim/match.ts` (`finishMatch(g)` only sets `state = 'over'` and emits `matchEnd`), `client/core/profile.ts` (`applyRewards(profile, rewards)`), `client/game/controller.ts` (end screen built from `Rewards`)
- Test: `tests/rewards.test.ts` (new)

**Interfaces:**
- Produces:
  - `interface Rewards { result: 'win' | 'loss' | 'draw'; place?: number; xp: number; coins: number; gems: number; rpDelta: number; boostUsed: boolean }`
  - `computeRewards(g: Game, slot: number, ctx: { level: number; boost: number }): Rewards` (same formulas as today's `finish()`: blackout `xp = (win?70:draw?45:30) + p*15`, `coins = (win?50:draw?30:20) + p*10`, surrender gives the base only, ranked `rpDelta = win?25:draw?0:-18`, boost doubles XP; arena placement formulas copied unchanged from `finish()`)
  - `applyRewards(profile: Profile, r: Rewards, queue: string): { levelsGained: number }` (adds XP with level-ups and `sp`, the gem every 10 levels, clamps RP at 0)

- [ ] **Step 1: Write failing tests** in `tests/rewards.test.ts`:
  - blackout win 3–1 → `{result:'win', xp:115, coins:80, rpDelta:0}`; same as ranked solo → `rpDelta:25`.
  - ranked loss from 10 RP → after `applyRewards`, `rp.solo === 0` (never negative).
  - surrender → `xp` equals the loss base with no per-loop bonus.
  - boost active → `xp` doubled and `boostUsed: true`.
  - `applyRewards` crossing level 9 → 10 grants `sp + 1` and `gems + 1`.
- [ ] **Step 2:** `npx vitest run tests/rewards.test.ts` → FAIL.
- [ ] **Step 3:** Implement by moving the math out of today's `finish()`.
- [ ] **Step 4:** `npm run typecheck && npm test && npm run test:e2e` → all pass (the existing `ranked win gives +25 RP` behaviour is now covered by unit tests).
- [ ] **Step 5:** Commit: `git commit -m "Compute match rewards as a pure function"`

---

### Task 6: Client controller and dev hooks on the new API

**Files:**
- Modify: `client/game/controller.ts` (owns `G`, `fx`, the fixed-step loop, input → `tick(G, new Map([[0, playerInput()]]))`, pick screen, end screen), `client/main.ts`, `client/debug.ts` (`__dbg.tick`, `__dbg.choose`, `__dbg.newMatch` call the new functions), `client/input/*`, `client/render/*`, `client/ui/*` (import from the controller instead of `game/match`)
- Test: `e2e/menus.spec.ts` (add pick-screen test), `e2e/soak.spec.ts` (unchanged assertions, works through the updated hooks)

**Interfaces:**
- Consumes: `createMatch`, `tick`, `choosePick`, `resolvePickPhase`, `computeRewards`, `applyRewards`, `applyEvents`, `stepFx`.
- Produces: `startOfflineMatch(queue: string): void`, `chooseUpgrade(index: number): void`, `getMatch(): Game | null` in `client/game/controller.ts`.

- [ ] **Step 1: Write the failing e2e test** `pick screen appears after a loop` in `e2e/menus.spec.ts`: start Blackout, set `__game().tick = 1799` via the hook and wait 500 ms → `#pick` is visible with 3 buttons; press `1` → `#pick` hidden and `__game().loop === 2` within 3 s.
- [ ] **Step 2:** `npm run test:e2e` → the new test FAILS.
- [ ] **Step 3:** Implement the controller wiring.
- [ ] **Step 4:** `npm run typecheck && npm test && npm run build && npm run test:e2e` → all pass; `grep -c "__dbg\|__autopilot" dist/assets/*.js` → `0`.
- [ ] **Step 5:** Commit: `git commit -m "Drive offline matches through the shared simulation"`

---

### Task 7: Prove the simulation is server-ready

**Files:**
- Create: `tests/shared-boundary.test.ts`, `tests/soak.node.test.ts`
- Modify: `README.md` (architecture section: `shared/` vs `client/`, the event list), `docs/design/online-multiplayer.md` status line (`Phase 1 done`)

**Interfaces:**
- Consumes: everything in `shared/`.

- [ ] **Step 1: Write the tests**
  - `tests/shared-boundary.test.ts`: read every `shared/**/*.ts` file as text; assert none contains `from '../client`, `from '../../client`, `window.`, `document.`, `localStorage`, `performance.`, `Math.random`, `AudioContext`, `getContext(`.
  - `tests/soak.node.test.ts`: the invariants from `e2e/soak.spec.ts` (no NaN positions, nobody in a wall or out of bounds, no alive actor with `hp <= 0` except decoys, `charges >= 0`, at most 3 echo records per slot, loops never pass `LOOP_TICKS + 120`, every match ends) over 10 matches cycling `blackout, arena, solo, duo, squad`, seeds 1..10, in Node.
- [ ] **Step 2:** `npx vitest run` → pass (if the boundary test fails, move the offending code to `client/`).
- [ ] **Step 3:** Update the README architecture tree and the design doc status.
- [ ] **Step 4:** `npm run typecheck && npm test && npm run build && npm run test:e2e` → all pass.
- [ ] **Step 5:** Commit: `git commit -m "Test that the shared simulation runs headless"` and push; CI and the Pages deploy go green.
