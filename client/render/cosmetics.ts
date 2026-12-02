/**
 * Cosmetic visuals in the browser: color-shifting outfit colors and the trail particle
 * system (used by the game and by the menu previews).
 */
import { skinLook } from '../../shared/config/cosmetics';
import type { TrailParticle } from '../../shared/types';

export const resolveColor = (c: string): string => c === 'prism' ? `hsl(${(performance.now() / 8) % 360},85%,60%)` : c;
export const skinColor = (id: string): string => resolveColor(skinLook(id).accent);
// trail particles: shared by the game and the menu previews
export function emitTrail(arr: TrailParticle[], x: number, y: number, style: string | undefined){
  if (!style || style === 'none') return;
  const r = Math.random, j = () => (r() - 0.5);
  const P: TrailParticle = {x: x + j() * 14, y: y + j() * 14, style, life: 40, max: 40, vx: j() * 0.4, vy: j() * 0.4, size: 1.6, seed: r() * 6, color: '#ffffff'};
  if (style === 'embers'){ P.vx = j() * 0.5; P.vy = -0.35 - r() * 0.45; P.color = r() < 0.5 ? '#ff9f43' : '#ffd27a'; }
  else if (style === 'frost'){ P.vy = 0.15 + r() * 0.25; P.life = P.max = 55; P.size = 2; P.color = '#d6f3ff'; }
  else if (style === 'toxic'){ P.size = 1.5 + r() * 2; P.life = P.max = 34; P.color = '#5dffa0'; }
  else if (style === 'stardust'){ P.life = P.max = 50; P.size = 1.3 + r(); P.color = r() < 0.5 ? '#ffe9a8' : '#ffffff'; }
  else if (style === 'void'){ P.size = 3 + r() * 3; P.life = P.max = 50; P.color = '#7a4fd6'; P.vx *= 0.5; P.vy *= 0.5; }
  else if (style === 'rainbow'){ P.color = `hsl(${(performance.now() / 4 + r() * 60) % 360},95%,65%)`; P.life = P.max = 36; P.size = 1.9; }
  arr.push(P);
  if (arr.length > 500) arr.splice(0, arr.length - 500);
}
export function stepTrail(arr: TrailParticle[]){
  for (const p of arr){ p.x += p.vx; p.y += p.vy; p.life--; if (p.style === 'void' || p.style === 'toxic') p.size += 0.06; }
  for (let i = arr.length - 1; i >= 0; i--) if (arr[i].life <= 0) arr.splice(i, 1);
}
export function drawTrail(c: CanvasRenderingContext2D, arr: TrailParticle[]){
  const now = performance.now() / 1000;
  for (const p of arr){
    const a = p.life / p.max;
    if (p.style === 'void'){ c.globalCompositeOperation = 'source-over'; c.globalAlpha = a * 0.35; c.fillStyle = p.color; c.beginPath(); c.arc(p.x, p.y, p.size, 0, Math.PI*2); c.fill(); continue; }
    c.globalCompositeOperation = 'lighter';
    if (p.style === 'toxic'){ c.globalAlpha = a * 0.8; c.strokeStyle = p.color; c.lineWidth = 0.8; c.beginPath(); c.arc(p.x, p.y, p.size, 0, Math.PI*2); c.stroke(); continue; }
    if (p.style === 'frost'){ c.globalAlpha = a; c.strokeStyle = p.color; c.lineWidth = 0.7; const z = p.size;
      c.beginPath(); c.moveTo(p.x - z, p.y); c.lineTo(p.x + z, p.y); c.moveTo(p.x, p.y - z); c.lineTo(p.x, p.y + z); c.stroke(); continue; }
    c.globalAlpha = p.style === 'stardust' ? a * (0.4 + 0.6 * Math.abs(Math.sin(now * 6 + p.seed))) : a;
    c.fillStyle = p.color; c.beginPath(); c.arc(p.x, p.y, p.size * (0.5 + a * 0.5), 0, Math.PI*2); c.fill();
  }
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
}
