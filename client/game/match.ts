/**
 * Match flow: creating a match, starting each loop (round), ending rounds,
 * the final results screen with XP, coins and rank points.
 */
import type { Entity, Game, Input, RankedQueue, Slot, Spawn, Stats } from '../../shared/types';
import { prepareMapVisuals } from '../render/world';
import { ambientStart, ambientStop, audioInit, sfx, sfxNow } from '../audio/sound';
import { SKILLS } from '../../shared/config/arsenal';
import { ARENA, COLORS, LOOPS, R, REPLAY_TICKS, TPS } from '../../shared/config/constants';
import { TRAILS } from '../../shared/config/cosmetics';
import { MAPS } from '../../shared/config/maps';
import { ALLY_LOOKS, ALLY_NAMES, ARENA_NAMES, BOT_LOOKS, ENEMY_NAMES, QUEUES, TIER_COLOR, tierOf } from '../../shared/config/queues';
import { $ } from '../core/dom';
import { PROFILE, saveProfile } from '../core/profile';
import { botLoadout, buildStats, xpNeed } from '../../shared/stats';
import { planDrops } from './drops';
import { ring } from './effects';
import { showPick } from './upgrades';
import { setLightOn } from '../input/keyboard';
import { releaseMouse } from '../input/pointer';
import { resize } from '../render/canvas';
import { createWorld, setBarriers } from '../../shared/world/world';
import { createRng, pick } from '../../shared/rng';
import { setViewMap } from '../render/view';

/**
 * The running match. It is null in the menus; every function that touches it is only reached
 * while a match exists (menu code checks `if (G)` first), so it is typed as non-null.
 */
