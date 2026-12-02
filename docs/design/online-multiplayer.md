# Design: online multiplayer (version 2)

Status: approved · 2026-12-02 · Phase 1 done

## 1. Why

ECHO // BLACKOUT is a portfolio project for software engineering job applications. Version 1 is single-player against bots, fully in the browser. Version 2 lets people play each other online: friends and strangers, through public matchmaking, at zero hosting cost. It is also the most technically interesting part to show and explain in interviews (server-authoritative netcode, matchmaking, accounts).

## 2. Goals

- **Public matchmaking:** a "Find match" button for every mode (Blackout 1v1, Arena FFA, Ranked Solo / Duo / Squad).
- **Always get a match:** search for real players for ~15 s, then fill the empty slots with server-side bots and start.
- **Server-authoritative:** the server runs every match. Clients only send inputs, so speed hacks, wall hacks through walls, infinite ammo and fake kills are impossible.
- **No seeing in the dark by cheating:** the server only sends each player what their team can actually see (fog of war is enforced on the server, not just drawn on the client).
- **Accounts:** everyone starts as a **guest** instantly (no sign-up). Progress (level, coins, gems, skill tree, unlocks, rank points) is stored **on the server**, so it can't be edited.
  - **Sign in with Google** links the guest to a Google account so it works on any computer.
  - **Email + password** (with password reset by email) as the second way to sign up.
- **Free hosting:** client on GitHub Pages (as now), server on Render's free plan, database on Neon's free plan.

## 3. Non-goals (for version 2)

- Private rooms / invite links (can come later, reuses the same server).
- Friends lists, chat, parties (queueing together as a duo).
- Mobile / touch support.
- Anti-cheat beyond server authority (no aimbot detection).
- Scaling past what the free plans hold. If the game takes off, moving to a paid plan is a config change, not a rewrite.

## 4. Anti-goals (it fails even if it "works")

- Players can see enemies through the dark by reading network traffic.
- Pressing Find match regularly leaves you waiting more than ~20 s.
- Signing up wipes or resets your guest progress.
- Anything in the build requires a credit card or a paid plan.
- Online play feels noticeably worse than offline (laggy own movement, enemies teleporting).

## 5. Constraints

- **Render free web service:** sleeps after 15 min without traffic and takes ~1 min to wake. 750 free hours/month (enough for one service running all month). 512 MB RAM, a small CPU share.
- **Neon free Postgres:** 1 GB storage, 100 compute-hours/month per project, sleeps after 5 min idle and wakes in under a second.
- **GitHub Pages:** static files only.
- **Latency:** players are mostly in Israel and Europe. The Render region will be Frankfurt and the Neon region eu-central-1 (both closest to Israel), so expect roughly 50–90 ms round trip.
- Must stay one repo, TypeScript end to end, with CI as today.

## 6. Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| A | **Node.js + WebSocket server on Render, Postgres on Neon** | Standard, testable locally, easy to explain on a CV, portable to any host. Cold start after idle (mitigated by a keep-alive ping). | **Chosen** |
| B | Cloudflare Workers + Durable Objects | No cold starts, but hard daily request caps on the free plan that a 60 Hz game would hit within a few player-hours a day, after which the game errors until midnight UTC. Unusual runtime. | Rejected |
| C | Peer-to-peer (one browser hosts) | No server cost, but can't protect server-side accounts or enforce fog of war, still needs a server for matchmaking, and fails on some home networks. | Rejected |

Login: Google + email/password were chosen; username-only was dropped (a lost password would mean a lost account). Built in that order.

## 7. Architecture

```
            GitHub Pages (static)                    Render (Node 22)                 Neon
 ┌──────────────────────────────┐   HTTPS (REST)   ┌──────────────────────────┐    ┌──────────┐
 │ client: menus, rendering,    │ ───────────────► │ API: auth, profile, shop │ ─► │ Postgres │
 │ audio, input, prediction     │   WebSocket      │ Matchmaker (per queue)   │    └──────────┘
 │                              │ ◄──────────────► │ Match rooms (sim @60 Hz) │
 └──────────────────────────────┘                  └──────────────────────────┘
                 shared/: simulation, AI, geometry, data tables (used by both)
```

