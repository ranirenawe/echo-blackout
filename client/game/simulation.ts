/**
 * The simulation step: moving entities, firing, bullets and hits.
 */
import { sfx } from '../audio/sound';
import { SKILLS } from '../../shared/config/arsenal';
import { ARENA, COLORS, R, TEAM_P } from '../../shared/config/constants';
import { toast } from './drops';
import { burst, cone, onKill, ring, smoke } from './effects';
import { G } from './match';
import { useSkill } from './skills';
import { ECHO_DMG } from './upgrades';
import { GUN_LEN } from '../render/world';
import { collide, inWall } from '../../shared/world/geometry';
import { who } from './helpers';
import type { Entity, Input } from '../../shared/types';

export function stepEntity(e: Entity, inp: Input){
  if (!e.alive) return;
  const st = e.stats;
  let sp = st.speed * (e.fx.speed > 0 ? 1.4 : 1) * (inp.sneak ? 0.55 : 1), mx = inp.mx, my = inp.my;
  e.sneak = !!inp.sneak; e.moving = Math.hypot(mx, my) > 0.1 || e.dashT > 0;
  if (e.dashT > 0){ e.dashT--; mx = e.dx; my = e.dy; sp *= 3.2; }
  e.x += mx * sp; e.y += my * sp; e.walk = (e.walk || 0) + Math.hypot(mx, my) * sp;
  if (!e.sneak && e.moving){ e.stepAcc = (e.stepAcc || 0) + Math.hypot(mx, my) * sp; if (e.stepAcc > 34){ e.stepAcc = 0; sfx('step', e.x, e.y, {vol: e.isEcho ? 0.25 : e === G.player ? 0.35 : 0.8, maxD: 520}); } }
  if (e.hitT > 0) e.hitT--;
  if (e.phaseT > 0) e.phaseT--;
  collide(G.world, e);
  e.hist.push([e.x, e.y]); if (e.hist.length > 180) e.hist.shift();
  e.ang = inp.aim; e.light = inp.light !== false;
  if (e.cd > 0) e.cd--;
  if (e.flash > 0) e.flash--;
  for (const k in e.fx) if (e.fx[k] > 0) e.fx[k]--;
  const sk = SKILLS[e.skill];
  if (sk.regen && e.charges < sk.charges + st.charges && ++e.regen >= sk.regen){ e.regen = 0; e.charges++; }
  if (inp.skill && e.charges > 0) useSkill(e, inp);
  if (st.regen && !e.isEcho && e.hp < st.hp && G.tick - (e.lastHit || 0) > 180 && G.tick % 30 === 0) e.hp = Math.min(st.hp, e.hp + 3);
  if (inp.shoot && e.cd === 0){
    e.cd = st.cd; e.flash = st.flashT; e.fx.cloak = 0;
    let angs;
    if (st.pellets > 1){ angs = []; const n = st.pellets + (e.fx.multi > 0 ? 2 : 0); for (let i = 0; i < n; i++) angs.push(e.ang + (G.rng()-0.5)*st.spread); }
    else angs = (e.fx.multi > 0 ? [e.ang - 0.09, e.ang + 0.09] : [e.ang]).map(a => a + (G.rng()-0.5)*st.spread);
    const ml = (12 + (GUN_LEN[st.gunId] || 10)) * 1.2, mx0 = e.x + Math.cos(e.ang)*ml, my0 = e.y + Math.sin(e.ang)*ml;
    cone(mx0, my0, e.ang, 4, '#ffd27a', 4, 10, 1.6, 0.6); smoke(mx0, my0, 2);
    sfx('shot', e.x, e.y, {gun: st.gunId, vol: e.isEcho ? 0.55 : 1, maxD: 1100});
    if (e === G.player) G.shake = Math.max(G.shake, st.pellets > 1 || st.dmg > 60 ? 4 : 1.5);
    for (const a of angs){
      const ca = Math.cos(a), sa = Math.sin(a);
      G.bullets.push({x: e.x + ca*(R+4), y: e.y + sa*(R+4), vx: ca*st.bspeed, vy: sa*st.bspeed, team: e.team, owner: e, life: st.life, dmg: st.dmg * (e.isEcho ? ECHO_DMG : 1)});
    }
  }
}
// an echo whose replay has ended stands where it stopped and shoots any enemy that walks into its beam
export function stepDecoys(){
  for (const d of G.decoys){
    if (!d.alive) continue;
    d.x += d.dx * d.stats.speed; d.y += d.dy * d.stats.speed; d.walk = (d.walk || 0) + d.stats.speed; collide(G.world, d);
    if (--d.t <= 0) d.alive = false;
  }
  G.decoys = G.decoys.filter(d => d.alive);
}
export function stepBullets(){
  const all = [G.player, ...G.bots, ...G.echoes, ...G.decoys];
  G.bullets = G.bullets.filter(b => {
    for (let k = 0; k < 3; k++){
      b.x += b.vx/3; b.y += b.vy/3;
      if (inWall(G.world, b.x, b.y)){ const bx = b.x - b.vx/3, by = b.y - b.vy/3; cone(bx, by, Math.atan2(-b.vy, -b.vx), 6, '#ffb347', 3.5, 14, 1.4, 1.6); smoke(bx, by, 1); if (G.rng() < 0.6) sfx('wall', bx, by, {vol: 0.6, maxD: 600}); return false; }
      for (const e of all){
        if (!e.alive || e.team === b.team) continue;
        if (Math.hypot(e.x-b.x, e.y-b.y) > R) continue;
        if (G.mode !== 'arena' && G.kill){ burst(b.x, b.y, 4, '#ffffff', 2, 10, 1.1); return false; }   // round already decided: no more damage
        if (e.isEcho){                                   // echoes stop the bullet and take damage; at 0 HP they're gone until next loop
          e.hp -= b.dmg; e.hitT = 8; burst(b.x, b.y, 6, '#9fdcff', 3, 14, 1.4); sfx('absorb', b.x, b.y, {vol: 0.6});
          if (e.hp <= 0){ e.alive = false; burst(e.x, e.y, 26, '#9fdcff', 4, 28, 2); ring(e.x, e.y, '#9fdcff'); sfx('pop', e.x, e.y); toast(`${who(e)} destroyed`, '#9fdcff'); }
          return false;
        }
        if (e.isDecoy){ e.alive = false; burst(e.x, e.y, 18, '#c9d3e6', 3, 22, 1.8); ring(e.x, e.y, '#c9d3e6'); sfx('pop', e.x, e.y); return false; }  // decoys pop
        if (e.prot > 0){ burst(b.x, b.y, 5, '#ffffff', 2.5, 12, 1.2); return false; }
        if (e.shield > 0){ e.shield--; ring(e.x, e.y, '#e8ecf2'); sfx('shield', e.x, e.y); burst(b.x, b.y, 8, '#ffffff', 3, 14, 1.4); return false; }
        e.hp -= b.dmg; e.lastHit = G.tick; e.hitT = 8;
        cone(b.x, b.y, Math.atan2(b.vy, b.vx), 8, e.team === TEAM_P ? COLORS[0] : '#ff6a5a', 3.5, 18, 1.8, 1.2);
        if (e === G.player){ G.shake = 9; G.hurt = 1; sfx('hurt'); } else sfx('hit', e.x, e.y);
        if (e.hp <= 0){ burst(e.x, e.y, 36, e.team === TEAM_P ? COLORS[0] : '#ff5a4f', 5, 34, 2.2); burst(e.x, e.y, 14, '#fff3c4', 3, 20, 1.6); ring(e.x, e.y, '#ffffff'); smoke(e.x, e.y, 6); G.shake = Math.max(G.shake, 12); }
        if (e.hp <= 0 && e.alive){
          e.alive = false; onKill(e, b.owner, b);
          if (G.mode === 'arena'){ G.score[b.team]++; e.respawnT = ARENA.respawn; toast(`${who(b.owner)}  ✕  ${who(e)}`, COLORS[b.team]); }
          else {
            if (G.size > 1) toast(`${who(b.owner)}  ✕  ${who(e)}`, b.team === TEAM_P ? COLORS[0] : COLORS[1]);
            const teamLeft = [G.player, ...G.bots].some(o => o.team === e.team && o.alive);
            if (!teamLeft){ G.score[b.team]++; if (!G.kill) G.kill = {victim: e, killer: b.owner}; }
          }
        }
        return false;
      }
    }
    return --b.life > 0;
  });
}
