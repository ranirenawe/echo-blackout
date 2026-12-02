/**
 * Frame rendering: floor, entities, then darkness with flashlight cones cut out
 * (ray cast against walls), then glow and the HUD. Also draws kill-cam replays.
 */
import { COLORS, TEAM_P } from '../../shared/config/constants';
import { drawTrail, skinColor } from './cosmetics';
import { PROFILE } from '../core/profile';
import { G } from '../game/controller';
import { fx } from '../game/fx';
import { lightsDebug } from '../input/keyboard';
import { cam, setShake, updateCamera, worldT } from './camera';
import { ctx, cv, lc, lctx } from './canvas';
import { drawDrops, drawEntity, drawPerson } from './entities';
import { drawHUD } from './hud';
import { background, MOTES, cutCircle, cutLight, drawWallBlock, lightPath, onScreen } from './world';
import { H, W } from './view';
import type { Snapshot } from '../../shared/types';

function drawScene(v: Snapshot, lit: boolean, live: boolean){
  const {ents, bullets, drops, barriers, zones} = v;
  worldT(ctx);
  ctx.drawImage(background(), 0, 0, W, H);
  for (const o of barriers){ ctx.globalAlpha = Math.min(1, o.t / 30); ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(o.x + 4, o.y + 6, o.w, o.h); drawWallBlock(ctx, o.x, o.y, o.w, o.h, true); ctx.globalAlpha = 1; }
  // dust motes: only visible where light reaches
  const t = performance.now() / 1000;
  ctx.fillStyle = 'rgba(255,240,210,0.55)';
  for (const m of MOTES){ m.x = (m.x + m.vx + W) % W; m.y = (m.y + m.vy + H) % H; ctx.globalAlpha = 0.35 + 0.35 * Math.sin(t * 1.5 + m.p); ctx.fillRect(m.x, m.y, m.s, m.s); }
  ctx.globalAlpha = 1;
  if (live){
    for (const d of fx.decals){
      const g = ctx.createRadialGradient(d.x, d.y, 0, d.x, d.y, d.r);
      g.addColorStop(0, 'rgba(0,0,0,0.65)'); g.addColorStop(0.6, 'rgba(0,0,0,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI*2); ctx.fill();
      ctx.globalAlpha = 0.18; ctx.strokeStyle = d.color; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(d.x, d.y, d.r * 0.55, 0, Math.PI*2); ctx.stroke(); ctx.globalAlpha = 1;
    }
    for (const c of fx.corpses){
      ctx.save(); ctx.globalAlpha = Math.min(1, c.t / 60) * 0.95;
      ctx.translate(c.x, c.y); ctx.rotate(c.ang); ctx.scale(1 - 0.25 * c.fall, 1 + 0.12 * c.fall);
      if ('filter' in ctx) ctx.filter = 'brightness(0.5) saturate(0.6)';
      drawPerson(ctx, 0, 0, 0, c.look, c.gunId, 0, 0);
      ctx.restore();
    }
    drawTrail(ctx, fx.tparts);          // trails are under the darkness: only seen where light falls
  }
  for (const e of ents){
    if (e.team === TEAM_P) continue;
    if (live && e.fx.cloak > 0 && e.flash === 0) continue;
    drawEntity(e, e.isEcho ? 0.55 : 1);    // enemy decoys look exactly like the bot
  }
  if (lit) for (const z of zones){                                // in the light, the blackout bomb is a smoke cloud
    const g = ctx.createRadialGradient(z.x, z.y, 0, z.x, z.y, z.r);
    g.addColorStop(0, 'rgba(26,28,36,0.97)'); g.addColorStop(0.7, 'rgba(26,28,36,0.92)'); g.addColorStop(1, 'rgba(26,28,36,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, Math.PI*2); ctx.fill();
    for (let i = 0; i < 6; i++){ const a = t * 0.3 + i, rr2 = z.r * 0.55; ctx.fillStyle = 'rgba(60,64,80,0.35)'; ctx.beginPath(); ctx.arc(z.x + Math.cos(a) * rr2, z.y + Math.sin(a * 1.3) * rr2, z.r * 0.35, 0, Math.PI*2); ctx.fill(); }
  }
  if (!lit){
    lctx.setTransform(1,0,0,1,0,0); lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, lc.width, lc.height); lctx.fillStyle = '#000'; lctx.fillRect(0, 0, lc.width, lc.height);
    worldT(lctx); lctx.globalCompositeOperation = 'destination-out';
    for (const e of ents) if (e.team === TEAM_P){ if (e.light) cutLight(lctx, e); cutCircle(lctx, e.x, e.y, e.light ? 42 : Math.max(26, e.stats.nv), e.light ? 0.9 : (e.stats.nv ? 0.75 : 0.5)); }
    for (const e of ents) if (e.team !== TEAM_P && e.light && !e.stats.ghost && !(e.fx.cloak > 0)) cutLight(lctx, e, 0.13);
    for (const e of ents) if (e.flash > 0) cutCircle(lctx, e.x, e.y, e.stats.flashR, e.flash / e.stats.flashT);
    lctx.globalCompositeOperation = 'source-over';               // blackout zones swallow all light
    for (const z of zones){
      const g = lctx.createRadialGradient(z.x, z.y, z.r * 0.6, z.x, z.y, z.r);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = g; lctx.beginPath(); lctx.arc(z.x, z.y, z.r, 0, Math.PI*2); lctx.fill();
    }
    ctx.setTransform(1,0,0,1,0,0); ctx.drawImage(lc, 0, 0); worldT(ctx);
    // warm glow inside your own beams
    ctx.globalCompositeOperation = 'lighter';
    for (const e of ents) if (e.team === TEAM_P && e.light && onScreen(e.x, e.y, e.stats.range)){
      const g = ctx.createRadialGradient(e.x, e.y, 8, e.x, e.y, e.stats.range);
      g.addColorStop(0, `rgba(255,215,150,${e.isEcho || e.isDecoy ? 0.06 : 0.12})`); g.addColorStop(1, 'rgba(255,215,150,0)');
      ctx.fillStyle = g; lightPath(ctx, e); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const z of zones){ const g = ctx.createRadialGradient(z.x, z.y, z.r * 0.6, z.x, z.y, z.r); g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, Math.PI*2); ctx.fill(); }
  }
  // faint memory of the walls in the dark
  ctx.strokeStyle = 'rgba(140,155,185,0.13)'; ctx.lineWidth = 1.2;
  G.world.walls.forEach(([x,y,w,h]) => ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1));
  for (const o of barriers){ ctx.strokeStyle = COLORS[o.team]; ctx.globalAlpha = 0.6 * Math.min(1, o.t / 30); ctx.strokeRect(o.x, o.y, o.w, o.h); ctx.globalAlpha = 1; }
  for (const z of zones){
    ctx.setLineDash([6, 6]); ctx.strokeStyle = 'rgba(185,140,255,0.45)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(z.x, z.y, z.r, t/0.6, t/0.6 + Math.PI*2); ctx.stroke(); ctx.setLineDash([]);
  }
  drawDrops(drops);
  if (live) for (const tr of fx.trails){
    ctx.globalAlpha = tr.t / 30; ctx.strokeStyle = COLORS[tr.team]; ctx.lineWidth = 3; ctx.setLineDash([3, 6]);
    ctx.beginPath(); ctx.moveTo(tr.x1, tr.y1); ctx.lineTo(tr.x2, tr.y2); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  for (const e of ents) if (e.team === TEAM_P){
    if (e.isDecoy){ e.label = 'D'; drawEntity(e, 0.5); } else drawEntity(e, e.isEcho ? 0.5 : 1);
  }
  // glowing bullets
  ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  for (const b of bullets){
    const g = ctx.createLinearGradient(b.x - b.vx*2.2, b.y - b.vy*2.2, b.x, b.y);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, COLORS[b.team]);
    ctx.strokeStyle = g; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(b.x - b.vx*2.2, b.y - b.vy*2.2); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(b.x, b.y, 1.8, 0, Math.PI*2); ctx.fill();
  }
  // particles + shockwave rings (live only)
  if (live){
    for (const p of fx.parts){
      const a = p.life / p.max;
      if (p.color === 'smoke'){ ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = a * 0.22; ctx.fillStyle = '#8a93a6'; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI*2); ctx.fill(); continue; }
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = a; ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.5 + a * 0.5), 0, Math.PI*2); ctx.fill();
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const r of fx.rings){ ctx.globalAlpha = r.life / 24 * 0.7; ctx.strokeStyle = r.color; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI*2); ctx.stroke(); }
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
export function render(){
  COLORS[0] = skinColor(PROFILE.skin);
  ctx.setTransform(1,0,0,1,0,0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height);
  if (!G) return;
  const sk = G.state === 'play' && PROFILE.shake ? (fx.shake || 0) : 0; setShake((Math.random() - 0.5) * sk, (Math.random() - 0.5) * sk);
  if (G.state === 'replay' && G.kill) updateCamera(G.kill.victim.x, G.kill.victim.y, false);
  else if (G.state === 'rewind') updateCamera(cam.x, cam.y, true);
  else if (G.player.alive) updateCamera(G.player.x, G.player.y, true);
  else { const ally = G.bots.find(b => b.team === TEAM_P && b.alive); if (ally) updateCamera(ally.x, ally.y, false); else updateCamera(cam.x, cam.y, true); }
  if (G.state === 'replay'){
    const s = G.snaps[Math.floor(G.replayPos)];
    if (s) drawScene(s, true, false);
  } else {
    const ents = [G.player, ...G.bots, ...G.echoes, ...G.decoys].filter(e => e.alive);
    ents.forEach(e => e.frozen = e.isEcho && G.frozen[e.team] > 0);
    const flare = G.player.alive && G.player.fx.flare > 0;
    drawScene({ents, bullets: G.bullets, drops: G.drops, barriers: G.barriers, zones: G.zones}, lightsDebug || flare || G.mode === 'arena', true);
  }
  drawHUD();
}
