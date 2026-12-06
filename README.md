# ECHO // BLACKOUT

A top-down shooter played in the dark. Your flashlight is the only way to see, and it's also the easiest way to get seen. Every round you win can leave an **echo** behind: a replay of your last life that walks the same path, shoots at the same moments, and fights for you.

**[▶ Play it in your browser](https://ranirenawe.github.io/echo-blackout/)** (desktop, mouse and keyboard)

![Gameplay: a loop in Blackout mode with two of my echoes and a flare drop](docs/media/gameplay.gif)

Built from scratch with **TypeScript and the Canvas 2D API**, with no game engine and no art or sound files. Everything on screen is drawn in code and every sound is synthesized with the Web Audio API.

## How a match works

- **Blackout (1v1, ranked solo/duo/squad):** 5 loops of 30 seconds in a dark warehouse. Kill the other side to take the loop.
- **Between loops** you pick one of three upgrades: faster fire, wider beam, more HP... or **ECHO**.
- **ECHO** records every input you made during the loop. From then on, each loop starts with your echo replaying that run next to you, with 33% of your HP and damage. When its recording runs out, it keeps fighting as an AI teammate. Up to 3 per match, and the enemy can build them too.
- **Arena:** a lit 4-player free-for-all on a bigger map, first to 10 kills.
- **Progression:** XP and levels, a skill tree with branching paths, guns and skills to buy, outfits and trails, rank tiers (Bronze to Master) per ranked queue. Saved in the browser.

| | |
|---|---|
| ![Main menu](docs/media/menu.png) | ![Squad match](docs/media/squad.png) |
| ![Skill tree](docs/media/skill-tree.png) | ![Shop](docs/media/shop.png) |

## Controls

| Key | Action |
|---|---|
| WASD | Move |
| Mouse | Aim, click to shoot |
| Q / right click | Use your skill (dash, phase, rewind, decoy, blackout bomb, barrier) |
| F | Flashlight on/off |
| Shift | Sneak (no footstep sounds) |
| Esc | Pause, settings, surrender |

## Technical highlights

- **Fixed 60 Hz simulation.** The game advances in fixed ticks no matter the monitor's refresh rate, and rendering is separate from simulation. This is what makes echoes possible: a recording is just a list of per-tick inputs, played back into the same simulation.
- **Fair input order.** Every tick, all players and bots decide from the same world state, and only then does everyone move, the way a game server would. (In an early version the player moved first, which was one of the reasons the bot won about 80% of rounds in testing.)
- **Light and line of sight with ray casting.** Each flashlight casts 24 to 48 rays against the wall edges. The cone is cut out of an offscreen darkness layer with `destination-out` compositing. Bots use the same visibility rules as the player: they only see what their team's lights, flares and night vision reveal, and they can hear footsteps.
- **Bot AI** that searches, chases, strafes, hides its light, uses skills and steers around walls.
- **Positional audio** generated at runtime: noise bursts and oscillators, filtered, panned and faded by distance.
- **Kill-cam replay** from a rolling buffer of the last few seconds.
- **Typed end to end:** TypeScript in `strict` mode with no implicit `any`.

## Architecture

```
shared/                the game itself: runs in the browser today, and on a server next
├── types.ts           Game, Entity, Input, Stats, data tables
├── events.ts          what happened each tick (shot, hit, kill, skill, drop...)
├── rng.ts             seeded random numbers: same seed, same match
├── progress.ts        shop, loadout and skill-tree rules + level-ups (used by client and server)
├── stats.ts           loadout (skill tree + gun) → in-match stats
├── config/            guns, skills, skill tree, maps, modes, cosmetics
├── world/             a map's walls + pure geometry: ray casts, line of sight, collision
└── sim/               the simulation; every function takes the match state explicitly
    ├── match.ts         create a match, start/end loops, respawns
    ├── tick.ts          one 60 Hz tick: inputs → movement → bullets → round end
    ├── simulation.ts    movement, shooting, hits
    ├── ai.ts            bot decisions (sight, hearing, steering)
    ├── visibility.ts    what each team can see in the dark
    ├── upgrades.ts      between-loop picks, ECHO recordings
    ├── rewards.ts       XP, coins and rank points for a finished match
    └── skills.ts, drops.ts, names.ts
client/                everything that needs a browser
├── main.ts            entry: wires the DOM, runs the fixed-timestep main loop
├── game/controller.ts runs an offline match: input in, events out to effects and screens
├── game/fx.ts         events → particles, popups, kill feed, screen shake, sound
├── core/              saved profile (localStorage)
├── render/            canvas drawing: scene + lighting, people, HUD, camera
├── audio/             synthesized sound effects and ambience
├── input/             keyboard and pointer-lock mouse
└── ui/                menus: play, loadout, shop with animated previews, skill tree, settings
server/                Node.js API (Fastify) + Postgres, for online play
├── main.ts            entry: env vars, migrations, listen
├── app.ts             builds the app: CORS, rate limits, error handling, routes
├── db.ts              one small Db interface over Postgres (pg) or PGlite (Postgres in WASM)
├── migrate.ts         runs migrations/*.sql once each, in order
├── auth.ts            guest accounts, sessions (only token hashes are stored), display names
├── profiles.ts        profile row ⇄ shared Profile
├── progressRoutes.ts  shop / loadout / skill tree / settings, validated by shared/progress.ts
└── rewards.ts         match rewards added on the server, never sent by the client
```

`shared/` never touches the browser: no DOM, no canvas, no audio, no global state and no unseeded randomness (a test checks this). The simulation only sees `Input` objects (from the keyboard, the bot AI, or an echo's recording) and reports what happened as events, which the browser turns into sound and particles. So the exact same code can run many matches at once on a server, where clients send inputs and receive what they can see.

## Running it locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type check + production build into dist/
npm run dev:server # API on http://localhost:8787, data in ./.pgdata (no database install needed)
```

The server uses real Postgres when `DATABASE_URL` is set, and an embedded PGlite database otherwise. `ALLOWED_ORIGIN` sets the one web origin allowed to call it (default `http://localhost:5173`). `TRUST_PROXY_HOPS` is how many proxies sit in front of the server (0 locally); only that many `X-Forwarded-For` entries are trusted, so a client can't fake its address to dodge rate limits.

| Endpoint | What it does |
|---|---|
| `GET /health` | liveness + database check |
| `POST /auth/guest` | new guest account → `{ token, user }` (rate-limited) |
| `POST /auth/logout` | ends the session |
| `GET /me` | your account and profile |
| `PATCH /me/name` | change display name (3–16 letters, numbers, `_`; unique) |
| `POST /profile/action` | buy / equip / skill-tree pick / tree reset, e.g. `{ "act": "buy", "id": "smg" }` |
| `PUT /profile/settings` | volume, sensitivity, menu choices |

Every purchase runs in one transaction with the profile row locked, and the database refuses negative coins, so two tabs buying at the same moment can't spend the same coins twice.

## Tests

```bash
npm test           # unit tests (Vitest): geometry, simulation, effects, rewards, plus a headless soak test
npm run test:e2e   # end-to-end (Playwright): menu flow and a bot-vs-bot soak test
TEST_DATABASE_URL=postgresql://... npm test   # server tests on real Postgres (CI does this)
```

Server tests run against a fresh database per file: PGlite by default, real Postgres when `TEST_DATABASE_URL` is set. The "two tabs buy at once" tests only mean something on real Postgres (PGlite has a single connection), which is why CI starts a Postgres service; with the row lock removed, they fail.

The soak test plays full matches in every mode with the player also driven by the bot AI, stepping the simulation as fast as it can and checking invariants on every tick: nobody inside a wall or outside the map, no NaN positions, nobody alive with 0 HP, never more than 3 echoes, every match finishes. It found real bugs while I was building the game (players getting pushed into walls by barriers, damage after a round was already decided, an impossible score). CI runs the type check, both test suites (server tests on a real Postgres), a server start-up check and the build on every push.

Dev builds expose a few test hooks (`window.__dbg`, `window.__autopilot`) and an `L` key that turns the lights on. None of them exist in the production build.

## Roadmap

- [x] Server with guest accounts and server-side progress (shop, skill tree, rewards)
- [ ] Online multiplayer: matchmaking with bot fill, an authoritative server running the same simulation, clients sending inputs
- [ ] Sign in with Google, then email + password
- [ ] Tutorial for the first match
- [ ] Graphics quality setting for low-end laptops
- [ ] Bot difficulty levels
- [ ] A "play on a computer" screen for phones, and later touch controls

## License

[MIT](LICENSE)