### 7.1 Repo layout

```
shared/   simulation that runs anywhere: config data, geometry, tick, AI, skills, drops, upgrades, types
client/   today's src/ minus the simulation: render, audio, input, ui, net (WebSocket client, prediction)
server/   http API, auth, matchmaker, match rooms, database access, migrations
```

The offline "Practice vs bots" mode keeps working by running `shared/` inside the browser, exactly like today.

### 7.2 Making the simulation shareable (the first refactor)

Today the simulation calls the screen and speakers directly (about 37 call sites: `sfx`, particles, toasts, popups, the pick screen, mouse release). The server can't do that, so:

- The simulation stops calling presentation code. Instead, each tick it appends **events** to a list: `shot`, `hit`, `kill`, `skill`, `dropSpawned`, `dropPicked`, `roundEnd`, `pickPhase`, `matchEnd`...
- The client turns events into sound, particles, popups and screens. Offline mode does the same with events from its local sim.
- Game state (`Game`, `Entity`) loses its visual-only fields (particles, corpses, decals, popups, camera shake). Those move to a client-side "effects" store.
- Randomness: the sim takes a seeded RNG instead of `Math.random`, so server and tests are reproducible.
- `G` stops being a module-level global; tick functions take the match state as a parameter, so one server process can run many matches.

This is behaviour-preserving and gets its own tests before any networking starts.

### 7.3 Netcode

- **Tick rate:** server simulates at 60 Hz (same as offline, so echoes and balance don't change).
- **Client → server:** inputs, tagged with an increasing sequence number, sent every tick (60/s, ~20 bytes each).
- **Server → client:** a snapshot 20 times per second (every 3 ticks), containing only what that player's team can see, plus the events since the last snapshot and the last input sequence it processed for that player.
- **Your own character:** client-side prediction. The client applies your inputs immediately using the shared movement code, and when a snapshot arrives it rewinds to the server's position and replays the inputs the server hasn't processed yet (reconciliation). Movement feels instant even at 80 ms ping.
- **Everyone else:** interpolated ~100 ms in the past between the two latest snapshots, so motion is smooth.
- **Shooting:** decided by the server (no lag compensation in v2). Bullets are slow and visible, so this works acceptably; lag compensation is a later improvement.
- **Fog of war on the server:** the same `teamSees` rules bots use today decide which enemies, bullets and echoes go in each player's snapshot. Muzzle flashes and footsteps still leak position (as they do in the game's rules) through events.
- **Kill-cam replay:** the client records the snapshots it received and replays them; no extra traffic.
- **Message format:** JSON first (simple, debuggable). A compact binary format is an optional later optimization; the protocol module is the only place that changes.

### 7.4 Matchmaking

