# Phase 2a: Server, guest accounts and progress API — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Node.js server with a Postgres database where a browser can become a guest, read its profile, and buy/equip/pick-tree-nodes through validated API calls, plus a server-side function that grants match rewards. No matches run on the server yet (that is 2b).

**Architecture:** Shop, skill-tree and loadout rules move out of `client/ui/hub.ts` into a pure `shared/progress.ts`, so the offline client and the server apply the same rules. `server/` is a Fastify app built by `buildApp({ db, allowedOrigin })`. The database sits behind a tiny `Db` interface: real Postgres (`pg`, Neon in production) or PGlite (Postgres compiled to WASM, in-process) for tests and local dev, so no database server is needed to run the tests.

**Tech Stack:** Node 22, TypeScript run by `tsx`, Fastify 5, `@fastify/cors`, `@fastify/rate-limit`, `pg`, `@electric-sql/pglite`, Vitest.

**Spec:** `docs/design/online-multiplayer.md` (sections 7.1, 7.5, 7.6, 7.7, 8). Phase 2 is split into 2a (this plan), 2b match rooms + matchmaking + netcode, 2c client online mode, 2d deploy.

## Global Constraints

- One repo, TypeScript end to end; `shared/` stays free of DOM/Node globals (boundary test).
- Everything free: no paid service, no credit card.
- Session tokens are opaque random tokens; only their SHA-256 hash is stored (`sessions.token_hash`).
- Display names: 3–16 characters of letters, numbers, `_`; unique (case-insensitive); generated guest names look like `Shadow4821`.
- Every write that changes currency is one transaction; the schema has `CHECK (coins >= 0)`, `CHECK (gems >= 0)`, `CHECK (sp >= 0)`.
- CORS allows only `ALLOWED_ORIGIN` (the Pages origin in production, `http://localhost:5173` in dev).
- Auth endpoints are rate-limited.
- Offline mode keeps working and keeps its localStorage profile; v1 progress is not imported to the server.
- Env vars: `DATABASE_URL` (empty → PGlite in `./.pgdata`), `ALLOWED_ORIGIN`, `PORT` (default 8787).

## Review Focus

