/**
 * Match flow: creating a match, starting each loop (round), ending rounds and the match.
 * Pure simulation: it reports screens to show (pick phase, match end) as events.
 */
import { SKILLS } from '../config/arsenal';
import { ARENA, LOOPS, R, REPLAY_TICKS, TPS } from '../config/constants';
import { TRAILS } from '../config/cosmetics';
import { ALLY_LOOKS, ALLY_NAMES, ARENA_NAMES, BOT_LOOKS, ENEMY_NAMES, QUEUES } from '../config/queues';
import { emit, nextId } from '../events';
import { createRng, pick, shuffle } from '../rng';
import { botLoadout, buildStats } from '../stats';
import type { Entity, Game, Input, Look, Slot, Spawn, Stats } from '../types';
import { createWorld, setBarriers } from '../world/world';
import { newAI } from './ai';
import { planDrops } from './drops';
import { enterPickPhase } from './upgrades';

/** A human player joining a match. */
export interface PlayerSetup {
  name: string;
  loadout: { nodes: string[]; gun: string; skill: string };
  trail: string;
  look: Look | null;
  /** Which slot this human plays (see the slot order below). */
  slot: number;
}

/**
 * Creates a match for a queue. Each human plays the slot they were given; every other
 * slot is a bot whose gear is built around a random human's loadout.
 */
