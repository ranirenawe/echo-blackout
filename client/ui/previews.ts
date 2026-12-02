/**
 * Animated shop previews: guns fire, skills demonstrate themselves.
 */
import { GUNS } from '../../shared/config/arsenal';
import { skinLook } from '../../shared/config/cosmetics';
import { BOT_LOOKS } from '../../shared/config/queues';
import { $ } from '../core/dom';
import { drawPerson } from '../render/entities';
import { drawWallBlock } from '../render/world';
import { GUN_LEN } from '../../shared/config/arsenal';
import { hubTab } from './hub';
import type { Look } from '../../shared/types';

// ---------- animated shop previews (weapons fire, skills demonstrate themselves) ----------
const hash = (n: number) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
function scene(c: CanvasRenderingContext2D){                                       // shared dark floor for previews (220 x 130 logical)
  c.fillStyle = '#0c111d'; c.fillRect(0, 0, 220, 130);
  c.strokeStyle = 'rgba(255,255,255,0.04)'; c.lineWidth = 1;
  for (let x = 0; x <= 220; x += 20){ c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 130); c.stroke(); }
  for (let y = 0; y <= 130; y += 20){ c.beginPath(); c.moveTo(0, y); c.lineTo(220, y); c.stroke(); }
}
function beam(c: CanvasRenderingContext2D, x: number, y: number, ang: number, len = 150, half = 0.42, a = 0.16){
  const g = c.createRadialGradient(x, y, 4, x, y, len); g.addColorStop(0, `rgba(255,225,160,${a})`); g.addColorStop(1, 'rgba(255,225,160,0)');
  c.fillStyle = g; c.beginPath(); c.moveTo(x, y); c.arc(x, y, len, ang - half, ang + half); c.closePath(); c.fill();
}
function tracer(c: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, col = '#ffd27a'){
  c.save(); c.globalCompositeOperation = 'lighter'; const g = c.createLinearGradient(x1, y1, x2, y2); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, col);
  c.strokeStyle = g; c.lineWidth = 2.5; c.lineCap = 'round'; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); c.restore();
}
function flashAt(c: CanvasRenderingContext2D, x: number, y: number, r: number){ c.save(); c.globalCompositeOperation = 'lighter'; const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,248,220,1)'); g.addColorStop(0.4, 'rgba(255,190,90,.7)'); g.addColorStop(1, 'rgba(255,140,40,0)'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI*2); c.fill(); c.restore(); }
function ringAt(c: CanvasRenderingContext2D, x: number, y: number, r: number, col: string, a: number){ c.globalAlpha = a; c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); c.arc(x, y, r, 0, Math.PI*2); c.stroke(); c.globalAlpha = 1; }
const ENEMY = BOT_LOOKS[0];

function gunPreview(c: CanvasRenderingContext2D, t: number, id: string, look: Look){
  const g = GUNS[id], interval = Math.max(0.1, g.cd / 60), mx = 64, my = 70, len = (12 + (GUN_LEN[id] || 10)) * 1.2;
  scene(c); beam(c, 40, my, 0, 190, 0.35, 0.10);
  // a target dummy for scale
  c.fillStyle = '#26304a'; c.fillRect(196, 40, 10, 60);
  const now = t, k0 = Math.floor(now / interval);
  for (let k = k0; k > k0 - 12; k--){
    const ts = k * interval, age = now - ts; if (age < 0 || age > 0.6) continue;
    const n = g.pellets;
    for (let pI = 0; pI < n; pI++){
      const a = (hash(k * 13 + pI) - 0.5) * g.spread * 1.6, sp = g.speed * 60 * 0.42;
      const d = age * sp, x = mx + 20 + len * 0.4 + Math.cos(a) * d, y = my + Math.sin(a) * d;
      if (x > 196) continue;
      tracer(c, x - Math.cos(a) * 18, y - Math.sin(a) * 18, x, y, '#ffcf7a');
    }
  }
  const sinceShot = now - k0 * interval;
  drawPerson(c, 40, my, 0, look, id, 0, 0);
  if (sinceShot < 0.07) flashAt(c, 40 + len, my + 0.5, g.flashR / 7);
}