1. Concurrent requests (two tabs buying at once) must not let coins go negative or an item be bought twice — row lock + CHECK constraint.
2. A missing/garbage/expired `Authorization` header gets 401, never a 500 or another user's data.
3. Unknown ids (`act: 'buy', id: 'nope'`, tree node that doesn't exist, gem pack index 99) are rejected with 400, not a crash.
4. Name change to a name another user has (different case) gets 409.
5. Rewards that level up several times at once give the right sp and level-10 gems (same as offline `applyRewards`).

---

### Task 1: Shared progress rules

**Files:**
- Create: `shared/progress.ts`
- Modify: `client/ui/hub.ts` (action handler uses `applyAction`), `client/core/profile.ts` (`applyRewards` moves to shared and is re-exported), `client/ui/common.ts` (`pay` removed if unused)
- Test: `tests/progress.test.ts`

**Interfaces:**
- Produces:
  - `type ProgressAction = { act: 'buy'|'buyskill'|'skin'|'trail'|'gems'|'boost'|'gun'|'skill'|'equip'|'eqtrail'|'node'|'reset'; id: string }`
  - `applyAction(p: Profile, a: ProgressAction): { ok: true } | { ok: false; error: 'unknown' | 'cannot' }` — mutates `p` only when ok. `'unknown'` = id doesn't exist; `'cannot'` = exists but not affordable/available/owned.
  - `applyRewards(p: Profile, r: Rewards, queue: string): { levelsGained: number; gemsGained: number }` moved verbatim to `shared/progress.ts`.
  - `newProfile(): Profile` moved to `shared/progress.ts`.

- [ ] **Step 1: Write failing tests** — `tests/progress.test.ts`:
  - `buy` silenced with 180 coins → ok, coins 0, guns contains `silenced`, gun = `silenced`; with 179 coins → `cannot`, profile unchanged (deep-equal to a copy).
  - `buy` id `nope` → `unknown`. `gems` id `99` → `unknown`. `node` id `zzz` → `unknown`.
  - `node` `g1` with sp 1 and nodes `['core']` → ok, sp 0; then `node` `g2a`, sp 1 → ok; then `node` `g2b` sp 1 → `cannot` (fork sibling).
  - `reset` with gems 50 and nodes `['core','g1']`, sp 0 → gems 0, sp 2, nodes `[]`; with gems 49 → `cannot`.
  - `gun` `smg` not owned → `cannot`; `skill` owned → ok.
  - `boost` with 3 gems → boost 3, gems 0.
  - `applyRewards` with xp enough for 2 levels from level 9 → levelsGained 2, gemsGained 1, sp +2.
- [ ] **Step 2: Run** `npx vitest run tests/progress.test.ts` — Expected: FAIL, cannot resolve `shared/progress`.
- [ ] **Step 3: Implement** `shared/progress.ts` by moving each branch of the hub's `data-act` handler (hub.ts lines ~84–98) into `applyAction`; then the hub calls `applyAction(PROFILE, {act, id})` for those acts and keeps its UI-only acts (`tab`, `invite`, `goshop`, `mode`, `cat`, `play`, `demo`, the reset double-click confirm). Behaviour of the offline shop must not change.
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc` — Expected: all pass. Run `npm run test:e2e` — Expected: 4 passed.
- [ ] **Step 5: Commit** `Move shop and skill tree rules into shared code`

### Task 2: Server skeleton and database layer

**Files:**
- Create: `server/app.ts`, `server/main.ts`, `server/db.ts`, `server/migrate.ts`, `server/migrations/001_init.sql`
- Modify: `package.json` (deps + scripts `server`, `dev:server`), `tsconfig.json` (include `server`), `vite.config.ts` (test include `server/**/*.test.ts` too — tests stay in `tests/`, so only if needed), `.gitignore` (`.pgdata`)
- Test: `tests/server/health.test.ts`, `tests/server/migrate.test.ts`, `tests/server/helpers.ts`

**Interfaces:**
- Produces:
  - `interface Db { query<T = any>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>; tx<R>(fn: (q: Db) => Promise<R>): Promise<R>; close(): Promise<void> }`
  - `openDb(url: string | undefined): Promise<Db>` — `pg.Pool` when url set, PGlite otherwise (`openDb('memory://')` → in-memory PGlite).
  - `migrate(db: Db): Promise<void>` — runs `server/migrations/*.sql` in name order, recorded in a `migrations` table, each once.
  - `buildApp(opts: { db: Db; allowedOrigin: string }): Promise<FastifyInstance>`
  - test helper `testApp(): Promise<{ app: FastifyInstance; db: Db }>` (in-memory PGlite, migrated).
- Schema (001_init.sql): `users(id uuid pk default gen_random_uuid(), created_at timestamptz default now(), display_name text not null, google_sub text unique, email text unique, password_hash text)` + unique index on `lower(display_name)`; `sessions(token_hash text pk, user_id uuid references users on delete cascade, created_at, last_seen)`; `profiles(user_id uuid pk references users on delete cascade, xp int, level int, coins int check(coins>=0), gems int check(gems>=0), sp int check(sp>=0), boost int check(boost>=0), nodes text[], guns text[], gun text, skill text, skills_owned text[], skins text[], skin text, trails text[], trail text, rp_solo int, rp_duo int, rp_squad int, settings jsonb not null default '{}')`; `matches(id uuid pk, mode text, started_at, ended_at, result jsonb)`.

- [ ] **Step 1: Write failing tests** — `health.test.ts`: `GET /health` → 200 `{ ok: true }`; a request with `Origin: https://evil.example` gets no `access-control-allow-origin`; with the allowed origin it gets that origin back. `migrate.test.ts`: migrating twice is a no-op (no error, `migrations` has 1 row); `insert into profiles ... coins = -1` throws.
- [ ] **Step 2: Run** `npx vitest run tests/server` — Expected: FAIL (modules missing).
- [ ] **Step 3: Implement.** `/health` also runs `select 1` so the keep-alive ping wakes the database. `main.ts` reads env, `openDb`, `migrate`, `buildApp`, listens on `0.0.0.0:PORT`. Scripts: `"server": "tsx server/main.ts"`, `"dev:server": "tsx watch server/main.ts"`.
- [ ] **Step 4: Run** `npx vitest run`, `npx tsc` — Expected: pass. Run `npm run server` and `curl localhost:8787/health` — Expected: `{"ok":true}`.
- [ ] **Step 5: Commit** `Add the game server with a Postgres schema`

### Task 3: Guest accounts and sessions

**Files:**
- Create: `server/auth.ts`, `server/names.ts`, `server/profiles.ts`
- Modify: `server/app.ts`
- Test: `tests/server/auth.test.ts`

**Interfaces:**
- Consumes: `Db`, `newProfile()` (Task 1).
- Produces:
  - `POST /auth/guest` → 201 `{ token: string, user: { id, name } }` (token = 32 random bytes, base64url). Rate limit 10/min per IP.
  - `requireUser` Fastify preHandler: `Authorization: Bearer <token>` → `req.user = { id, name }`, updates `last_seen`; otherwise 401 `{ error: 'unauthorized' }`.
  - `POST /auth/logout` → 204, deletes the session.
  - `GET /me` → `{ user: { id, name }, profile: Profile }`.
  - `PATCH /me/name` body `{ name }` → 200 / 400 `bad_name` / 409 `name_taken`.
  - `loadProfile(q: Db, userId, forUpdate?: boolean): Promise<Profile>`, `saveProfile(q: Db, userId, p: Profile): Promise<void>` (row ↔ `Profile` mapping; `mode`, `cat`, `queue`, `vol`, `sfxVol`, `ambVol`, `sens`, `shake`, `muted` live in `settings`).
  - `guestName(rand: () => number): string` → `<Word><4 digits>`, retried on collision.

- [ ] **Step 1: Write failing tests:** guest → token works on `/me` and profile equals `newProfile()` values; no header / `Bearer junk` / `Basic x` → 401; logout then `/me` → 401; the DB `sessions` row stores a 64-hex hash not the token; name `ab` and `has space` → 400; two users, second renames to first's name in different case → 409; 11th guest request in a minute → 429.
- [ ] **Step 2: Run** — Expected: FAIL (404s).
- [ ] **Step 3: Implement** (`crypto.randomBytes`, `createHash('sha256')`).
- [ ] **Step 4: Run** `npx vitest run`, `npx tsc` — Expected: pass.
- [ ] **Step 5: Commit** `Add guest accounts and sessions to the server`

### Task 4: Progress API and server-side rewards

**Files:**
- Create: `server/progressRoutes.ts`, `server/rewards.ts`
- Modify: `server/app.ts`
- Test: `tests/server/progress.test.ts`

**Interfaces:**
- Consumes: `applyAction`, `applyRewards` (Task 1), `loadProfile/saveProfile` (Task 3).
- Produces:
  - `POST /profile/action` body `{ act, id }` → 200 `{ profile }` / 400 `{ error: 'unknown' | 'cannot' | 'bad_request' }`. Runs in `db.tx` with `select ... for update`.
  - `PUT /profile/settings` body: any subset of `{ vol, sfxVol, ambVol, sens (0–5 numbers), shake, muted (booleans), mode, queue (known QUEUES id), cat ('casual'|'ranked') }` → 200 `{ profile }`; anything else → 400.
  - `grantRewards(db: Db, userId: string, r: Rewards, queue: string): Promise<{ profile: Profile; levelsGained: number; gemsGained: number }>` — used by match rooms in 2b.

- [ ] **Step 1: Write failing tests:** buy with 0 coins → 400 `cannot`; seed coins 180 via `grantRewards` (or direct SQL), buy silenced → 200 and `/me` shows it; unknown act → 400 `bad_request`; **two concurrent buys** of two 180-coin items with 180 coins (`Promise.all`) → exactly one 200, coins never negative; settings `{ sens: 99 }` → 400, `{ vol: 0.3 }` → saved; `grantRewards` xp for 2 levels → profile level +2 and sp +2.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** full `npx vitest run`, `npx tsc`, `npm run build`, `npm run test:e2e` — Expected: all pass.
- [ ] **Step 5: Commit** `Add the progress API and server-side rewards`

### Task 5: CI, README, boundary hardening

**Files:**
- Modify: `.github/workflows/ci.yml` (server tests already run in `npm test`; add a step that starts `npm run server` and curls `/health`), `README.md` (server section: how to run locally, architecture line), `tests/shared-boundary.test.ts` (also forbid `Date.now`, `setTimeout`, `process.`, `crypto.`, `require(` in `shared/` — deferred Minor 6 from Phase 1, needed now that server code shares the repo)
- Test: `tests/shared-boundary.test.ts`

- [ ] **Step 1:** Add the new forbidden tokens to the boundary test; plant `Date.now()` in a shared file — Expected: FAIL; remove it — Expected: PASS.
- [ ] **Step 2:** CI step + README.
- [ ] **Step 3: Run** the whole suite + build + e2e — Expected: pass.
- [ ] **Step 4: Commit** `Run the server in CI and document it`