export function createMatch(opts: { queue: string; seed: number; humans: PlayerSetup[] }): Game {
  const { queue, humans } = opts, Q = QUEUES[queue], mode = Q.map, N = Q.size;
  const world = createWorld(mode), rng = createRng(opts.seed);
  // slot 0 is you; then your teammates; then enemies
  let slots: Slot[];
  if (mode === 'arena') slots = ARENA_NAMES.map((name, i) => ({team: i, name, look: i ? BOT_LOOKS[i - 1] : null}));
  else {
    slots = [{team: 0, name: 'YOU', look: null, m: 0}];
    for (let i = 1; i < N; i++) slots.push({team: 0, name: ALLY_NAMES[i - 1], look: ALLY_LOOKS[i - 1], m: i});
    for (let i = 0; i < N; i++) slots.push({team: 1, name: N === 1 ? 'BOT' : ENEMY_NAMES[i], look: BOT_LOOKS[i % BOT_LOOKS.length], m: i});
  }
  const bySlot = new Map(humans.map(h => [h.slot, h]));
  for (const h of humans){ slots[h.slot].name = h.name; if (h.look) slots[h.slot].look = h.look; }
  const loadouts = slots.map((_, i) => bySlot.get(i)?.loadout ?? botLoadout(rng, pick(rng, humans).loadout));
  const nTeams = mode === 'arena' ? 4 : 2;
  const g = { world, rng, events: [], nextId: 0, mode, queue, ranked: Q.cat === 'ranked', size: N, slots, humanSlots: humans.map(h => h.slot).sort((a, b) => a - b),
        loop: 1, tick: 0, score: Array(nTeams).fill(0), echoRecs: [], state: 'play', rewindT: 0, sudden: false,
        stats: loadouts.map(l => buildStats(l.nodes, l.gun)), skills: loadouts.map(l => l.skill), botLoad: loadouts[1],
        owned: slots.map(() => []), lastPicks: null, barriers: [], offers: {}, picked: {},
        names: slots.map(sl => sl.name), arenaOrder: shuffle(rng, [0, 1, 2, 3]),
        slotTrails: slots.map((_, i) => bySlot.has(i) ? bySlot.get(i)!.trail : rng() < 0.5 ? pick(rng, TRAILS.slice(1)).id : 'none') } as unknown as Game;   // startLoop() fills in the per-round fields
  startLoop(g);
  return g;
}
// a random spawn for each team every round, always far from the other team
function pickTeamSpawns(g: Game){
  const pool = g.world.spawnPool ?? g.world.spawns.map(s => [s.x, s.y] as [number, number]);
  const face = ([x, y]: [number, number]) => Math.atan2(g.world.h/2 - y, g.world.w/2 - x);
  const a = pick(g.rng, pool), far = pool.filter(p => Math.hypot(p[0] - a[0], p[1] - a[1]) > 700);
  const b = far.length ? pick(g.rng, far) : pool.reduce((m, p) => Math.hypot(p[0] - a[0], p[1] - a[1]) > Math.hypot(m[0] - a[0], m[1] - a[1]) ? p : m);
  return [a, b].map(p => ({x: p[0], y: p[1], a: face(p)}));
}
const OPEN = (g: Game, x: number, y: number) => x > R + 4 && y > R + 4 && x < g.world.w - R - 4 && y < g.world.h - R - 4 && !g.world.allWalls.some(([rx, ry, rw, rh]) => x > rx - R - 4 && x < rx + rw + R + 4 && y > ry - R - 4 && y < ry + rh + R + 4);
function spawnFor(g: Game, slot: number){
  const sl = g.slots[slot];
  if (g.mode === 'arena') return g.world.spawns[g.arenaOrder[slot]];
  const base = g.roundSpawns[sl.team];
  if (!sl.m) return {...base};
  const offs = [[0, -70], [0, 70], [-70, 0], [70, 0], [-60, -60], [60, 60], [60, -60], [-60, 60]];
  let n = 0;
  for (const [dx, dy] of offs){ if (OPEN(g, base.x + dx, base.y + dy) && ++n === sl.m) return {x: base.x + dx, y: base.y + dy, a: base.a}; }
  return {...base};
}
function makeEntity(g: Game, slot: number, isEcho: boolean, rec: Input[], stats: Stats, skill: string, start?: Spawn): Entity {
  const s = start || spawnFor(g, slot), sl = g.slots[slot];
  return { id: nextId(g), spawn: {x: s.x, y: s.y, a: s.a}, slot, team: sl.team, name: sl.name, look: sl.look, isEcho, rec, stats, skill, x: s.x, y: s.y, ang: s.a, hp: stats.hp, alive: true, cd: 0, flash: 0, idx: 0,
           fx: {flare: 0, multi: 0, speed: 0, cloak: 0}, shield: 0, light: true,
           charges: SKILLS[skill].charges + stats.charges, regen: 0, dashT: 0, dx: 0, dy: 0, phaseT: 0, hist: [],
           walk: 0, stepAcc: 0, hitT: 0, lastHit: 0, respawnT: 0, prot: 0 };
}
/** Resets the arena for the next loop: fresh players at new spawns, echoes replaying past loops. */
export function startLoop(g: Game){
  g.tick = 0; g.bullets = []; g.snaps = []; g.kill = null;
  g.drops = []; g.dropPlan = g.mode === 'arena' ? [] : planDrops(g); g.dropNext = 8 * TPS; g.frozen = [0, 0];
  g.barriers = []; g.zones = []; g.decoys = []; setBarriers(g.world, g.barriers);
  g.killT = 0;
  g.roundStats = g.stats.map(st => ({...st}));
  if (g.mode !== 'arena') g.roundSpawns = pickTeamSpawns(g);
  g.player = makeEntity(g, 0, false, [], g.roundStats[0], g.skills[0]);
  g.bots = g.roundStats.slice(1).map((st, i) => Object.assign(makeEntity(g, i + 1, false, [], st, g.skills[i + 1]), {ai: newAI()}));
  g.bot = g.bots[0];
  [g.player, ...g.bots].forEach(e => e.trail = g.slotTrails[e.slot]);
  const ECHO_HP = 0.33;
  g.echoes = g.echoRecs.map(r => { const hp = Math.round(r.stats.hp * ECHO_HP); return Object.assign(makeEntity(g, r.slot, true, r.inputs, r.stats, r.skill, r.start), {num: r.num, hp, maxHp: hp}); });
  for (const e of [g.player, ...g.bots]){ if (e.stats.startCloak) e.fx.cloak = 120; if (e.stats.startShield) e.shield = 1; }
  g.state = 'play';
  emit(g, {type: 'loopStart', loop: g.loop});
}
/** A loop ended: show the kill-cam if someone died, otherwise go straight on. */
export function endRound(g: Game){
  if (g.kill){ g.state = 'replay'; g.replayPos = Math.max(0, g.snaps.length - REPLAY_TICKS); g.replayHold = 40; }
  else afterRound(g);
}
/** After the kill-cam: finish the match, or pick upgrades for the next loop. */
export function afterRound(g: Game){
  const [p, b] = g.score;
  if (g.sudden || (g.loop >= LOOPS && p !== b)) return finishMatch(g);
  if (g.loop >= LOOPS) g.sudden = true;
  enterPickPhase(g);
}
/** Ends the match (also used for a surrender, with g.forfeit set first). */
export function finishMatch(g: Game){
  g.state = 'over';
  emit(g, {type: 'matchEnd'});
}
/** Arena: brings a dead player back at the spawn farthest from enemies, briefly protected. */
export function respawn(g: Game, e: Entity){
  const foes = [g.player, ...g.bots].filter(o => o !== e && o.alive);
  let best = g.world.spawns[0], bd = -1;
  for (const sp of g.world.spawns){ const d = Math.min(1e9, ...foes.map(o => Math.hypot(o.x - sp.x, o.y - sp.y))); if (d > bd){ bd = d; best = sp; } }
  Object.assign(e, {x: best.x, y: best.y, ang: best.a, hp: e.stats.hp, alive: true, cd: 0, flash: 0, fx: {flare: 0, multi: 0, speed: 0, cloak: 0},
                    shield: e.stats.startShield ? 1 : 0, charges: SKILLS[e.skill].charges + e.stats.charges, regen: 0, dashT: 0, phaseT: 0,
                    hist: [], prot: ARENA.protect, hitT: 0});
  if (e.stats.startCloak) e.fx.cloak = 120;
  if (e.ai) Object.assign(e.ai, newAI());
  emit(g, {type: 'respawn', by: e.id, x: e.x, y: e.y});
}
