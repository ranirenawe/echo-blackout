/**
 * In-match HUD: score, timer, HP, skill charges, controls, kill feed, crosshair.
 */
import { SKILLS } from '../../shared/config/arsenal';
import { ARENA, COLORS, LOOPS, LOOP_TICKS, TEAM_P, TPS } from '../../shared/config/constants';
import { skinColor } from './cosmetics';
import { DROPS } from '../../shared/config/items';
import { QUEUES } from '../../shared/config/queues';
import { PROFILE } from '../core/profile';
import { G } from '../game/controller';
import { isOnline, onlineSocket } from '../game/online';
import { fx } from '../game/fx';
import { keys, lightOn, lightsDebug, mouse } from '../input/keyboard';
import { ctx, dpr } from './canvas';
import { drawLowHp, drawReplayFrame, drawRewind } from './overlays';
import { who } from '../../shared/sim/names';
import { ownedLabels } from '../../shared/sim/upgrades';

function panel(x: number, y: number, w: number, h: number){ ctx.fillStyle = 'rgba(8,10,15,0.62)'; ctx.strokeStyle = 'rgba(120,135,160,0.18)'; ctx.lineWidth = 1; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, 8); else ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke(); }
let hpLag = 1;
export function drawHUD(){
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const vg = ctx.createRadialGradient(innerWidth/2, innerHeight/2, Math.min(innerWidth, innerHeight) * 0.35, innerWidth/2, innerHeight/2, Math.max(innerWidth, innerHeight) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, innerWidth, innerHeight);
  if (fx.hurt > 0.03){
    const hg = ctx.createRadialGradient(innerWidth/2, innerHeight/2, Math.min(innerWidth, innerHeight) * 0.3, innerWidth/2, innerHeight/2, Math.max(innerWidth, innerHeight) * 0.7);
    hg.addColorStop(0, 'rgba(255,40,40,0)'); hg.addColorStop(1, `rgba(255,40,40,${0.45 * fx.hurt})`); ctx.fillStyle = hg; ctx.fillRect(0, 0, innerWidth, innerHeight);
  }
  if (G.state === 'play' && G.player.alive) drawLowHp(ctx, innerWidth, innerHeight, G.player.hp / G.player.stats.hp, performance.now());
  const cx = innerWidth / 2, p = G.player, Hh = innerHeight, Ww = innerWidth, playing = G.state === 'play';
  const keycap = (label: string, x: number, y: number, on = true) => {            // small key badge, returns its width
    ctx.font = '700 12px Barlow, sans-serif'; const w = Math.max(22, ctx.measureText(label).width + 12);
    ctx.fillStyle = on ? 'rgba(232,230,225,0.12)' : 'rgba(232,230,225,0.05)'; ctx.strokeStyle = 'rgba(140,148,168,0.45)'; ctx.lineWidth = 1;
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, 20, 5); else ctx.rect(x, y, w, 20); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e8e6e1'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, x + w / 2, y + 10.5); ctx.textBaseline = 'top';
    return w;
  };

  // ---------- top: round clock and score ----------
  panel(cx - 150, 6, 300, 56);
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  if (G.mode === 'arena'){
    const left = Math.max(0, Math.ceil((ARENA.ticks - G.tick) / TPS));
    ctx.font = '800 24px "Big Shoulders Display", sans-serif'; ctx.fillStyle = '#e8ecf2';
    ctx.fillText(`Arena  ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, cx, 14);
    ctx.font = '14px Barlow, sans-serif'; ctx.fillStyle = '#ffcc4d'; ctx.fillText(`First to ${ARENA.kills} kills. You have ${G.score[0]}`, cx, 40);
  } else {
    const left = Math.max(0, Math.ceil((LOOP_TICKS - G.tick) / TPS));
    ctx.font = '800 24px "Big Shoulders Display", sans-serif'; ctx.fillStyle = G.sudden ? '#ffcc4d' : '#e8ecf2';
    ctx.fillText(G.sudden ? `Sudden death  0:${String(left).padStart(2,'0')}` : `Loop ${G.loop}/${LOOPS}  0:${String(left).padStart(2,'0')}`, cx, 14);
    ctx.font = 'bold 16px Barlow, sans-serif';
    const tl = G.size > 1 ? ['Your team', 'Enemy'] : ['You', isOnline() ? G.slots[1].name : 'Bot'];
    ctx.fillStyle = COLORS[0]; ctx.textAlign = 'right'; ctx.fillText(`${tl[0]} ${G.score[0]}`, cx - 12, 40);
    ctx.fillStyle = '#666'; ctx.textAlign = 'center'; ctx.fillText('–', cx, 40);
    ctx.fillStyle = COLORS[1]; ctx.textAlign = 'left'; ctx.fillText(`${G.score[1]} ${tl[1]}`, cx + 12, 40);
  }
  // top corners: match information only (no controls up here any more)
  ctx.textAlign = 'left'; ctx.font = '13px Barlow, sans-serif'; ctx.fillStyle = '#8c94a8';
  const sock = onlineSocket(), ping = sock && Number.isFinite(sock.rtt) ? ` · ${Math.round(sock.rtt)} ms` : '';
  const vs = G.slots.filter(s => s.team !== 0).map(s => s.name).join(', ');
  const info = isOnline() ? `Online ${G.ranked ? 'ranked ' : ''}${QUEUES[G.queue].name}${G.size > 1 ? ` ${G.size}v${G.size}` : ''} vs ${vs}${ping}` : G.mode === 'arena' ? `Arena, level ${PROFILE.level}` : G.size > 1 ? `${G.ranked ? 'Ranked ' : ''}${QUEUES[G.queue].name} ${G.size}v${G.size}. Alive: ${[G.player, ...G.bots].filter(o => o.team === 0 && o.alive).length} vs ${G.bots.filter(o => o.team === 1 && o.alive).length}` : `${G.ranked ? 'Ranked solo' : 'Blackout'} vs bot (${G.bot.stats.gun}, ${SKILLS[G.bot.skill].name})`;
  ctx.fillText(info, 16, 14);
  if (G.owned[0].length) ctx.fillText(`Your upgrades: ${ownedLabels(G.owned[0]).join(', ')}`, 16, 34);
  if (lightsDebug && playing){ ctx.fillStyle = '#ffcc4d'; ctx.fillText('Lights on (debug, press L)', 16, 54); }
  if (G.mode === 'arena'){
    if (playing){
      panel(Ww - 230, 6, 222, 34 + 22 * G.score.length);
      ctx.textAlign = 'left'; ctx.font = 'bold 13px Barlow, sans-serif'; ctx.fillStyle = '#8a93a6'; ctx.fillText('Scoreboard', Ww - 216, 16);
      G.score.map((k, i) => [k, i]).sort((a, b) => b[0] - a[0]).forEach(([k, i], r) => {
        const y = 38 + r * 22, alive = (i === 0 ? G.player : G.bots[i - 1]).alive;
        ctx.fillStyle = COLORS[i]; ctx.globalAlpha = alive ? 1 : 0.45; ctx.font = (i === 0 ? 'bold ' : '') + '14px Barlow, sans-serif';
        ctx.textAlign = 'left'; ctx.fillText(`${r + 1}. ${G.slots[i].name}${alive ? '' : ' ☠'}`, Ww - 216, y);
        ctx.textAlign = 'right'; ctx.fillText(String(k), Ww - 22, y); ctx.globalAlpha = 1;
      });
    }
  } else {
    ctx.textAlign = 'right'; ctx.fillStyle = '#8c94a8';
    ctx.fillText(`Echoes: your team ${G.echoRecs.filter(r => r.team === TEAM_P).length}, enemy ${G.echoRecs.filter(r => r.team !== TEAM_P).length}`, Ww - 16, 14);
    if (!isOnline() && G.size === 1 && G.owned[1].length) ctx.fillText(`Bot upgrades: ${ownedLabels(G.owned[1]).join(', ')}`, Ww - 16, 34);
  }

  if (playing){
    // ---------- bottom left: health ----------
    const bx = 12, bw = Math.min(320, Ww * 0.3), by = Hh - 82;
    panel(bx, by, bw, 70);
    const hp = Math.max(0, Math.ceil(p.alive ? p.hp : 0)), hpf = hp / p.stats.hp;
    ctx.textAlign = 'left'; ctx.font = '800 30px "Big Shoulders Display", sans-serif'; ctx.fillStyle = hpf < 0.35 ? '#ff6a5a' : '#e8e6e1';
    ctx.fillText(String(hp), bx + 14, by + 9);
    const nW = ctx.measureText(String(hp)).width;
    ctx.font = '12px Barlow, sans-serif'; ctx.fillStyle = '#8c94a8'; ctx.fillText(`/ ${p.stats.hp} HP`, bx + 18 + nW, by + 21);
    const barX = bx + 14, barY = by + 44, barW = bw - 28;
    ctx.fillStyle = '#1b2030'; ctx.fillRect(barX, barY, barW, 10);
    const hb = ctx.createLinearGradient(barX, 0, barX + barW, 0); hb.addColorStop(0, hpf < 0.35 ? '#ff5a4f' : '#2fbf71'); hb.addColorStop(1, hpf < 0.35 ? '#ff8a5a' : '#5dffa0');
    hpLag = hpf >= hpLag ? hpf : Math.max(hpf, hpLag - 0.008);                   // the part you just lost drains away
    ctx.fillStyle = '#e8e6e1'; ctx.fillRect(barX, barY, barW * Math.min(1, hpLag), 10);
    ctx.fillStyle = hb; ctx.fillRect(barX, barY, barW * hpf, 10); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(barX, barY, barW * hpf, 3);
    if (p.shield > 0){ ctx.strokeStyle = '#e8ecf2'; ctx.lineWidth = 2; ctx.strokeRect(barX - 2, barY - 2, barW + 4, 14); }
    ctx.font = '13px Barlow, sans-serif'; ctx.fillStyle = '#b9bfcc'; ctx.textAlign = 'right'; ctx.fillText(p.stats.gun, bx + bw - 14, by + 18);

    // active effects stack upward above the health panel
    ctx.textAlign = 'left'; ctx.font = '600 14px Barlow, sans-serif';
    const act = [];
    if (p.shield > 0) act.push(['Shield', '#e8ecf2', '']);
    for (const d of DROPS) if (p.fx[d.id] > 0) act.push([d.name[0] + d.name.slice(1).toLowerCase(), d.color, ` ${Math.ceil(p.fx[d.id] / TPS)}s`]);
    if (G.frozen[1] > 0) act.push(['Enemy echoes frozen', '#7fd8ff', ` ${Math.ceil(G.frozen[1] / TPS)}s`]);
    if (G.frozen[0] > 0) act.push(['Your echoes are frozen', '#ff5a4f', ` ${Math.ceil(G.frozen[0] / TPS)}s`]);
    act.forEach(([n, c, t], i) => { ctx.fillStyle = c; ctx.fillText(n + t, bx + 4, by - 24 - i * 20); });

    // ---------- bottom centre: skill ----------
    const sk = SKILLS[p.skill], max = sk.charges + p.stats.charges;
    const sw = Math.max(170, Math.min(300, Ww - 2 * (bw + 24)));
    panel(cx - sw / 2, Hh - 82, sw, 70);
    ctx.textAlign = 'center'; ctx.font = '800 22px "Big Shoulders Display", sans-serif'; ctx.fillStyle = p.charges > 0 ? '#e8ecf2' : '#5a6275';
    const skW = ctx.measureText(sk.name).width, kq = 22;
    ctx.fillText(sk.name, cx + kq / 2 + 4, Hh - 72);
    keycap('Q', cx - skW / 2 - kq / 2 - 6, Hh - 71, p.charges > 0);
    for (let i = 0; i < max; i++){
      ctx.fillStyle = i < p.charges ? '#ffcc4d' : '#2a3040';
      ctx.beginPath(); ctx.arc(cx - (max-1)*10 + i*20, Hh - 32, 6, 0, Math.PI*2); ctx.fill();
    }
    if (sk.regen && p.charges < max){ ctx.fillStyle = '#5a6275'; ctx.fillRect(cx - 40, Hh - 21, 80 * p.regen / sk.regen, 3); }
    if (keys.shift && G.mode !== 'arena'){ ctx.textAlign = 'center'; ctx.font = 'bold 14px Barlow, sans-serif'; ctx.fillStyle = '#b98cff'; ctx.fillText('Sneaking: silent steps', cx, Hh - 106); }

    // ---------- bottom right: controls ----------
    const rows: [string, string, boolean][] = G.mode === 'arena' ? [['Esc', 'Menu', true]] : [['F', `Flashlight ${lightOn ? 'on' : 'off'}`, lightOn], ['Shift', 'Sneak', !!keys.shift], ['Esc', 'Menu', true]];
    const rw = 190, rh = 14 + rows.length * 24, rx = Ww - rw - 12, ry = Hh - rh - 12;
    panel(rx, ry, rw, rh);
    rows.forEach(([k, label, on], i) => {
      const y = ry + 9 + i * 24, w = keycap(k, rx + 14, y, on);
      ctx.textAlign = 'left'; ctx.font = '14px Barlow, sans-serif'; ctx.fillStyle = k === 'F' ? (lightOn ? '#ffe066' : '#8c94a8') : '#c9cdd8';
      ctx.fillText(label, rx + 22 + w, y + 3);
    });

    if (G.mode === 'arena' && !p.alive){
      ctx.textAlign = 'center'; ctx.font = '800 32px "Big Shoulders Display", sans-serif'; ctx.fillStyle = '#ff5a4f';
      ctx.fillText(`Respawning in ${Math.ceil((p.respawnT || 0) / TPS)}`, cx, Hh / 2 - 60);
    }
  }
  ctx.textAlign = 'left'; ctx.font = '13px Barlow, sans-serif';
  for (const [i, pp] of fx.popups.entries()){
    const k = Math.min(1, pp.t / 30), grow = 1 + Math.max(0, (pp.t - 95) / 15) * 0.4;
    ctx.save(); ctx.translate(cx, innerHeight * 0.3 + i * 44); ctx.scale(grow, grow);
    ctx.globalAlpha = k; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '900 38px "Big Shoulders Display", sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText(pp.text, 2, 2); ctx.fillStyle = pp.color; ctx.fillText(pp.text, 0, 0);
    ctx.restore();
    if (pp.mark && pp.t > 80){
      const mx = mouse.cx ?? cx, my = mouse.cy ?? innerHeight/2, z = 10 + (110 - pp.t) * 0.3;
      ctx.strokeStyle = '#ff5a4f'; ctx.lineWidth = 3; ctx.globalAlpha = (pp.t - 80) / 30;
      ctx.beginPath(); ctx.moveTo(mx - z, my - z); ctx.lineTo(mx - z/2, my - z/2); ctx.moveTo(mx + z, my - z); ctx.lineTo(mx + z/2, my - z/2);
      ctx.moveTo(mx - z, my + z); ctx.lineTo(mx - z/2, my + z/2); ctx.moveTo(mx + z, my + z); ctx.lineTo(mx + z/2, my + z/2); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1; ctx.textBaseline = 'top';
  if (G.state === 'play' && mouse.cx !== undefined){                // the game's own crosshair
    const mx = mouse.cx, my = mouse.cy ?? 0, c = skinColor(PROFILE.skin);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(mx, my, 9, 0, Math.PI*2); ctx.stroke();
    ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(mx, my, 9, 0, Math.PI*2);
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]){ ctx.moveTo(mx + dx*5, my + dy*5); ctx.lineTo(mx + dx*14, my + dy*14); } ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillRect(mx - 1, my - 1, 2, 2);
    if (fx.hitmark > 0){                                              // you hit someone
      const q = fx.hitmark / 12, a = 9 + (1 - q) * 5, z = a + 8; ctx.globalAlpha = q; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.beginPath();
      for (const [dx, dy] of [[1,1],[-1,1],[1,-1],[-1,-1]]){ ctx.moveTo(mx + dx*a, my + dy*a); ctx.lineTo(mx + dx*z, my + dy*z); }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
  ctx.textAlign = 'center'; ctx.font = 'bold 15px Barlow, sans-serif';
  fx.toasts.forEach((t, i) => { ctx.globalAlpha = Math.min(1, t.t / 40); ctx.fillStyle = t.color; ctx.fillText(t.text, cx, 70 + i*22); });
  ctx.globalAlpha = 1;
  if (G.state === 'replay' && G.kill){
    drawReplayFrame(ctx, innerWidth, innerHeight);
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = '800 32px "Big Shoulders Display", sans-serif'; ctx.fillText('KILL REPLAY', cx, 74);
    ctx.font = '17px Barlow, sans-serif'; ctx.fillStyle = COLORS[G.kill.killer.team]; ctx.fillText(`${who(G.kill.killer)} killed ${who(G.kill.victim)}`, cx, 106);
    if (!isOnline()){ ctx.fillStyle = '#8a93a6'; ctx.font = '13px Barlow, sans-serif'; ctx.fillText('Click or press Space to skip', cx, innerHeight - innerHeight * 0.045 - 7); }
  }
  if (G.state === 'rewind') drawRewind(ctx, innerWidth, innerHeight, G.rewindT, G.sudden ? 'Sudden death' : `Loop ${G.loop}`,
    G.lastPicks ? [`You took ${G.lastPicks[0]}`, COLORS[0], `${G.size > 1 ? 'Enemy' : 'Bot'} took ${G.lastPicks[1]}`, COLORS[1]] : null);
}
