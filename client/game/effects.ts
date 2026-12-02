/**
 * Visual-only effects: particles, rings, corpses, kill popups.
 */
import { sfx } from '../audio/sound';
import { COLORS, TEAM_P } from '../../shared/config/constants';
import { stepTrail } from '../../shared/config/cosmetics';
import { G } from './match';
import { lookOf, who } from './helpers';
import type { Actor, Bullet, Entity } from '../../shared/types';

export function burst(x: number, y: number, n: number, color: string, speed: number, life: number, size: number, drag = 0.9){
  if (!G) return;
  for (let i = 0; i < n; i++){
    const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
    G.parts.push({x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.6 + Math.random() * 0.4), max: life, color, size, drag});
  }
  if (G.parts.length > 600) G.parts.splice(0, G.parts.length - 600);
}
export function cone(x: number, y: number, ang: number, n: number, color: string, speed: number, life: number, size: number, spread = 0.5){
  for (let i = 0; i < n; i++){
    const a = ang + (Math.random() - 0.5) * spread, v = speed * (0.4 + Math.random() * 0.6);
    G.parts.push({x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.6 + Math.random() * 0.4), max: life, color, size, drag: 0.86});
  }
}
export function smoke(x: number, y: number, n: number){ for (let i = 0; i < n; i++) G.parts.push({x, y, vx: (Math.random()-0.5)*0.6, vy: (Math.random()-0.5)*0.6, life: 40, max: 40, color: 'smoke', size: 4 + Math.random()*3, drag: 0.96}); }
export function ring(x: number, y: number, color: string){ G.rings.push({x, y, r: 6, life: 24, color}); }
/** Death feedback: corpse, blood decal, sounds and the ELIMINATED popup. */
export function onKill(victim: Actor, killer: Entity, b: Bullet){
  const look = lookOf(victim);
  const sp = Math.hypot(b.vx, b.vy) || 1;
  G.corpses.push({x: victim.x, y: victim.y, ang: victim.ang, look, gunId: victim.stats.gunId, vx: b.vx / sp * 4.5, vy: b.vy / sp * 4.5,
                  spin: (Math.random() - 0.5) * 0.25, fall: 0, t: G.mode === 'arena' ? 360 : 99999});
  G.decals.push({x: victim.x, y: victim.y, r: 22 + Math.random() * 8, color: COLORS[victim.team]});
  sfx('kill', victim.x, victim.y, {maxD: 1400}); if (killer.team === TEAM_P && killer.slot === 0) sfx('killsting'); if (victim === G.player) sfx('death');
  if (killer.team === TEAM_P) G.popups.push({text: `ELIMINATED ${who(victim)}`, color: '#ffcc4d', t: 110, big: true, mark: true});
  if (victim === G.player) G.popups.push({text: `ELIMINATED BY ${who(killer)}`, color: '#ff5a4f', t: 130, big: true});
}
export function stepParts(){
  for (const p of G.parts){ p.x += p.vx; p.y += p.vy; p.vx *= p.drag; p.vy *= p.drag; p.life--; if (p.color === 'smoke') p.size += 0.15; }
  G.parts = G.parts.filter(p => p.life > 0);
  for (const r of G.rings){ r.r += 3.2; r.life--; }
  G.rings = G.rings.filter(r => r.life > 0);
  G.shake *= 0.85; G.hurt *= 0.92;
  for (const c of G.corpses){ c.x += c.vx; c.y += c.vy; c.vx *= 0.86; c.vy *= 0.86; c.ang += c.spin; c.spin *= 0.88; c.fall = Math.min(1, c.fall + 0.08); c.t--; }
  G.corpses = G.corpses.filter(c => c.t > 0);
  for (const p of G.popups) p.t--;
  G.popups = G.popups.filter(p => p.t > 0);
  if (G.tparts) stepTrail(G.tparts);
}