export let G: Game = null as unknown as Game;
/** Drops the current match (back to the menu). */
export const clearMatch = () => { G = null as unknown as Game; };
export const newAI = () => ({ lastSeen: null, lastSeenT: -9999, wp: null, strafe: 1, lx: 0, ly: 0 });
export function newMatch(queue: string = PROFILE.queue || 'blackout'){
  const Q = QUEUES[queue], mode = Q.map, N = Q.size;
  const world = createWorld(mode); setViewMap(world); prepareMapVisuals(mode); resize();
  // slot 0 is you; then your teammates; then enemies
  let slots: Slot[];
  if (mode === 'arena') slots = ARENA_NAMES.map((name, i) => ({team: i, name, look: i ? BOT_LOOKS[i - 1] : null}));
  else {
    slots = [{team: 0, name: 'YOU', look: null, m: 0}];
    for (let i = 1; i < N; i++) slots.push({team: 0, name: ALLY_NAMES[i - 1], look: ALLY_LOOKS[i - 1], m: i});
    for (let i = 0; i < N; i++) slots.push({team: 1, name: N === 1 ? 'BOT' : ENEMY_NAMES[i], look: BOT_LOOKS[i % BOT_LOOKS.length], m: i});
  }
  const rng = createRng(Math.floor(Math.random() * 2 ** 31));
  const bots = slots.slice(1).map(() => botLoadout(rng, PROFILE));
  const nTeams = mode === 'arena' ? 4 : 2;
  G = { world, rng, mode, queue, ranked: Q.cat === 'ranked', size: N, slots, loop: 1, tick: 0, score: Array(nTeams).fill(0), echoRecs: [], state: 'play', rewindT: 0, sudden: false,
        stats: [buildStats(PROFILE.nodes, PROFILE.gun), ...bots.map(b => buildStats(b.nodes, b.gun))],
        skills: [PROFILE.skill, ...bots.map(b => b.skill)], botLoad: bots[0], owned: slots.map(() => []), lastPicks: null, barriers: [],
        names: slots.map(sl => sl.name), arenaOrder: [0, 1, 2, 3].sort(() => rng() - 0.5),
        botTrails: bots.map(() => rng() < 0.5 ? pick(rng, TRAILS.slice(1)).id : 'none') } as unknown as Game;   // startLoop() fills in the per-round fields
  startLoop();
  audioInit(); ambientStart(mode); setTimeout(() => { sfxNow('start'); }, 50);
}
// a random spawn for each team every round, always far from the other team
function pickTeamSpawns(){
  const pool = MAPS.blackout.spawnPool!, face = ([x, y]: [number, number]) => Math.atan2(G.world.h/2 - y, G.world.w/2 - x);
  const a = pick(G.rng, pool), far = pool.filter(p => Math.hypot(p[0] - a[0], p[1] - a[1]) > 700);
  const b = far.length ? pick(G.rng, far) : pool.reduce((m, p) => Math.hypot(p[0] - a[0], p[1] - a[1]) > Math.hypot(m[0] - a[0], m[1] - a[1]) ? p : m);
  return [a, b].map(p => ({x: p[0], y: p[1], a: face(p)}));
}
const OPEN = (x: number, y: number) => x > R + 4 && y > R + 4 && x < G.world.w - R - 4 && y < G.world.h - R - 4 && !G.world.allWalls.some(([rx, ry, rw, rh]) => x > rx - R - 4 && x < rx + rw + R + 4 && y > ry - R - 4 && y < ry + rh + R + 4);
function spawnFor(slot: number){
  const sl = G.slots[slot];
  if (G.mode === 'arena') return G.world.spawns[G.arenaOrder[slot]];
  const base = G.roundSpawns[sl.team];
  if (!sl.m) return {...base};
  const offs = [[0, -70], [0, 70], [-70, 0], [70, 0], [-60, -60], [60, 60], [60, -60], [-60, 60]];
  let n = 0;
  for (const [dx, dy] of offs){ if (OPEN(base.x + dx, base.y + dy) && ++n === sl.m) return {x: base.x + dx, y: base.y + dy, a: base.a}; }
  return {...base};
}
function makeEntity(slot: number, isEcho: boolean, rec: Input[], stats: Stats, skill: string, start?: Spawn): Entity {
  const s = start || spawnFor(slot), sl = G.slots[slot];
  return { spawn: {x: s.x, y: s.y, a: s.a}, slot, team: sl.team, name: sl.name, look: sl.look, isEcho, rec, stats, skill, x: s.x, y: s.y, ang: s.a, hp: stats.hp, alive: true, cd: 0, flash: 0, idx: 0,
           fx: {flare: 0, multi: 0, speed: 0, cloak: 0}, shield: 0, light: true,
           charges: SKILLS[skill].charges + stats.charges, regen: 0, dashT: 0, dx: 0, dy: 0, phaseT: 0, hist: [],
           walk: 0, stepAcc: 0, hitT: 0, lastHit: 0, respawnT: 0, prot: 0 };
}
export function startLoop(){
  G.tick = 0; G.bullets = []; G.snaps = []; G.kill = null;
  G.drops = []; G.dropPlan = G.mode === 'arena' ? [] : planDrops(); G.dropNext = 8 * TPS; G.frozen = [0, 0]; G.toasts = []; setLightOn(true);
  G.barriers = []; G.zones = []; G.decoys = []; G.trails = []; setBarriers(G.world, G.barriers);
  G.parts = []; G.rings = []; G.shake = 0; G.hurt = 0; G.tparts = []; G.corpses = []; G.decals = []; G.popups = []; G.killT = 0;
  G.roundStats = G.stats.map(st => ({...st}));
  if (G.mode !== 'arena') G.roundSpawns = pickTeamSpawns();
  G.player = makeEntity(0, false, [], G.roundStats[0], G.skills[0]);
  G.bots = G.roundStats.slice(1).map((st, i) => Object.assign(makeEntity(i + 1, false, [], st, G.skills[i + 1]), {ai: newAI()}));
  G.bot = G.bots[0];
  G.player.trail = PROFILE.trail;
  G.bots.forEach((b, i) => b.trail = G.botTrails[i]);
  const ECHO_HP = 0.33;
  G.echoes = G.echoRecs.map(r => { const hp = Math.round(r.stats.hp * ECHO_HP); return Object.assign(makeEntity(r.slot, true, r.inputs, r.stats, r.skill, r.start), {num: r.num, hp, maxHp: hp}); });
  for (const e of [G.player, ...G.bots]){ if (e.stats.startCloak) e.fx.cloak = 120; if (e.stats.startShield) e.shield = 1; }
  G.state = 'play';
}
export function endRound(){
  if (G.kill){ G.state = 'replay'; G.replayPos = Math.max(0, G.snaps.length - REPLAY_TICKS); G.replayHold = 40; }
  else afterRound();
}
export function afterRound(){
  const [p, b] = G.score;
  if (G.sudden || (G.loop >= LOOPS && p !== b)) return finish();
  if (G.loop >= LOOPS) G.sudden = true;
  showPick();
}
const ordinal = (n: number) => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
export function finish(){
  G.state = 'over'; releaseMouse();
  const ff = !!G.forfeit, boosted = PROFILE.boost > 0, sc = G.score;
  let xp, coins, title, scoreText;
  if (G.mode === 'arena'){
    const place = ff ? sc.length : 1 + sc.filter((k, i) => i !== 0 && k > sc[0]).length;
    xp = [70, 45, 30, 30][place - 1] + (ff ? 0 : sc[0] * 5); coins = [50, 30, 20, 20][place - 1] + (ff ? 0 : sc[0] * 3);
    title = ff ? '<span class="b">Surrendered</span>' : place === 1 ? '<span class="a">1st place</span>' : `<span class="b">${ordinal(place)} place</span>`;
    scoreText = sc.map((k, i) => [k, i]).sort((a, b) => b[0] - a[0]).map(([k, i]) => `${G.slots[i].name} ${k}`).join(' · ');
  } else {
    const [p, b] = sc, win = !ff && p > b, draw = !ff && p === b;
    xp = (win ? 70 : draw ? 45 : 30) + (ff ? 0 : p * 15); coins = (win ? 50 : draw ? 30 : 20) + (ff ? 0 : p * 10);
    title = ff ? '<span class="b">Surrendered</span>' : win ? '<span class="a">Victory</span>' : draw ? 'Draw' : '<span class="b">Defeat</span>';
    scoreText = G.size > 1 ? `YOUR TEAM ${p} — ${b} ENEMY` : `YOU ${p} — ${b} BOT`;
    if (G.ranked){
      const rq = G.queue as RankedQueue, before = PROFILE.rp[rq], t0 = tierOf(before);
      const delta = win ? 25 : draw ? 0 : -18;
      PROFILE.rp[rq] = Math.max(0, before + delta);
      const t1 = tierOf(PROFILE.rp[rq]);
      G.rankLine = `<div style="color:${TIER_COLOR[t1.i]}">${QUEUES[G.queue].name} rank: ${t1.name} · ${PROFILE.rp[rq]} RP (${delta >= 0 ? '+' : ''}${delta})${t1.i > t0.i ? ' · PROMOTED!' : t1.i < t0.i ? ' · demoted' : ''}</div>`;
    }
  }
  if (boosted){ xp *= 2; PROFILE.boost--; }
  PROFILE.xp += xp; PROFILE.coins += coins;
  let ups = 0, gems = 0;
  while (PROFILE.xp >= xpNeed(PROFILE.level)){ PROFILE.xp -= xpNeed(PROFILE.level); PROFILE.level++; PROFILE.sp++; ups++; if (PROFILE.level % 10 === 0){ PROFILE.gems++; gems++; } }
  saveProfile();
  $('endTitle').innerHTML = title;
  $('endScore').textContent = scoreText;
  $('endRewards').innerHTML = `<div>+${xp} XP${boosted ? ' (2× boost)' : ''} &nbsp; <span class="gold">+${coins} coins</span>${gems ? ` &nbsp; <span class="gem">+${gems} gem</span>` : ''}</div>` +
    (G.rankLine || '') + (ups ? `<div class="gold">LEVEL UP! You're level ${PROFILE.level} · +${ups} upgrade pick${ups > 1 ? 's' : ''} in the skill tree</div>` : `<div class="mut">${PROFILE.xp}/${xpNeed(PROFILE.level)} XP to level ${PROFILE.level + 1}</div>`);
  $('end').classList.remove('hidden');
  ambientStop(); sfxNow(G.forfeit ? 'lose' : (G.mode === 'arena' ? (1 + sc.filter((k, i) => i && k > sc[0]).length === 1) : sc[0] > sc[1]) ? 'win' : 'lose');
}
export function respawn(e: Entity){
  const foes = [G.player, ...G.bots].filter(o => o !== e && o.alive);
  let best = G.world.spawns[0], bd = -1;
  for (const sp of G.world.spawns){ const d = Math.min(1e9, ...foes.map(o => Math.hypot(o.x - sp.x, o.y - sp.y))); if (d > bd){ bd = d; best = sp; } }
  Object.assign(e, {x: best.x, y: best.y, ang: best.a, hp: e.stats.hp, alive: true, cd: 0, flash: 0, fx: {flare: 0, multi: 0, speed: 0, cloak: 0},
                    shield: e.stats.startShield ? 1 : 0, charges: SKILLS[e.skill].charges + e.stats.charges, regen: 0, dashT: 0, phaseT: 0,
                    hist: [], prot: ARENA.protect, hitT: 0});
  if (e.stats.startCloak) e.fx.cloak = 120;
  if (e.ai) Object.assign(e.ai, newAI());
  ring(e.x, e.y, COLORS[e.team]); sfx('spawn', e.x, e.y);
}
