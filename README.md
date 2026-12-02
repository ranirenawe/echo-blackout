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
shared/                game data and the pure parts of the game, used by every runtime
├── types.ts           shared types: Game, Entity, Input, Stats, data tables
├── config/            guns, skills, skill tree, maps, modes, cosmetics
└── world/             map walls + pure geometry: ray casts, line of sight, collision
client/                everything that runs in the browser
├── main.ts            entry: wires the DOM, runs the fixed-timestep main loop
├── core/              saved profile (localStorage) and stat building
├── game/              the simulation
│   ├── tick.ts          one 60 Hz tick: inputs → movement → bullets → round end
│   ├── simulation.ts    movement, shooting, hits
│   ├── ai.ts            bot decisions (sight, hearing, steering)
│   ├── match.ts         match/loop lifecycle and rewards
│   ├── upgrades.ts      between-loop picks, ECHO recordings
│   └── skills.ts, drops.ts, effects.ts
├── render/            canvas drawing: scene + lighting, people, HUD, camera
├── audio/             synthesized sound effects and ambience
├── input/             keyboard and pointer-lock mouse
└── ui/                menus: play, loadout, shop with animated previews, skill tree, settings
```

The simulation (`game/`, `world/`) never reads the screen or the mouse directly. It only sees `Input` objects, which come from the keyboard, the bot AI, or an echo's recording. That's the same boundary an online version needs: clients send inputs, the server runs the simulation.

## Running it locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type check + production build into dist/
```

## Tests

```bash
npm test           # unit tests (Vitest): geometry, collision, skill tree rules, stats, ranks
npm run test:e2e   # end-to-end (Playwright): menu flow and a bot-vs-bot soak test
```

The soak test plays full matches in every mode with the player also driven by the bot AI, stepping the simulation as fast as it can and checking invariants on every tick: nobody inside a wall or outside the map, no NaN positions, nobody alive with 0 HP, never more than 3 echoes, every match finishes. It found real bugs while I was building the game (players getting pushed into walls by barriers, damage after a round was already decided, an impossible score). CI runs the type check, both test suites and the build on every push.

Dev builds expose a few test hooks (`window.__dbg`, `window.__autopilot`) and an `L` key that turns the lights on. None of them exist in the production build.

## Roadmap

- [ ] Online multiplayer: an authoritative server running the same simulation, clients sending inputs
- [ ] Tutorial for the first match
- [ ] Graphics quality setting for low-end laptops
- [ ] Bot difficulty levels
- [ ] A "play on a computer" screen for phones, and later touch controls

## License

[MIT](LICENSE)
