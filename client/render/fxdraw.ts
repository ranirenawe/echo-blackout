/**
 * Draws the effects store. Two layers: the floor layer goes under the darkness (you only
 * see it where light falls), the air layer glows on top of it.
 */
import type { Fx } from '../game/fx';
import { drawPerson } from './entities';

const TAU = Math.PI * 2;
/** People who asked their system for less motion get no flashes or drifting screens. */
export const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// A soft round light, painted once per colour and stamped (far cheaper than a gradient per particle).
const sprites = new Map<string, HTMLCanvasElement>();
export function glowSprite(color: string): HTMLCanvasElement {
  let s = sprites.get(color); if (s) return s;
  if (sprites.size > 48) sprites.clear();                          // colour-shifting outfits make many
  s = document.createElement('canvas'); s.width = s.height = 64;
  const c = s.getContext('2d')!; c.fillStyle = color; c.fillRect(0, 0, 64, 64);
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.25, 'rgba(0,0,0,.5)'); g.addColorStop(0.6, 'rgba(0,0,0,.13)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.globalCompositeOperation = 'destination-in'; c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  sprites.set(color, s); return s;
}
export function drawGlow(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string){ c.drawImage(glowSprite(color), x - r, y - r, r * 2, r * 2); }

function drawGhosts(c: CanvasRenderingContext2D, fx: Fx, hidden: boolean){
  for (const o of fx.ghosts) if (o.hidden === hidden){
    const k = o.life / o.max;
    c.globalAlpha = k * 0.3; drawPerson(c, o.x, o.y, o.ang, o.look, o.gunId, 0, 0);
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = k * 0.4; drawGlow(c, o.x, o.y, 24, o.color); c.globalCompositeOperation = 'source-over';
  }
  c.globalAlpha = 1;
}

/** Under the darkness: scars, stains, casings and enemy afterimages. */
export function drawFloorFx(c: CanvasRenderingContext2D, fx: Fx){
  for (const m of fx.marks){
    c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.arc(m.x, m.y, m.s * 2, 0, TAU); c.fill();
    c.fillStyle = '#05060a'; c.beginPath(); c.arc(m.x, m.y, m.s, 0, TAU); c.fill();
  }
  for (const d of fx.decals){
    const g = c.createRadialGradient(d.x, d.y, 0, d.x, d.y, d.r);
    g.addColorStop(0, 'rgba(0,0,0,0.7)'); g.addColorStop(0.6, 'rgba(0,0,0,0.4)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.beginPath(); c.arc(d.x, d.y, d.r, 0, TAU); c.fill();
    c.fillStyle = d.color; c.globalAlpha = 0.5; c.beginPath();
    for (const [x, y, r] of d.drops ?? []){ c.moveTo(d.x + x + r, d.y + y); c.arc(d.x + x, d.y + y, r, 0, TAU); }
    c.fill(); c.globalAlpha = 1;
  }
  for (const o of fx.shells){
    c.save(); c.globalAlpha = Math.min(1, o.t / 90); c.translate(o.x, o.y); c.rotate(o.ang);
    c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(-2, -0.4, 5, 2.6); c.fillStyle = '#d9a441'; c.fillRect(-2.5, -1.2, 5, 2.4); c.fillStyle = '#ffe2a0'; c.fillRect(-2.5, -1.2, 5, 0.8);
    c.restore();
  }
  drawGhosts(c, fx, true);
}

/** Over the darkness: your side's afterimages, light, sparks, splinters, shockwaves. */
export function drawAirFx(c: CanvasRenderingContext2D, fx: Fx){
  drawGhosts(c, fx, false);
  c.lineCap = 'round';
  for (const p of fx.parts) if (p.color === 'smoke'){
    c.globalAlpha = p.life / p.max * 0.3; drawGlow(c, p.x, p.y, p.size * 2.4, '#8a93a6');
  }
  c.globalCompositeOperation = 'lighter';
  for (const o of fx.glows){ const k = o.life / o.max; c.globalAlpha = k * k * (calm ? 0.3 : 0.75); drawGlow(c, o.x, o.y, o.r * (1.15 - k * 0.15), o.color); }
  for (const p of fx.parts){
    if (p.color === 'smoke') continue;
    const a = p.life / p.max;
    if (p.kind === 'spark'){
      c.strokeStyle = p.color; c.lineWidth = p.size * (0.4 + a); c.globalAlpha = a;
      c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 2.6, p.y - p.vy * 2.6); c.stroke();
      c.globalAlpha = a * 0.9; c.fillStyle = '#fff'; c.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    } else if (p.kind === 'shard'){
      const s = p.size, r = p.rot ?? 0, glint = 0.45 + 0.55 * Math.abs(Math.sin(r * 2));      // catches the light as it turns
      c.fillStyle = p.color; c.globalAlpha = a * glint;
      c.beginPath(); c.moveTo(p.x + Math.cos(r) * s * 1.7, p.y + Math.sin(r) * s * 1.7);
      c.lineTo(p.x + Math.cos(r + 2.3) * s, p.y + Math.sin(r + 2.3) * s); c.lineTo(p.x + Math.cos(r + 3.7) * s * 0.8, p.y + Math.sin(r + 3.7) * s * 0.8); c.fill();
    } else { c.globalAlpha = a; drawGlow(c, p.x, p.y, p.size * (1.6 + a * 1.6), p.color); }
  }
  for (const o of fx.fractures){                                       // cracks race outward, then fade
    const grow = Math.min(1, (34 - o.life) / 8), n = 1 + Math.floor(grow * 4);
    c.strokeStyle = o.color; c.globalAlpha = Math.min(1, o.life / 22); c.lineWidth = 1.6; c.beginPath();
    for (const l of o.lines){ c.moveTo(o.x + l[0][0], o.y + l[0][1]); for (let i = 1; i <= n && i < l.length; i++) c.lineTo(o.x + l[i][0], o.y + l[i][1]); }
    c.stroke(); c.globalAlpha *= 0.25; c.lineWidth = 5; c.stroke();
  }
  for (const r of fx.rings){
    const k = r.life / 24; c.strokeStyle = r.color;
    c.globalAlpha = k * 0.8; c.lineWidth = 0.5 + 3 * k * (r.big ? 1.6 : 1); c.beginPath(); c.arc(r.x, r.y, r.r, 0, TAU); c.stroke();
    c.globalAlpha = k * 0.18; c.lineWidth = 14 * k; c.stroke();
  }
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
}
