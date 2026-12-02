/**
 * The simulation step: moving entities, firing, bullets and hits.
 */
import { SKILLS } from '../../shared/config/arsenal';
import { ARENA, R } from '../../shared/config/constants';
import { emit, type HitKind } from '../../shared/events';
import { G } from './match';
import { useSkill } from './skills';
import { ECHO_DMG } from './upgrades';
import { collide, inWall } from '../../shared/world/geometry';
import type { Entity, Input } from '../../shared/types';

export function stepEntity(e: Entity, inp: Input){
  if (!e.alive) return;
  const st = e.stats;
  let sp = st.speed * (e.fx.speed > 0 ? 1.4 : 1) * (inp.sneak ? 0.55 : 1), mx = inp.mx, my = inp.my;
  e.sneak = !!inp.sneak; e.moving = Math.hypot(mx, my) > 0.1 || e.dashT > 0;
  if (e.dashT > 0){ e.dashT--; mx = e.dx; my = e.dy; sp *= 3.2; }
  e.x += mx * sp; e.y += my * sp; e.walk = (e.walk || 0) + Math.hypot(mx, my) * sp;
  if (!e.sneak && e.moving){ e.stepAcc = (e.stepAcc || 0) + Math.hypot(mx, my) * sp; if (e.stepAcc > 34){ e.stepAcc = 0; emit(G, {type: 'step', by: e.id, x: e.x, y: e.y, echo: e.isEcho}); } }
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
    emit(G, {type: 'shot', by: e.id, x: e.x, y: e.y, ang: e.ang, gun: st.gunId, echo: e.isEcho});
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
      if (inWall(G.world, b.x, b.y)){ emit(G, {type: 'wallHit', x: b.x - b.vx/3, y: b.y - b.vy/3, ang: Math.atan2(-b.vy, -b.vx)}); return false; }
      for (const e of all){
        if (!e.alive || e.team === b.team) continue;
        if (Math.hypot(e.x-b.x, e.y-b.y) > R) continue;
        const hit = (kind: HitKind) => emit(G, {type: 'hit', target: e.id, by: b.owner.id, x: b.x, y: b.y, ex: e.x, ey: e.y, ang: Math.atan2(b.vy, b.vx), kind});
        if (G.mode !== 'arena' && G.kill){ hit('late'); return false; }   // round already decided: no more damage
        if (e.isEcho){                                   // echoes stop the bullet and take damage; at 0 HP they're gone until next loop
          e.hp -= b.dmg; e.hitT = 8; hit('echo');
          if (e.hp <= 0){ e.alive = false; emit(G, {type: 'echoDown', target: e.id, x: e.x, y: e.y}); }
          return false;
        }
        if (e.isDecoy){ e.alive = false; emit(G, {type: 'decoyPop', target: e.id, x: e.x, y: e.y}); return false; }  // decoys pop
        if ((e.prot ?? 0) > 0){ hit('protected'); return false; }
        if (e.shield > 0){ e.shield--; hit('shield'); return false; }
        e.hp -= b.dmg; e.lastHit = G.tick; e.hitT = 8; hit('flesh');
        if (e.hp <= 0 && e.alive){
          e.alive = false; emit(G, {type: 'kill', victim: e.id, killer: b.owner.id, x: e.x, y: e.y, vx: b.vx, vy: b.vy});
          if (G.mode === 'arena'){ G.score[b.team]++; e.respawnT = ARENA.respawn; }
          else {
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
