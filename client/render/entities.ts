/**
 * Drawing people (players, bots, echoes, decoys) and map drops.
 */
import { COLORS, R } from '../../shared/config/constants';
import { resolveColor } from './cosmetics';
import { ctx } from './canvas';
import { rr } from './world';
import { GUN_LEN } from '../../shared/config/arsenal';
import { lookOf } from '../game/helpers';
import type { Actor, Look, WorldDrop } from '../../shared/types';

// top-down person facing +x before rotation
export function drawPerson(c: CanvasRenderingContext2D, x: number, y: number, ang: number, look: Look, gunId: string, walk: number, hit: number){
  const suit = resolveColor(look.suit), acc = resolveColor(look.accent), len = GUN_LEN[gunId] || 10;
  const step = Math.sin((walk || 0) * 0.22) * 5;
  c.save(); c.translate(x, y); c.rotate(ang); c.scale(1.2, 1.2);
  c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(1, 0, 12, 15, 0, 0, Math.PI*2); c.fill();
  c.fillStyle = '#1c1f2a'; rr(c, -5 + step, 2.5, 11, 5.5, 2.7); rr(c, -5 - step, -8, 11, 5.5, 2.7);        // legs
  c.strokeStyle = suit; c.lineCap = 'round'; c.lineWidth = 4.5;                                        // arms
  c.beginPath(); c.moveTo(0, 9); c.lineTo(12, 1.8); c.moveTo(0, -9); c.lineTo(10, -1.8); c.stroke();
  c.fillStyle = '#2b2f38'; c.fillRect(9, -2, len, 4);                                                 // gun
  if (gunId === 'silenced'){ c.fillStyle = '#3a3f4b'; c.fillRect(9 + len - 6, -2.6, 6, 5.2); }
  if (gunId === 'sniper'){ c.fillStyle = '#3a3f4b'; c.fillRect(13, -3.2, 6, 2); }
  c.fillStyle = look.skin; c.beginPath(); c.arc(12, 1.8, 2.5, 0, Math.PI*2); c.arc(10, -1.8, 2.5, 0, Math.PI*2); c.fill();   // hands
  c.fillStyle = suit; c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineWidth = 1.5;                            // torso
  c.beginPath(); c.ellipse(-1, 0, 7, 12, 0, 0, Math.PI*2); c.fill(); c.stroke();
  c.fillStyle = acc; c.beginPath(); c.arc(-1, 9, 3, 0, Math.PI*2); c.arc(-1, -9, 3, 0, Math.PI*2); c.fill();   // shoulder pads
  // head + headgear
  const hx = -1;
  c.fillStyle = look.skin; c.beginPath(); c.arc(hx, 0, 6, 0, Math.PI*2); c.fill();
  switch (look.hat){
    case 'cap':    c.fillStyle = acc; c.beginPath(); c.arc(hx, 0, 6.3, 0, Math.PI*2); c.fill(); c.fillRect(hx + 3, -4.5, 5, 9); break;
    case 'helmet': c.fillStyle = suit; c.beginPath(); c.arc(hx, 0, 7, 0, Math.PI*2); c.fill(); c.strokeStyle = acc; c.lineWidth = 1.6; c.beginPath(); c.moveTo(hx - 6, 0); c.lineTo(hx + 6, 0); c.stroke(); break;
    case 'hood':   c.fillStyle = suit; c.beginPath(); c.arc(hx - 0.5, 0, 7.6, 0, Math.PI*2); c.fill(); c.fillStyle = look.skin; c.beginPath(); c.ellipse(hx + 3, 0, 2.6, 3.8, 0, 0, Math.PI*2); c.fill(); break;
    case 'mask':   c.fillStyle = suit; c.beginPath(); c.arc(hx, 0, 6.3, 0, Math.PI*2); c.fill(); c.fillStyle = acc; c.fillRect(hx + 2, -5.5, 2.4, 11); break;
    case 'visor':  c.fillStyle = '#202330'; c.beginPath(); c.arc(hx, 0, 6.6, 0, Math.PI*2); c.fill(); c.strokeStyle = acc; c.lineWidth = 3; c.beginPath(); c.arc(hx, 0, 5.2, -0.9, 0.9); c.stroke(); break;
    case 'beanie': c.fillStyle = acc; c.beginPath(); c.arc(hx, 0, 6.3, Math.PI*0.45, Math.PI*1.55); c.fill(); break;
    default:       c.fillStyle = look.hair; c.beginPath(); c.arc(hx, 0, 6.3, Math.PI*0.5, Math.PI*1.5); c.fill();
  }
  if (hit > 0){ c.globalAlpha *= hit / 8; c.fillStyle = '#fff'; c.beginPath(); c.ellipse(-1, 0, 9, 14, 0, 0, Math.PI*2); c.fill(); }
  c.restore();
}
export function drawEntity(e: Actor, alpha: number){
  if (e.fx && e.fx.cloak > 0 && e.flash === 0) alpha *= 0.3;
  if (e.phaseT > 0) alpha *= 0.45;
  if (e.shield > 0){ ctx.globalAlpha = 0.9; ctx.strokeStyle = '#e8ecf2'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(e.x, e.y, R + 4, 0, Math.PI*2); ctx.stroke(); }
  if (e.fx && e.fx.speed > 0){ ctx.globalAlpha = 0.5; ctx.strokeStyle = '#5dffa0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(e.x, e.y, R + 7, 0, Math.PI*2); ctx.stroke(); }
  if (e.frozen){ ctx.globalAlpha = 1; ctx.fillStyle = '#7fd8ff'; ctx.font = 'bold 12px Barlow, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('||', e.x, e.y - R - 12); }
  ctx.globalAlpha = alpha;
  drawPerson(ctx, e.x, e.y, e.ang, lookOf(e), e.stats.gunId, e.walk ?? 0, e.hitT ?? 0);
  if ((e.prot ?? 0) > 0){ ctx.globalAlpha = 0.5 + 0.3 * Math.sin(performance.now() / 80); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(e.x, e.y, R + 9, 0, Math.PI*2); ctx.stroke(); ctx.globalAlpha = alpha; }
  if (e.phaseT > 0){ ctx.setLineDash([2, 3]); ctx.strokeStyle = '#b98cff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(e.x, e.y, R+5, 0, Math.PI*2); ctx.stroke(); ctx.setLineDash([]); }
  if (e.isEcho && e.maxHp && e.hp < e.maxHp){ ctx.globalAlpha = 0.9; ctx.fillStyle = '#1b2030'; ctx.fillRect(e.x - 14, e.y - R - 12, 28, 4); ctx.fillStyle = '#9fdcff'; ctx.fillRect(e.x - 14, e.y - R - 12, 28 * Math.max(0, e.hp) / e.maxHp, 4); ctx.globalAlpha = alpha; }
  if (e.isEcho || e.label){
    if (e.isEcho){ ctx.setLineDash([4, 4]); ctx.strokeStyle = COLORS[e.team]; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(e.x, e.y, R+6, 0, Math.PI*2); ctx.stroke(); ctx.setLineDash([]); }
    ctx.fillStyle = COLORS[e.team]; ctx.font = 'bold 11px Barlow, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(e.isEcho ? '#' + e.num + (e.auto ? ' AI' : '') : e.label ?? '', e.x + R + 8, e.y + R + 6);
  }
  if (e.flash > 0){
    const ml = (12 + (GUN_LEN[e.stats.gunId] || 10)) * 1.2, fx = e.x + Math.cos(e.ang)*ml, fy = e.y + Math.sin(e.ang)*ml, k = e.flash / e.stats.flashT;
    ctx.globalAlpha = alpha * k; ctx.globalCompositeOperation = 'lighter';
    const fg = ctx.createRadialGradient(fx, fy, 0, fx, fy, 16); fg.addColorStop(0, 'rgba(255,250,220,1)'); fg.addColorStop(0.35, 'rgba(255,200,90,0.8)'); fg.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(fx, fy, 16, 0, Math.PI*2); ctx.fill();
    ctx.save(); ctx.translate(fx, fy); ctx.rotate(e.ang); ctx.fillStyle = 'rgba(255,240,200,0.9)';
    ctx.beginPath(); ctx.moveTo(0, -3); ctx.lineTo(14 * k + 4, 0); ctx.lineTo(0, 3); ctx.fill(); ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.globalAlpha = 1;
}
export function drawDrops(drops: WorldDrop[]){
  const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 180);
  for (const o of drops){
    const g = ctx.createRadialGradient(o.x, o.y, 2, o.x, o.y, 30);
    g.addColorStop(0, o.d.color); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.35 * pulse; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(o.x, o.y, 30, 0, Math.PI*2); ctx.fill();
    ctx.globalAlpha = 1; ctx.fillStyle = '#0b0d12'; ctx.strokeStyle = o.d.color; ctx.lineWidth = 2;
    ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(Math.PI/4); ctx.fillRect(-10, -10, 20, 20); ctx.strokeRect(-10, -10, 20, 20); ctx.restore();
    ctx.fillStyle = o.d.color; ctx.font = 'bold 10px Barlow, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(o.d.tag, o.x, o.y + 1);
  }
  ctx.globalAlpha = 1;
}
