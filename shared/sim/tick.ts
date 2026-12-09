/**
 * One fixed 60 Hz simulation tick: gather everyone's input from the same world
 * state, step everyone, then resolve bullets, drops, timers and round end.
 */
import { ARENA, LOOP_TICKS, R, REPLAY_TICKS, TPS } from '../config/constants';
import { DROPS } from '../config/items';
import { pick } from '../rng';
import { botInput, newAI } from './ai';
import { applyDrop, spawnDrop } from './drops';
import { afterRound, endRound, finishMatch, respawn, startLoop } from './match';
import { stepBullets, stepDecoys, stepEntity } from './simulation';
import { setBarriers } from '../world/world';
import type { Actor, Entity, Game, Input } from '../types';

/** Records what is on screen this tick, so the last few seconds can be replayed as a kill-cam. */
function snapshot(g: Game){
  const ents: Actor[] = [g.player, ...g.bots, ...g.echoes, ...g.decoys].filter(e => e.alive)
    .map(e => ({x: e.x, y: e.y, ang: e.ang, id: e.id, team: e.team, slot: e.slot, name: e.name, look: e.look, alive: true, hp: e.hp, maxHp: e.maxHp, isEcho: e.isEcho, isDecoy: e.isDecoy, num: e.num, flash: e.flash, stats: e.stats,
                fx: {...e.fx}, shield: e.shield, light: e.light, phaseT: e.phaseT, walk: e.walk, hitT: e.hitT, frozen: !!e.isEcho && g.frozen[e.team] > 0}));
  g.snaps.push({ents, bullets: g.bullets.map(b => ({x: b.x, y: b.y, vx: b.vx, vy: b.vy, team: b.team})),
                drops: g.drops.map(d => ({...d})), barriers: g.barriers.map(o => ({...o})), zones: g.zones.map(z => ({...z}))});
  if (g.snaps.length > REPLAY_TICKS + 30) g.snaps.shift();
}
/**
 * Advances the match one tick. `inputs` holds this tick's input for each human slot;
 * any slot without an input (bots, or a human who stopped sending) is played by the bot AI.
 */
export function tick(g: Game, inputs: Map<number, Input>){
  if (g.state === 'rewind'){ if (--g.rewindT <= 0) startLoop(g); return; }
  if (g.state === 'replay'){
    if (g.replayPos < g.snaps.length - 1) g.replayPos = Math.min(g.snaps.length - 1, g.replayPos + 0.4);
    else if (--g.replayHold <= 0) afterRound(g);
    return;
  }
  if (g.state !== 'play') return;
  const rec = g.mode !== 'arena';
  const moves: [Entity, Input][] = [g.player, ...g.bots].filter(e => e.alive || g.humanSlots.includes(e.slot)).map(e => {
    const inp = inputs.get(e.slot);
    if (inp) return [e, inp];
    if (!e.ai) e.ai = newAI();
    return [e, botInput(g, e)];
  });
  for (const [e, inp] of moves){ if (rec) e.rec.push(inp); stepEntity(g, e, inp); }
  for (const e of g.echoes){
    if (!e.alive) continue;
    if (g.frozen[e.team] > 0){ if (e.flash > 0) e.flash--; continue; }
    if (e.idx >= e.rec.length){ if (!e.ai){ e.ai = newAI(); e.auto = true; } stepEntity(g, e, botInput(g, e)); continue; }   // replay over: the echo fights on with AI as your teammate
    stepEntity(g, e, e.rec[e.idx++]);
  }
  stepDecoys(g);
  g.frozen = g.frozen.map(f => Math.max(0, f - 1));
  g.zones = g.zones.filter(z => --z.t > 0);
  const nb = g.barriers.length; g.barriers = g.barriers.filter(o => --o.t > 0); if (g.barriers.length !== nb) setBarriers(g.world, g.barriers);
  for (const p of g.dropPlan) if (!p.done && g.tick >= p.t){ p.done = true; spawnDrop(g, p.d); }
  for (const e of [g.player, ...g.bots]){
    if (!e.alive) continue;
    g.drops = g.drops.filter(d => { if (Math.hypot(d.x-e.x, d.y-e.y) > R + 16) return true; applyDrop(g, e, d.d); return false; });
  }
  stepBullets(g);
  g.tick++;
  if (g.mode === 'arena'){
    for (const e of [g.player, ...g.bots]){ if (e.prot > 0) e.prot--; if (!e.alive && e.respawnT > 0 && --e.respawnT === 0) respawn(g, e); }
    if (--g.dropNext <= 0){ g.dropNext = Math.round((10 + g.rng() * 4) * TPS); if (g.drops.length < 3) spawnDrop(g, pick(g.rng, DROPS.filter(d => d.id !== 'flare' && d.id !== 'stasis'))); }
    if (Math.max(...g.score) >= ARENA.kills || g.tick >= ARENA.ticks) finishMatch(g);
    return;
  }
  snapshot(g);
  if (g.kill){ if (!g.killT) g.killT = 50; else if (--g.killT <= 0) endRound(g); }
  else if (g.tick >= LOOP_TICKS) endRound(g);
}