function skillPreview(c: CanvasRenderingContext2D, t: number, id: string, look: Look, gun: string){
  scene(c);
  const T = ({dash: 2.4, phase: 3.2, rewind: 3.2, decoy: 3.4, blackout: 3.4, barrier: 3.2} as Record<string, number>)[id] ?? 3, p = t % T;
  if (id === 'dash'){
    let x = 30 + Math.min(p, 0.8) * 28;
    if (p > 0.8){ const q = Math.min(1, (p - 0.8) / 0.25); x = 52 + q * 110; for (let i = 1; i <= 4; i++){ c.globalAlpha = 0.18 * (1 - i / 5); drawPerson(c, x - i * 22 * q, 70, 0, look, gun, 0, 0); } c.globalAlpha = 1; }
    if (p > 1.05) x = 162 + (p - 1.05) * 10;
    beam(c, x, 70, 0, 110, 0.35, 0.09);
    if (p > 0.8 && p < 1.2){ c.fillStyle = 'rgba(140,148,168,0.25)'; for (let i = 0; i < 5; i++){ c.beginPath(); c.arc(52 + i * 16, 74 + (hash(i) - 0.5) * 8, 5 + i, 0, Math.PI*2); c.fill(); } }
    drawPerson(c, x, 70, 0, look, gun, p * 50, 0);
  } else if (id === 'phase'){
    drawWallBlock(c, 100, 18, 22, 94);
    const x = 30 + p * 52, inside = x > 92 && x < 130;
    c.globalAlpha = inside ? 0.45 : 1; drawPerson(c, x, 65, 0, look, gun, p * 50, 0); c.globalAlpha = 1;
    if (inside){ c.setLineDash([2, 3]); ringAt(c, x, 65, 20, '#b98cff', 0.9); c.setLineDash([]); }
  } else if (id === 'rewind'){
    const sx = 40, sy = 95, ex = 165, ey = 40, q = Math.min(1, p / 1.8), x = p < 1.8 ? sx + (ex - sx) * q : sx, y = p < 1.8 ? sy + (ey - sy) * q : sy;
    c.setLineDash([3, 5]); c.strokeStyle = 'rgba(79,209,255,0.45)'; c.lineWidth = 2; c.beginPath(); c.moveTo(sx, sy); c.lineTo(p < 1.8 ? x : ex, p < 1.8 ? y : ey); c.stroke(); c.setLineDash([]);
    if (p >= 1.8 && p < 2.3){ c.globalAlpha = 1 - (p - 1.8) / 0.5; drawPerson(c, ex, ey, -0.4, look, gun, 0, 0); c.globalAlpha = 1; ringAt(c, sx, sy, 10 + (p - 1.8) * 60, '#4fd1ff', 1 - (p - 1.8) / 0.5); }
    c.globalAlpha = 0.25; drawPerson(c, sx, sy, -0.4, look, gun, 0, 0); c.globalAlpha = 1;
    drawPerson(c, x, y, -0.4, look, gun, p * 50, 0);
  } else if (id === 'decoy'){
    const ex = 192, ey = 32;
    drawPerson(c, 34, 70, 0, look, gun, 0, 0);
    if (p > 0.4){
      const dx = 50 + Math.min(p - 0.4, 1.6) * 70, popped = p > 2.1;
      if (!popped){ beam(c, dx, 70, 0, 120, 0.38, 0.14); c.globalAlpha = 0.85; drawPerson(c, dx, 70, 0, look, gun, p * 50, 0); c.globalAlpha = 1; }
      else if (p < 2.6) ringAt(c, 162, 70, 6 + (p - 2.1) * 70, '#c9d3e6', 1 - (p - 2.1) / 0.5);
      if (p > 1.5 && p < 2.1) for (let k = 0; k < 3; k++){ const a = ((p - 1.5) * 5 + k * 0.33) % 1; tracer(c, ex - 10 + (dx - ex + 10) * (a - 0.15), ey + 8 + (70 - ey - 8) * (a - 0.15), ex - 10 + (dx - ex + 10) * a, ey + 8 + (70 - ey - 8) * a, '#ff6a5a'); }
    }
    drawPerson(c, ex, ey, Math.atan2(70 - ey, 120 - ex), ENEMY, 'rifle', 0, 0);
  } else if (id === 'blackout'){
    const px = 34, py = 70, ex = 170, ey = 66;
    beam(c, px, py, 0, 190, 0.32, 0.18);
    drawPerson(c, ex, ey, Math.PI, ENEMY, 'pistol', 0, 0);
    drawPerson(c, px, py, 0, look, gun, 0, 0);
    if (p > 0.6 && p < 1.1){ const q = (p - 0.6) / 0.5; c.fillStyle = '#b98cff'; c.beginPath(); c.arc(px + (ex - px) * q, py - Math.sin(q * Math.PI) * 30 + (ey - py) * q, 3.5, 0, Math.PI*2); c.fill(); }
    if (p >= 1.1){
      const grow = Math.min(1, (p - 1.1) / 0.25), fade = p > 2.9 ? 1 - (p - 2.9) / 0.5 : 1, r = 50 * grow;
      const g = c.createRadialGradient(ex, ey, r * 0.55, ex, ey, r + 0.01); g.addColorStop(0, `rgba(0,0,0,${0.98 * fade})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.beginPath(); c.arc(ex, ey, r, 0, Math.PI*2); c.fill();
      c.setLineDash([5, 5]); ringAt(c, ex, ey, r, '#b98cff', 0.6 * fade); c.setLineDash([]);
    }
  } else if (id === 'barrier'){
    const px = 36, py = 65, ex = 192, ey = 65, up = p > 0.6 && p < 2.7;
    drawPerson(c, px, py, 0, look, gun, 0, 0);
    drawPerson(c, ex, ey, Math.PI, ENEMY, 'smg', 0, 0);
    if (up){ c.globalAlpha = Math.min(1, (p - 0.6) * 5, (2.7 - p) * 5); drawWallBlock(c, 74, 22, 14, 86, true); c.globalAlpha = 1; }
    for (let k = 0; k < 6; k++){
      const ts = Math.floor(p / 0.22) * 0.22 - k * 0.22, age = p - ts; if (ts < 0 || age > 0.7) continue;
      const x = ex - 18 - age * 260, y = ey + (hash(Math.floor(ts / 0.22)) - 0.5) * 10, stop = up ? 90 : px + 10;
      if (x < stop){ if (up && x > stop - 30){ flashAt(c, stop, y, 7); } continue; }
      tracer(c, x + 16, y, x, y, '#ff6a5a');
    }
  }
}
const STILL: Record<string, number> = {dash: 0.95, phase: 1.55, rewind: 1.95, decoy: 1.8, blackout: 1.6, barrier: 1.5};
function drawShopPreviews(){
  const now = performance.now() / 1000;
  document.querySelectorAll<HTMLCanvasElement>('canvas.sp').forEach(cv => {
    const d = window.devicePixelRatio || 1, cw = cv.clientWidth || 220, k = cw / 220 * d, W2 = Math.round(cw * d), H2 = Math.round(cw * 130 / 220 * d);
    if (cv.width !== W2 || cv.height !== H2){ cv.width = W2; cv.height = H2; }
    const c = cv.getContext('2d')!; c.setTransform(k, 0, 0, k, 0, 0);   // draw at the card's real size so it stays sharp
    const look = skinLook(cv.dataset.skin ?? ''), id = cv.dataset.id ?? '';
    if (cv.dataset.kind === 'gun') gunPreview(c, now, id, look);
    else { if (cv.dataset.static && cv.dataset.drawn === String(cw)) return; skillPreview(c, cv.dataset.static ? STILL[id] : now - (Number(cv.dataset.t0) || 0), id, look, cv.dataset.gun ?? 'pistol'); if (cv.dataset.static) cv.dataset.drawn = String(cw); }
  });
}

/** Wires up this module's DOM listeners. Called once from main.ts. */
export function initPreviews(){
  (function shopLoop(){ if (!$('hub').classList.contains('hidden') && hubTab === 'shop') drawShopPreviews(); requestAnimationFrame(shopLoop); })();
}
