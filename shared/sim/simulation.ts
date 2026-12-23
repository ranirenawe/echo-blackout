/**
 * The simulation step: moving entities, firing, bullets and hits.
 */
import { SKILLS } from '../config/arsenal';
import { ARENA, R } from '../config/constants';
import { emit, type HitKind } from '../events';
import { useSkill } from './skills';
import { echoShare } from './upgrades';
import { collide, inWall } from '../world/geometry';
import type { Entity, Game, Input } from '../types';

/**
 * Movement only: speed (boost, sneak, dash), position, walking animation, walls (and PHASE),
 * history, facing and flashlight. Shared by the server's simulation and the
 * browser's prediction of your own character, so both move you identically.
 * Returns where a footstep sounded this tick (before wall collision), or null.
 */
export function moveEntity(g: Pick<Game, 'world'>, e: Entity, inp: Input): [number, number] | null {
  const st = e.stats;
  let sp = st.speed * (e.fx.speed > 0 ? 1.4 : 1) * (inp.sneak ? 0.55 : 1), mx = inp.mx, my = inp.my, step: [number, number] | null = null;
  e.sneak = !!inp.sneak; e.moving = Math.hypot(mx, my) > 0.1 || e.dashT > 0;
  if (e.dashT > 0){ e.dashT--; mx = e.dx; my = e.dy; sp *= 3.2; }
  e.x += mx * sp; e.y += my * sp; e.walk = (e.walk || 0) + Math.hypot(mx, my) * sp;
  if (!e.sneak && e.moving){ e.stepAcc = (e.stepAcc || 0) + Math.hypot(mx, my) * sp; if (e.stepAcc > 34){ e.stepAcc = 0; step = [e.x, e.y]; } }
  if (e.hitT > 0) e.hitT--;
  if (e.phaseT > 0) e.phaseT--;      // PHASE (walk through walls) ends before this tick's wall check
  collide(g.world, e);
  e.hist.push([e.x, e.y]); if (e.hist.length > 180) e.hist.shift();
  e.ang = inp.aim; e.light = inp.light !== false;
  return step;
}

export function stepEntity(g: Game, e: Entity, inp: Input){
  if (!e.alive) return;
  const st = e.stats;
  const step = moveEntity(g, e, inp);
  if (step) emit(g, {type: 'step', by: e.id, x: step[0], y: step[1], echo: e.isEcho});
  if (e.cd > 0) e.cd--;
  if (e.flash > 0) e.flash--;
  for (const k in e.fx) if (e.fx[k] > 0) e.fx[k]--;
  const sk = SKILLS[e.skill];
  if (sk.regen && e.charges < sk.charges + st.charges && ++e.regen >= sk.regen){ e.regen = 0; e.charges++; }
  if (inp.skill && e.charges > 0) useSkill(g, e, inp);
  if (st.regen && !e.isEcho && e.hp < st.hp && g.tick - (e.lastHit || 0) > 180 && g.tick % 30 === 0) e.hp = Math.min(st.hp, e.hp + 3);
  if (inp.shoot && e.cd === 0){
    e.cd = st.cd; e.flash = st.flashT; e.fx.cloak = 0;
    let angs;
    if (st.pellets > 1){ angs = []; const n = st.pellets + (e.fx.multi > 0 ? 2 : 0); for (let i = 0; i < n; i++) angs.push(e.ang + (g.rng()-0.5)*st.spread); }
    else angs = (e.fx.multi > 0 ? [e.ang - 0.09, e.ang + 0.09] : [e.ang]).map(a => a + (g.rng()-0.5)*st.spread);
    emit(g, {type: 'shot', by: e.id, x: e.x, y: e.y, ang: e.ang, gun: st.gunId, echo: e.isEcho});
    for (const a of angs){
      const ca = Math.cos(a), sa = Math.sin(a);
      g.bullets.push({x: e.x + ca*(R+4), y: e.y + sa*(R+4), vx: ca*st.bspeed, vy: sa*st.bspeed, team: e.team, owner: e, life: st.life, dmg: st.dmg * (e.isEcho ? echoShare(g, e.slot) : 1)});
    }
  }
}
// an echo whose replay has ended stands where it stopped and shoots any enemy that walks into its beam
export function stepDecoys(g: Game){
  for (const d of g.decoys){
    if (!d.alive) continue;
    d.x += d.dx * d.stats.speed; d.y += d.dy * d.stats.speed; d.walk = (d.walk || 0) + d.stats.speed; collide(g.world, d);
    if (--d.t <= 0) d.alive = false;
  }
  g.decoys = g.decoys.filter(d => d.alive);
}
export function stepBullets(g: Game){
  const all = [g.player, ...g.bots, ...g.echoes, ...g.decoys];
  g.bullets = g.bullets.filter(b => {
    for (let k = 0; k < 3; k++){
      b.x += b.vx/3; b.y += b.vy/3;
      if (inWall(g.world, b.x, b.y)){ emit(g, {type: 'wallHit', x: b.x - b.vx/3, y: b.y - b.vy/3, ang: Math.atan2(-b.vy, -b.vx)}); return false; }
      for (const e of all){
        if (!e.alive || e.team === b.team) continue;
        if (Math.hypot(e.x-b.x, e.y-b.y) > R) continue;
        const hit = (kind: HitKind) => emit(g, {type: 'hit', target: e.id, by: b.owner.id, x: b.x, y: b.y, ex: e.x, ey: e.y, ang: Math.atan2(b.vy, b.vx), kind});
        if (g.mode !== 'arena' && g.kill){ hit('late'); return false; }   // round already decided: no more damage
        if (e.isEcho){                                   // echoes stop the bullet and take damage; at 0 HP they're gone until next loop
          e.hp -= b.dmg; e.hitT = 8; hit('echo');
          if (e.hp <= 0){ e.alive = false; emit(g, {type: 'echoDown', target: e.id, x: e.x, y: e.y}); }
          return false;
        }
        if (e.isDecoy){ e.alive = false; emit(g, {type: 'decoyPop', target: e.id, x: e.x, y: e.y}); return false; }  // decoys pop
        if ((e.prot ?? 0) > 0){ hit('protected'); return false; }
        if (e.shield > 0){ e.shield--; hit('shield'); return false; }
        e.hp -= b.dmg; e.lastHit = g.tick; e.hitT = 8; hit('flesh');
        if (e.hp <= 0 && e.alive){
          e.alive = false; emit(g, {type: 'kill', victim: e.id, killer: b.owner.id, x: e.x, y: e.y, vx: b.vx, vy: b.vy});
          if (g.mode === 'arena'){ g.score[b.team]++; e.respawnT = ARENA.respawn; }
          else {
            const teamLeft = [g.player, ...g.bots].some(o => o.team === e.team && o.alive);
            if (!teamLeft){ g.score[b.team]++; if (!g.kill) g.kill = {victim: e, killer: b.owner}; }
          }
        }
        return false;
      }
    }
    return --b.life > 0;
  });
}
