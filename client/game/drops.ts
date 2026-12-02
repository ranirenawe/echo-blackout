/**
 * Map drops: power-ups that spawn a few times per loop.
 */
import { LOOP_TICKS, TPS } from '../../shared/config/constants';
import { DROPS, FX_TICKS } from '../../shared/config/items';
import { pick } from '../../shared/rng';
import { emit } from '../../shared/events';
import { G } from './match';
import type { DropDef, Entity } from '../../shared/types';

export function planDrops(){
  const types = [...DROPS].sort(() => G.rng() - 0.5).slice(0, 2 + (G.rng() < 0.5 ? 1 : 0));
  let t = (5 + G.rng()*4) * TPS;
  return types.map(d => { const p = {t: Math.round(t), d, done: false}; t += (6 + G.rng()*3) * TPS; return p; })
              .filter(p => p.t < LOOP_TICKS - 60);
}
export function spawnDrop(d: DropDef){
  const free = G.world.dropSpots.filter(([x, y]) => !G.drops.some(o => o.x === x && o.y === y));
  const [x, y] = pick(G.rng, free);
  G.drops.push({x, y, d}); emit(G, {type: 'dropSpawn', drop: d.id, x, y});
}
export function applyDrop(e: Entity, d: DropDef){
  if (d.id === 'shield') e.shield++;
  else if (d.id === 'stasis') G.frozen[1 - e.team] = FX_TICKS.stasis;
  else e.fx[d.id] = FX_TICKS[d.id];
  emit(G, {type: 'dropPick', drop: d.id, by: e.id, x: e.x, y: e.y});
}
