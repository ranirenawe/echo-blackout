/**
 * One fixed 60 Hz simulation tick: gather everyone's input from the same world
 * state, step everyone, then resolve bullets, drops, timers and round end.
 */
import { ARENA, LOOP_TICKS, R, REPLAY_TICKS, TPS } from '../../shared/config/constants';
import { emitTrail } from '../../shared/config/cosmetics';
import { DROPS } from '../../shared/config/items';
import { pick } from '../core/profile';
import { botInput } from './ai';
import { applyDrop, spawnDrop } from './drops';
import { stepParts } from './effects';
import { G, afterRound, endRound, finish, newAI, respawn, startLoop } from './match';
import { stepBullets, stepDecoys, stepEntity } from './simulation';
import { playerInput } from '../input/keyboard';
import { rebuildWalls } from '../../shared/world/walls';
import type { Actor, Entity, Input } from '../../shared/types';

/** Records what is on screen this tick, so the last few seconds can be replayed as a kill-cam. */
function snapshot(){
  const ents: Actor[] = [G.player, ...G.bots, ...G.echoes, ...G.decoys].filter(e => e.alive)
    .map(e => ({x: e.x, y: e.y, ang: e.ang, team: e.team, slot: e.slot, name: e.name, look: e.look, alive: true, hp: e.hp, maxHp: e.maxHp, isEcho: e.isEcho, isDecoy: e.isDecoy, num: e.num, flash: e.flash, stats: e.stats,
                fx: {...e.fx}, shield: e.shield, light: e.light, phaseT: e.phaseT, walk: e.walk, hitT: e.hitT, frozen: !!e.isEcho && G.frozen[e.team] > 0}));
  G.snaps.push({ents, bullets: G.bullets.map(b => ({x: b.x, y: b.y, vx: b.vx, vy: b.vy, team: b.team})),
                drops: G.drops.map(d => ({...d})), barriers: G.barriers.map(o => ({...o})), zones: G.zones.map(z => ({...z}))});
  if (G.snaps.length > REPLAY_TICKS + 30) G.snaps.shift();
}
export function tick(){
  if (!G) return;
  G.toasts = G.toasts.filter(t => --t.t > 0);
  if (G.parts) stepParts();
  if (G.state === 'rewind'){ if (--G.rewindT <= 0) startLoop(); return; }
  if (G.state === 'replay'){
    if (G.replayPos < G.snaps.length - 1) G.replayPos = Math.min(G.snaps.length - 1, G.replayPos + 0.4);
    else if (--G.replayHold <= 0) afterRound();
    return;
  }
  if (G.state !== 'play') return;
  const rec = G.mode !== 'arena';
  if ((import.meta.env.DEV && window.__autopilot) && !G.player.ai) G.player.ai = newAI();
  // everyone decides from the same snapshot of the world, then everyone moves (fair, like a game server)
  const moves: [Entity, Input][] = [[G.player, (import.meta.env.DEV && window.__autopilot) ? botInput(G.player) : playerInput()], ...G.bots.filter(b => b.alive).map(b => [b, botInput(b)] as [Entity, Input])];
  for (const [e, inp] of moves){ if (rec) e.rec.push(inp); stepEntity(e, inp); }
  for (const e of G.echoes){
    if (!e.alive) continue;
    if (G.frozen[e.team] > 0){ if (e.flash > 0) e.flash--; continue; }
    if (e.idx >= e.rec.length){ if (!e.ai){ e.ai = newAI(); e.auto = true; } stepEntity(e, botInput(e)); continue; }   // replay over: the echo fights on with AI as your teammate
    stepEntity(e, e.rec[e.idx++]);
  }
  stepDecoys();
  G.frozen = G.frozen.map(f => Math.max(0, f - 1));
  for (const e of [G.player, ...G.bots]) if (e.alive && e.trail && e.trail !== 'none'){ const mv = Math.hypot(e.x - (e.px ?? e.x), e.y - (e.py ?? e.y)) > 0.3; if (G.tick % (mv ? 2 : 7) === 0) emitTrail(G.tparts, e.x, e.y, e.trail); e.px = e.x; e.py = e.y; }
  G.zones = G.zones.filter(z => --z.t > 0);
  G.trails = G.trails.filter(t => --t.t > 0);
  const nb = G.barriers.length; G.barriers = G.barriers.filter(o => --o.t > 0); if (G.barriers.length !== nb) rebuildWalls(G.barriers);
  for (const p of G.dropPlan) if (!p.done && G.tick >= p.t){ p.done = true; spawnDrop(p.d); }
  for (const e of [G.player, ...G.bots]){
    if (!e.alive) continue;
    G.drops = G.drops.filter(d => { if (Math.hypot(d.x-e.x, d.y-e.y) > R + 16) return true; applyDrop(e, d.d); return false; });
  }
  stepBullets();
  G.tick++;
  if (G.mode === 'arena'){
    for (const e of [G.player, ...G.bots]){ if (e.prot > 0) e.prot--; if (!e.alive && e.respawnT > 0 && --e.respawnT === 0) respawn(e); }
    if (--G.dropNext <= 0){ G.dropNext = Math.round((10 + Math.random() * 4) * TPS); if (G.drops.length < 3) spawnDrop(pick(DROPS.filter(d => d.id !== 'flare' && d.id !== 'stasis'))); }
    if (Math.max(...G.score) >= ARENA.kills || G.tick >= ARENA.ticks) finish();
    return;
  }
  snapshot();
  if (G.kill){ if (!G.killT) G.killT = 50; else if (--G.killT <= 0) endRound(); }
  else if (G.tick >= LOOP_TICKS) endRound();
}
