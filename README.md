# ECHO // BLACKOUT

A top-down shooter played in the dark. Your flashlight is the only way to see, and it's also the easiest way to get seen. Every round you win can leave an **echo** behind: a replay of your last life that walks the same path, shoots at the same moments, and fights for you.

**[▶ Play it in your browser](https://ranirenawe.github.io/echo-blackout/)** (desktop, mouse and keyboard) · [Patch notes](PATCH_NOTES.md)

![Gameplay: a loop in Blackout mode with two of my echoes and a flare drop](docs/media/gameplay.gif)

Built from scratch with **TypeScript and the Canvas 2D API**, with no game engine and no art or sound files. Everything on screen is drawn in code and every sound is synthesized with the Web Audio API.

## How a match works

- **Blackout (1v1, ranked solo/duo/squad):** 5 loops of 30 seconds in a dark warehouse. Kill the other side to take the loop.
- **Between loops** you pick one of three upgrades: faster fire, wider beam, more HP... or **ECHO**.
- **ECHO** records every input you made during the loop. From then on, each loop starts with your echo replaying that run next to you, with 33% of your HP and damage. When its recording runs out, it keeps fighting as an AI teammate. Up to 3 per match, and the enemy can build them too.
- **Cards have four tiers.** Pick the same card again and it comes back stronger, from I to IV. ECHO's fourth tier adds no fourth echo; it makes all three stronger (50%).
- **Arena:** a lit 4-player free-for-all on a bigger map, first to 10 kills.
- **Progression:** XP and levels, a skill tree with branching paths, guns and skills to buy, outfits and trails, rank tiers (Bronze to Master) per ranked queue. Saved in the browser.

![Upgrade cards between loops, each with its tier and your numbers before and after](docs/media/cards.png)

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
├── net/protocol.ts    every online message, and strict validation of what clients send
├── stats.ts           loadout (skill tree + gun) → in-match stats
├── config/            guns, skills, skill tree, maps, modes, cosmetics
├── world/             a map's walls + pure geometry: ray casts, line of sight, collision
└── sim/               the simulation; every function takes the match state explicitly
    ├── match.ts         create a match, start/end loops, respawns
    ├── tick.ts          one 60 Hz tick: inputs → movement → bullets → round end
    ├── simulation.ts    movement, shooting, hits
    ├── ai.ts            bot decisions (sight, hearing, steering)
    ├── visibility.ts    what each team can see in the dark
    ├── upgrades.ts      between-loop picks, card tiers, ECHO recordings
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
├── rewards.ts         match rewards added on the server, never sent by the client
├── ws.ts              the /play WebSocket: sign-in, queueing, routing to rooms, flood limits
└── game/
    ├── matchmaker.ts  one queue per mode; full → start, or bots fill after 15 s; ranked by tier
    ├── room.ts        one match: 60 Hz shared simulation, 20 snapshots/s, picks, rejoin, results
    ├── snapshot.ts    fog of war: each player gets only what their team can see
    └── clock.ts       real or manual time (tests run whole matches in seconds)
```

`shared/` never touches the browser: no DOM, no canvas, no audio, no global state and no unseeded randomness (a test checks this). The simulation only sees `Input` objects (from the keyboard, the bot AI, or an echo's recording) and reports what happened as events, which the browser turns into sound and particles. So the exact same code can run many matches at once on a server, where clients send inputs and receive what they can see.

## Online play

| Menu | Queue | Online match |
|---|---|---|
| ![Online menu with Find match](docs/media/online-menu.png) | ![Queue screen](docs/media/queue.png) | ![An online match](docs/media/online-match.png) |

The server runs the same simulation as the browser and is the only authority on what happens:

1. **Matchmaking.** `Find match` puts you in that mode's queue. A match starts as soon as it is full, or 15 seconds after the first player joined, with bots taking the empty slots. Humans are spread over both teams, so people play each other. Ranked queues match players within one tier at first and any tier after 7.5 seconds, and rank points only move when a real person was on the other team.
2. **The match.** Each browser sends its controls (with a sequence number) up to 60 times a second; the server steps the simulation at 60 Hz with everyone's newest controls and sends each player a snapshot 20 times a second, acknowledging the last input it applied (for client-side prediction).
3. **Fog of war on the server.** A snapshot only contains the enemies, echoes, decoys and bullets your team can see at that moment, and events are filtered by what your team could see where they happened. A modified client has nothing hidden to reveal. Sounds still give positions away, but only within hearing range, as in the single-player game: footsteps within 520 px of someone on your team, shots within 1100 px.
4. **Leaving.** If you disconnect, a bot plays your character and you can rejoin within 60 seconds; a second tab takes over your seat. After 60 seconds away your seat is settled (in ranked, as a loss) and you are free to queue again. Surrendering is leaving with a loss.
5. **Rewards** are computed on the server when the match ends and saved in one transaction; the client never sends them.

The server also defends itself: each socket's messages are handled strictly in order (so a double-click or a quick close can't seat one account twice), the WebSocket only accepts the game's own website, the first message must sign in within 5 seconds, every message is validated (`shared/net/protocol.ts`), and a socket sending more than 90 inputs a second is closed.

### In the browser: why online feels like offline

The browser never waits for the server to move you, and never shows other players jumping 20 times a second:

- **Prediction.** Your input moves your character at once, using the same `moveEntity` code the server runs (`shared/sim/simulation.ts`). The server applies every input exactly once, in order, one per tick, and each snapshot says which input it applied last (`ack`).
- **Reconciliation.** On each snapshot the browser puts you where the server says, then replays the inputs the server hasn't applied yet. When both agree (almost always) nothing visibly changes; a test at 80 ms of lag checks that your predicted position matches the server's to within 0.5 px.
- **Interpolation.** Everyone else is drawn 100 ms in the past, between the two snapshots around that moment, so they glide instead of stepping. If snapshots stop for a moment they hold still, then catch up smoothly.
- **Perspective.** The renderer was written for "you are team 0, slot 0". `client/net/netView.ts` swaps your real team and slot with 0, so the existing renderer, HUD and effects draw online matches unchanged, whichever team you are on.
- **Kill-cam.** The browser records the frames it drew and replays them; no extra traffic.

`client/net/` holds this: `api.ts` (HTTP: guest account, shop, settings), `socket.ts` (WebSocket that reconnects by itself and measures ping), `netView.ts` (prediction, interpolation, perspective). A two-browser Playwright test (`e2e/online.spec.ts`) has two guests find each other, checks that one player's movement shows up in the other's browser in the right place, and surrenders both to the end screen.

**Capacity** (`npm run loadtest`: N matches whose seats all get fog-filtered snapshots, cost of one 60 Hz tick of all of them together; budget 16.7 ms):

| Matches | 1v1 BLACKOUT | 3v3 SQUAD |
|---|---|---|
| 10 | 0.3 ms | 0.6 ms |
| 40 | 0.9 ms | 3.1 ms |
| 80 | 1.7 ms | 6.2 ms |

Measured on a 2-core development machine; a free hosting instance gets only a fraction of a CPU, so expect a few times less there. Either way that is far more than this project needs.

## Running it locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type check + production build into dist/
npm run dev:server # API on http://localhost:8787, data in ./.pgdata (no database install needed)
VITE_SERVER_URL=http://localhost:8787 npm run dev   # the game with online play, against that server
```

Without `VITE_SERVER_URL` the game is offline-only, exactly as before online play existed (local profile, matches against bots). With it, you get a guest account on the server, **Find match**, and server-saved progress; practice matches against bots then give no rewards, because the server can't check a match it didn't run.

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

## Deployment

Everything runs on free plans:

- **Client:** GitHub Pages, built by `.github/workflows/deploy.yml`. `VITE_SERVER_URL` in that workflow points it at the server; without it the site is offline-only.
- **Server:** a Render web service described by [`render.yaml`](render.yaml) (Frankfurt, Node 22, health check `/health`).
- **Database:** Neon Postgres (Frankfurt). Its connection string is set as `DATABASE_URL` in Render, never in the repo.

The free server sleeps after 15 minutes without players and needs about a minute to wake. Instead of faking traffic to keep it awake, the menu checks `/health` and shows *Waking up the server…* until it answers; practice against bots works meanwhile.

`TRUST_PROXY_HOPS` is set from `GET /health/proxies`, which reports how many proxies a normal request passed through, so rate limits see each player's real IP.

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
- [x] Online match server: matchmaking with bot fill, server-run simulation, fog of war enforced on the server
- [x] Online play in the browser: Find match, queue, client prediction, reconciliation and interpolation
- [x] Put the server online (Render + Neon) so the live site has online play
- [x] Card tiers and new effects
- [ ] Sign in with Google, then email + password
- [ ] Tutorial for the first match
- [ ] Graphics quality setting for low-end laptops
- [ ] Bot difficulty levels
- [ ] A "play on a computer" screen for phones, and later touch controls

## License

[MIT](LICENSE)
