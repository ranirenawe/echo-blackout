/**
 * Map drops: power-ups that spawn a few times per loop.
 */
import { LOOP_TICKS, TPS } from '../config/constants';
import { DROPS, FX_TICKS } from '../config/items';
import { pick } from '../rng';
import { emit } from '../events';
import type { DropDef, Entity, Game } from '../types';

export function planDrops(g: Game){
  const types = [...DROPS].sort(() => g.rng() - 0.5).slice(0, 2 + (g.rng() < 0.5 ? 1 : 0));
  let t = (5 + g.rng()*4) * TPS;
  return types.map(d => { const p = {t: Math.round(t), d, done: false}; t += (6 + g.rng()*3) * TPS; return p; })
              .filter(p => p.t < LOOP_TICKS - 60);
}
export function spawnDrop(g: Game, d: DropDef){
  const free = g.world.dropSpots.filter(([x, y]) => !g.drops.some(o => o.x === x && o.y === y));
  const [x, y] = pick(g.rng, free);
  g.drops.push({x, y, d}); emit(g, {type: 'dropSpawn', drop: d.id, x, y});
}
export function applyDrop(g: Game, e: Entity, d: DropDef){
  if (d.id === 'shield') e.shield++;
  else if (d.id === 'stasis') g.frozen[1 - e.team] = FX_TICKS.stasis;
  else e.fx[d.id] = FX_TICKS[d.id];
  emit(g, {type: 'dropPick', drop: d.id, by: e.id, x: e.x, y: e.y});
}
