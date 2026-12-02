/**
 * Map drops: power-ups that spawn a few times per loop.
 */
import { sfx } from '../audio/sound';
import { COLORS, LOOP_TICKS, TPS } from '../../shared/config/constants';
import { DROPS, FX_TICKS } from '../../shared/config/items';
import { pick } from '../core/profile';
import { burst, ring } from './effects';
import { G } from './match';
import { who } from './helpers';
import { DROP_SPOTS } from '../../shared/world/walls';
import type { DropDef, Entity } from '../../shared/types';

export function planDrops(){
  const types = [...DROPS].sort(() => Math.random() - 0.5).slice(0, 2 + (Math.random() < 0.5 ? 1 : 0));
  let t = (5 + Math.random()*4) * TPS;
  return types.map(d => { const p = {t: Math.round(t), d, done: false}; t += (6 + Math.random()*3) * TPS; return p; })
              .filter(p => p.t < LOOP_TICKS - 60);
}
export function toast(text: string, color: string){ G.toasts.push({text, color, t: 150}); if (G.toasts.length > 3) G.toasts.shift(); }
export function spawnDrop(d: DropDef){
  const free = DROP_SPOTS.filter(([x, y]) => !G.drops.some(o => o.x === x && o.y === y));
  const [x, y] = pick(free);
  G.drops.push({x, y, d}); sfx('drop', x, y, {maxD: 2000, vol: 0.8});
  toast(`${d.name} dropped`, d.color);
}
export function applyDrop(e: Entity, d: DropDef){
  if (d.id === 'shield') e.shield++;
  else if (d.id === 'stasis') G.frozen[1 - e.team] = FX_TICKS.stasis;
  else e.fx[d.id] = FX_TICKS[d.id];
  toast(`${who(e)} grabbed ${d.name}`, COLORS[e.team]); sfx('pickup', e.x, e.y); ring(e.x, e.y, d.color); burst(e.x, e.y, 14, d.color, 3, 22, 1.6);
}
