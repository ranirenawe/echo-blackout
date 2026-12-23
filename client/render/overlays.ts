/**
 * Full-screen moments drawn over the match: the rewind between loops, the kill replay's
 * frame, and the pulse when you are nearly dead.
 */
import { calm } from './fxdraw';

const TAU = Math.PI * 2, REWIND_TICKS = 100;

/** Time running backwards: a clock whose hands unwind while the picture tears. `left` counts down to 0. */
export function drawRewind(c: CanvasRenderingContext2D, w: number, h: number, left: number, title: string, picks: [string, string, string, string] | null){
  const k = 1 - Math.max(0, Math.min(1, left / REWIND_TICKS)), cx = w / 2, cy = h / 2 - 34, ease = 1 - (1 - k) ** 3;
  const out = Math.min(1, left / 14);                                  // everything lets go in the last moments
  c.save(); c.globalAlpha = out;
  c.fillStyle = 'rgba(4,8,18,.66)'; c.fillRect(0, 0, w, h);
  if (!calm){
    for (let i = 0; i < 34; i++){                                       // tape tearing sideways, faster at the start
      const seed = Math.sin(i * 91.7) * 43758.5, f = seed - Math.floor(seed), y = ((f * h * 3 - k * h * (0.6 + f)) % h + h) % h;
      const len = w * (0.08 + f * 0.3) * (1 - ease * 0.7), x = ((f * 7.3 % 1) * w - k * w * (1 + f) * 1.4) % w;
      c.fillStyle = i % 5 ? 'rgba(90,216,255,.10)' : 'rgba(255,201,102,.14)'; c.fillRect(x < 0 ? x + w : x, y, len, 1 + f * 2.5);
    }
  }
  c.translate(cx, cy); c.lineCap = 'round';
  const R = 118;
  c.strokeStyle = 'rgba(90,216,255,.16)'; c.lineWidth = 10; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.stroke();
  c.strokeStyle = '#5ad8ff'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, R, -Math.PI / 2, -Math.PI / 2 - TAU * ease, true); c.stroke();   // the loop being wound back
  for (let i = 0; i < 60; i++){
    const a = i / 60 * TAU - ease * TAU * 0.5, big = i % 5 === 0; c.strokeStyle = big ? 'rgba(232,230,225,.75)' : 'rgba(140,148,168,.4)'; c.lineWidth = big ? 2 : 1;
    c.beginPath(); c.moveTo(Math.cos(a) * (R - 12), Math.sin(a) * (R - 12)); c.lineTo(Math.cos(a) * (R - (big ? 24 : 18)), Math.sin(a) * (R - (big ? 24 : 18))); c.stroke();
  }
  const hand = (turns: number, len: number, width: number, color: string) => {
    const a = -Math.PI / 2 - TAU * turns * ease;
    if (!calm) for (let i = 6; i > 0; i--){ c.globalAlpha = out * 0.07 * (1 - k); c.strokeStyle = color; c.lineWidth = width; const b = a + i * 0.09 * turns / 3; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(b) * len, Math.sin(b) * len); c.stroke(); }
    c.globalAlpha = out * 0.5; c.strokeStyle = color; c.lineWidth = width; c.beginPath(); c.moveTo(Math.cos(a) * 44, Math.sin(a) * 44); c.lineTo(Math.cos(a) * len, Math.sin(a) * len); c.stroke(); c.globalAlpha = out;
  };
  hand(4, R - 28, 2, '#ffc966'); hand(1, R - 46, 4, '#e8e6e1');
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const split = calm ? 0 : (1 - ease) * 9;
  c.font = '900 58px "Big Shoulders Display", sans-serif';
  if (split > 0.3){ c.globalCompositeOperation = 'lighter'; c.fillStyle = 'rgba(255,90,79,.6)'; c.fillText(title, -split, 0); c.fillStyle = 'rgba(90,216,255,.6)'; c.fillText(title, split, 0); c.globalCompositeOperation = 'source-over'; }
  c.shadowColor = '#04080f'; c.shadowBlur = 16; c.fillStyle = '#e8e6e1'; c.fillText(title, 0, 0); c.shadowBlur = 0;
  if (picks){
    c.font = '600 17px Barlow, sans-serif';
    c.fillStyle = picks[1]; c.fillText(picks[0], 0, R + 36); c.fillStyle = picks[3]; c.fillText(picks[2], 0, R + 62);
  }
  c.restore();
}

/** Film frame for the kill replay. */
export function drawReplayFrame(c: CanvasRenderingContext2D, w: number, h: number){
  const bar = Math.round(h * 0.09);
  c.fillStyle = 'rgba(120,10,16,.10)'; c.fillRect(0, 0, w, h);
  c.fillStyle = 'rgba(0,0,0,.09)'; for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1);
  c.fillStyle = '#000'; c.fillRect(0, h - bar, w, bar);
  c.strokeStyle = 'rgba(232,230,225,.55)'; c.lineWidth = 2; const m = 26, l = 26, b = h - bar - m;
  for (const [x, y, dx, dy] of [[m, 78, 1, 1], [w - m, 78, -1, 1], [m, b, 1, -1], [w - m, b, -1, -1]]){ c.beginPath(); c.moveTo(x + dx * l, y); c.lineTo(x, y); c.lineTo(x, y + dy * l); c.stroke(); }
}

/** Red heartbeat at the edges when HP is low. `hp` is 0-1. */
export function drawLowHp(c: CanvasRenderingContext2D, w: number, h: number, hp: number, now: number){
  if (hp <= 0 || hp >= 0.35) return;
  const t = now / 1000 * (1.1 + (0.35 - hp) * 2) % 1, beat = calm ? 0.4 : Math.max(Math.exp(-t * 9), 0.7 * Math.exp(-Math.abs(t - 0.28) * 14));
  const g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.38, w / 2, h / 2, Math.max(w, h) * 0.68);
  g.addColorStop(0, 'rgba(255,30,30,0)'); g.addColorStop(1, `rgba(255,30,30,${(0.12 + 0.24 * beat).toFixed(3)})`); c.fillStyle = g; c.fillRect(0, 0, w, h);
}