- One queue per mode. A queue starts a match when it has enough players, or **15 s** after the first player joined, filling empty slots with server bots.
- Bots use today's bot AI and today's loadout matching (bot gear matches the average gear of the humans in the match). They get ordinary player names and outfits; they are not labeled as bots (Rani's choice).
- **Ranked:** grouped by rank tier where possible (±1 tier), widening over the 15 s. Rank points change only from matches with at least one other human on the enemy team; ranked wins against an all-bot enemy team give XP and coins but not RP. (Otherwise ranks would just measure who farmed bots.)
- **Between loops:** each player picks an upgrade within **10 s**; no pick = random. The pick screen shows a countdown.
- **Leaving / disconnecting:** a bot takes over the character immediately. Rejoining within 60 s puts you back in. A ranked leave counts as a loss.
- **Pause:** online matches can't be paused; Esc opens settings but the match keeps running. Surrender stays (counts as a loss).

### 7.5 Accounts and progress

- **Guest:** on first visit the client calls `POST /auth/guest`, gets a random user id + a long-lived session token (stored in localStorage; only its hash is stored on the server).
- **Google:** the client uses Google Identity Services to get an ID token; `POST /auth/google` verifies it on the server with Google's public keys and either links it to the current guest or logs into the existing account.
- **Email + password:** `POST /auth/register`, `/auth/login`, `/auth/reset-request`, `/auth/reset`. Passwords hashed with a slow hash (argon2id or bcrypt). Reset emails need a free email-sending service; picked when we build that phase.
- **Display name:** guests get a generated name (e.g. `Shadow4821`) that they can change in the account panel (3–16 letters, numbers, `_`; unique; basic word filter).
- **Sessions:** opaque random tokens in an `Authorization` header and in the WebSocket handshake. Logout deletes the session.
- **Progress lives on the server.** Match rewards (XP, coins, gems, RP) are computed by the server at match end. Shop purchases, skill-tree picks, resets and loadout changes are API calls that the server validates (has enough coins, node is available, item is owned).
- **Offline practice** gives no rewards (the server can't verify a match it didn't run). Since bots fill online queues, rewarded matches are always available.
- **Existing v1 progress** in browsers is not imported (it can't be trusted). Everyone starts fresh in v2.

### 7.6 Database (Postgres)

- `users` (id, created_at, display_name, google_sub unique null, email unique null, password_hash null)
- `sessions` (token_hash, user_id, created_at, last_seen)
- `profiles` (user_id, xp, level, coins, gems, sp, nodes[], guns[], gun, skill, skills_owned[], skins[], skin, trails[], trail, boost, rp_solo, rp_duo, rp_squad, settings jsonb)
- `matches` (id, mode, started_at, ended_at, result jsonb) for history/debugging
- Migrations as plain SQL files run on server start. Every write that changes currency is a single transaction with a check constraint (`coins >= 0`).

### 7.7 Hosting and operations

- Server: Render free web service from the same repo (`server/`), region Frankfurt. Environment variables: `DATABASE_URL`, `GOOGLE_CLIENT_ID`, `ALLOWED_ORIGIN`.
- Keep-alive: a scheduled GitHub Actions workflow pings `/health` every ~10 min so the server rarely sleeps. If it is asleep, the client shows "Waking up the server..." instead of failing.
- The client reads the server URL from a build-time variable; local dev runs client and server together with one command.
- CORS and WebSocket origin checks allow only the GitHub Pages origin (and localhost in dev).
- Basic rate limits on auth endpoints and on input messages per connection.

## 8. Testing

- **Unit:** shared sim (existing tests + events), prediction/reconciliation, matchmaking rules, reward calculation, auth flows (with a test database).
- **Integration:** start the real server with a test Postgres in CI and connect headless bot clients over WebSockets: a full match from queue to rewards.
- **Fog-of-war test:** assert a player's snapshots never contain an enemy their team can't see.
- **Load check:** N simultaneous matches of bot clients against the server to find how many matches the free instance handles.
- **Existing e2e + soak tests** keep running against offline mode.

## 9. Delivery phases

1. **Shared simulation refactor** (events, no globals, seeded RNG). Offline game unchanged; all tests green.
2. **Server + online matches with guest accounts:** matchmaking with bot fill, netcode, server progress, shop/tree via API, deploy to Render + Neon. ← first playable online release
3. **Sign in with Google.**
4. **Email + password** with reset emails.

Each phase is a working release.

## 10. Decided by Rani

- Public matchmaking (not private rooms).
- Fill empty slots with bots after a short search; bots are not labeled.
- Guest accounts with progress on the server, plus sign-up so the account works from any computer.
- Google login and email + password; Google first.
- Server approach A (Render + Neon).
- Everything must be free.

## 11. Left to the builder

- Exact message schemas, snapshot field compression, interpolation delay tuning.
- Choice of WebSocket library (`ws`), HTTP framework, and Postgres client.
- Which email-sending service (phase 4).
- UI details of the queue screen, sign-in buttons and account panel (following the existing design).
