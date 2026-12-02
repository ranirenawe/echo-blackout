/**
 * Pre-rendered map background and the flashlight / light-cone geometry.
 */
import { MAPS } from '../../shared/config/maps';
import { vS, vX, vY } from './camera';
import { castRay } from '../../shared/world/geometry';
import { H, SPAWNS, W, WALLS } from '../../shared/world/walls';
import type { Actor } from '../../shared/types';

// pre-rendered floor + walls
/** Small seeded random generator (mulberry32), so the floor looks the same every time. */
function rng(seed: number){ return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function drawWallBlock(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, tint?: boolean){
  const g = c.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, tint ? '#4d6290' : '#3d4456'); g.addColorStop(1, tint ? '#2c3a5c' : '#262b37');
  c.fillStyle = g; c.fillRect(x, y, w, h);
  c.strokeStyle = 'rgba(255,255,255,0.035)'; c.lineWidth = 1;
  if (w >= h) for (let i = x + 20; i < x + w; i += 20){ c.beginPath(); c.moveTo(i, y + 2); c.lineTo(i, y + h - 2); c.stroke(); }
  else for (let i = y + 20; i < y + h; i += 20){ c.beginPath(); c.moveTo(x + 2, i); c.lineTo(x + w - 2, i); c.stroke(); }
  c.strokeStyle = tint ? 'rgba(170,200,255,0.55)' : 'rgba(170,185,215,0.32)'; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(x + 0.75, y + h); c.lineTo(x + 0.75, y + 0.75); c.lineTo(x + w, y + 0.75); c.stroke();
  c.strokeStyle = 'rgba(0,0,0,0.55)';
  c.beginPath(); c.moveTo(x + w - 0.75, y); c.lineTo(x + w - 0.75, y + h - 0.75); c.lineTo(x, y + h - 0.75); c.stroke();
  c.fillStyle = 'rgba(200,210,230,0.25)';
  for (const [px, py] of [[x + 4, y + 4], [x + w - 4, y + 4], [x + 4, y + h - 4], [x + w - 4, y + h - 4]]){ c.beginPath(); c.arc(px, py, 1.2, 0, Math.PI*2); c.fill(); }
}
let BG: HTMLCanvasElement | null = null; const BGS: Record<string, HTMLCanvasElement> = {};
/** Switches the cached floor texture and scatters dust motes for a newly loaded map. */
export function prepareMapVisuals(id: string){
  BG = BGS[id] || (BGS[id] = buildBG(id));
  for (const mo of MOTES){ mo.x = Math.random() * W; mo.y = Math.random() * H; }
}
export const background = () => BG!;
/** Paints a map's floor and walls once into an offscreen canvas (drawn every frame as one image). */
export function buildBG(id: string){
  const BGc = document.createElement('canvas');
  const S = id === 'arena' ? 1.5 : 2; BGc.width = W * S; BGc.height = H * S;
  const c = BGc.getContext('2d')!; c.scale(S, S);
  const r = rng(7);
  c.fillStyle = '#171a21'; c.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 40) for (let y = 0; y < H; y += 40){
    c.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${(r() * 0.035).toFixed(3)})`; c.fillRect(x, y, 40, 40);
  }
  c.fillStyle = 'rgba(90,100,125,0.05)'; c.fillRect(W * 0.3, H * 0.2, W * 0.4, H * 0.6);                         // central concrete pad
  c.strokeStyle = '#0e1015'; c.lineWidth = 1;
  for (let x = 0; x <= W; x += 40){ c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
  for (let y = 0; y <= H; y += 40){ c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  for (let i = 0; i < 22 * W * H / 1024000; i++){                                                                   // stains
    const x = r() * W, y = r() * H, rad = 15 + r() * 45, g = c.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, 'rgba(0,0,0,0.28)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.beginPath(); c.arc(x, y, rad, 0, Math.PI*2); c.fill();
  }
  c.strokeStyle = 'rgba(0,0,0,0.45)'; c.lineWidth = 1;                                            // cracks
  for (let i = 0; i < 26 * W * H / 1024000; i++){ let x = r() * W, y = r() * H; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 5; k++){ x += (r() - 0.5) * 40; y += (r() - 0.5) * 40; c.lineTo(x, y); } c.stroke(); }
  c.setLineDash([18, 14]); c.strokeStyle = 'rgba(255,255,255,0.05)'; c.lineWidth = 3;             // painted lane line
  c.beginPath(); c.moveTo(150, H/2); c.lineTo(W - 150, H/2); c.stroke(); c.setLineDash([]);
  const pads = (MAPS[id].spawnPool || SPAWNS.map(sp => [sp.x, sp.y])).map(([x, y]) => [x, y, '200,210,230'] as const);
  for (const [sx, sy, col] of pads){                                                              // spawn pads with hazard stripes
    const x0 = Math.max(0, sx - 44), y0 = Math.max(0, sy - 44);
    c.save(); c.beginPath(); c.rect(x0, y0, 88, 88); c.clip();
    c.fillStyle = `rgba(${col},0.06)`; c.fillRect(x0, y0, 88, 88);
    c.strokeStyle = 'rgba(255,204,77,0.16)'; c.lineWidth = 6;
    for (let k = -100; k < 100; k += 16){ c.beginPath(); c.moveTo(x0 + 44 + k, y0); c.lineTo(x0 + 44 + k + 88, y0 + 88); c.stroke(); }
    c.restore();
    c.fillStyle = '#171a21'; c.fillRect(x0 + 8, y0 + 8, 72, 72);
    c.strokeStyle = `rgba(${col},0.25)`; c.lineWidth = 1.5; c.strokeRect(x0 + 8, y0 + 8, 72, 72);
  }
  c.save(); c.filter = 'blur(5px)'; c.fillStyle = 'rgba(0,0,0,0.6)';                               // wall shadows
  for (const [x, y, w, h] of WALLS) c.fillRect(x + 5, y + 7, w, h);
  c.restore();
  for (const [x, y, w, h] of WALLS) drawWallBlock(c, x, y, w, h);
  const v = c.createRadialGradient(W/2, H/2, H * 0.35, W/2, H/2, W * 0.7);                       // edge darkening
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.45)'); c.fillStyle = v; c.fillRect(0, 0, W, H);
  c.strokeStyle = 'rgba(120,135,160,0.35)'; c.lineWidth = 2; c.strokeRect(1, 1, W - 2, H - 2);
  return BGc;
}
export const MOTES = Array.from({length: 140}, () => ({x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - 0.5) * 0.15, vy: (Math.random() - 0.5) * 0.15, s: 0.6 + Math.random() * 1.2, p: Math.random() * 6}));
export function lightPath(c: CanvasRenderingContext2D, e: Actor){
  const {half, range} = e.stats, n = e.isEcho || e.isDecoy ? 20 : 40;
  c.beginPath(); c.moveTo(e.x, e.y);
  for (let i = 0; i <= n; i++){ const a = e.ang - half + 2*half*i/n, cs = Math.cos(a), sn = Math.sin(a), d = castRay(e.x, e.y, cs, sn, range); c.lineTo(e.x + cs*d, e.y + sn*d); }
  c.closePath();
}
// skip lights the camera can't see; echoes and decoys use fewer rays
export const onScreen = (x: number, y: number, r: number) => x + r > -vX / vS && x - r < (innerWidth - vX) / vS && y + r > -vY / vS && y - r < (innerHeight - vY) / vS;
export function cutLight(c: CanvasRenderingContext2D, e: Actor, k = 1){
  if (!onScreen(e.x, e.y, e.stats.range)) return;
  const {half, range} = e.stats, n = e.isEcho || e.isDecoy || k < 1 ? 24 : 48;
  const g = c.createRadialGradient(e.x, e.y, 10, e.x, e.y, range);
  g.addColorStop(0, `rgba(0,0,0,${k})`); g.addColorStop(0.75, `rgba(0,0,0,${0.85*k})`); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.beginPath(); c.moveTo(e.x, e.y);
  for (let i = 0; i <= n; i++){
    const a = e.ang - half + 2*half*i/n, cs = Math.cos(a), sn = Math.sin(a);
    const d = castRay(e.x, e.y, cs, sn, range);
    c.lineTo(e.x + cs*d, e.y + sn*d);
  }
  c.closePath(); c.fill();
}
export function cutCircle(c: CanvasRenderingContext2D, x: number, y: number, r: number, a: number){
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI*2); c.fill();
}
export const GUN_LEN: Record<string, number> = {pistol: 9, silenced: 15, smg: 13, shotgun: 17, rifle: 19, sniper: 26};
export function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number){ c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); c.fill(); }
