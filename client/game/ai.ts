/**
 * Bot AI: decides each tick from what its team can see (flashlights, night
 * vision, flares) and hear (footsteps), then chases, strafes, searches or wanders,
 * steering around walls.
 */
import { R } from '../../shared/config/constants';
import { G } from './match';
import { angDiff, castRay, los } from '../../shared/world/geometry';
import { inZone } from './helpers';
import { H, W, WALLS } from '../../shared/world/walls';
import type { Actor, Entity, Input } from '../../shared/types';

/** Can any light, night-vision or flare on this team see the point (tx, ty)? Cached per tick per target. */
export function teamSees(team: number, tx: number, ty: number, tgt?: Actor): boolean {
  if (tgt){ const key = team + ':' + (tgt.__id || (tgt.__id = ++ENT_ID)); if (G.seeTick === G.tick && G.seeCache?.has(key)) return G.seeCache.get(key)!;
    if (G.seeTick !== G.tick){ G.seeTick = G.tick; G.seeCache = new Map(); }
    const r = teamSeesRaw(team, tx, ty, tgt); G.seeCache!.set(key, r); return r; }
  return teamSeesRaw(team, tx, ty, tgt);
}
let ENT_ID = 0;
function teamSeesRaw(team: number, tx: number, ty: number, tgt?: Actor){
  if (tgt && tgt.fx.cloak > 0 && tgt.flash === 0) return false;
  const hidden = inZone(tx, ty);
  const mates = [G.player, ...G.bots].filter(o => o.team === team);
  if (mates.some(o => o.alive && o.fx.flare > 0) && !hidden) return true;
  const srcs = [...mates, ...G.echoes.filter(e => e.team === team), ...G.decoys.filter(d => d.team === team)];
  for (const s of srcs){
    if (!s.alive) continue;
    const d = Math.hypot(tx-s.x, ty-s.y);
    if (d < Math.max(45, s.stats.nv) && los(s.x, s.y, tx, ty)) return true;
    if (hidden || !s.light || d > s.stats.range) continue;
    if (Math.abs(angDiff(Math.atan2(ty-s.y, tx-s.x), s.ang)) > s.stats.half) continue;
    if (los(s.x, s.y, tx, ty)) return true;
  }
  return false;
}
function randomWaypoint(){
  for (let i = 0; i < 50; i++){
    const x = 40 + Math.random()*(W-80), y = 40 + Math.random()*(H-80);
    if (!WALLS.some(([rx,ry,rw,rh]) => x>rx-R-4 && x<rx+rw+R+4 && y>ry-R-4 && y<ry+rh+R+4)) return {x, y};
  }
  return {x: W/2, y: 200};
}
/** Does bot b notice c right now (seen by its team, a muzzle flash, or c's own flashlight)? */
function botSpots(b: Entity, c: Actor){
  if (!c.alive) return false;
  if (G.mode === 'arena') return !inZone(c.x, c.y) && !(c.fx.cloak > 0 && c.flash === 0) && Math.hypot(c.x - b.x, c.y - b.y) < 900 && los(b.x, b.y, c.x, c.y);
  if (teamSees(b.team, c.x, c.y, c)) return true;
  const d = Math.hypot(c.x-b.x, c.y-b.y);
  if (inZone(c.x, c.y)) return false;
  if (c.flash > 0 && d < c.stats.flashR * 5) return true;
  return c.light && !c.stats.ghost && !(c.fx.cloak > 0) && d < 650 && los(b.x, b.y, c.x, c.y);
}
/** The bot AI: decides one tick of input from what its team can see and hear. */
export function botInput(b: Entity): Input {
  const ai = b.ai!;
  const out: Input = { mx: 0, my: 0, aim: b.ang, shoot: false, light: true, skill: false };
  const cands = [G.player, ...G.bots, ...G.decoys].filter(c => c.team !== b.team && botSpots(b, c))
                .sort((u, v) => Math.hypot(u.x-b.x, u.y-b.y) - Math.hypot(v.x-b.x, v.y-b.y));
  const tgt = cands[0];
  if (tgt){ ai.lastSeen = {x: tgt.x, y: tgt.y}; ai.lastSeenT = G.tick; }
  else if (G.mode !== 'arena'){                     // hearing: loud footsteps nearby give away a rough position
    for (const c of [G.player, ...G.bots]){
      if (c.team === b.team || !c.alive || c.sneak || !c.moving) continue;
      if (Math.hypot(c.x - b.x, c.y - b.y) < 300){ ai.lastSeen = {x: c.x + (Math.random() - 0.5) * 60, y: c.y + (Math.random() - 0.5) * 60}; ai.lastSeenT = G.tick; ai.heard = true; break; }
    }
  }
  let target = null, aimAt = null;
  const canShoot = !!tgt && los(b.x, b.y, tgt.x, tgt.y);
  if (canShoot){
    aimAt = tgt; const d = Math.hypot(tgt.x-b.x, tgt.y-b.y), dir = Math.atan2(tgt.y-b.y, tgt.x-b.x);
    if (G.tick % 70 === 0) ai.strafe *= -1;
    const want = b.stats.pellets > 1 ? 120 : b.stats.dmg > 60 ? 420 : 260;
    const fwd = d > want + 50 ? 1 : d < want - 80 ? -1 : 0;
    out.mx = Math.cos(dir)*fwd + Math.cos(dir + Math.PI/2)*ai.strafe*0.8;
    out.my = Math.sin(dir)*fwd + Math.sin(dir + Math.PI/2)*ai.strafe*0.8;
  } else if (ai.lastSeen && G.tick - ai.lastSeenT < 300){
    target = ai.lastSeen;
  } else {
    let best = null, bd = b.isEcho ? 0 : 700;          // echoes leave drops to real players
    for (const d of G.drops){ const dd = Math.hypot(d.x-b.x, d.y-b.y); if (dd < bd){ bd = dd; best = d; } }
    if (best) target = best;
    else { if (!ai.wp || Math.hypot(ai.wp.x-b.x, ai.wp.y-b.y) < 30) ai.wp = randomWaypoint(); target = ai.wp; }
  }
  if (target){
    const dx = target.x-b.x, dy = target.y-b.y, d = Math.hypot(dx, dy);
    if (d > 8){ out.mx = dx/d; out.my = dy/d; } else if (target === ai.lastSeen) ai.lastSeen = null;
  }
  let l = Math.hypot(out.mx, out.my); if (l > 1){ out.mx /= l; out.my /= l; l = 1; }
  if (l > 0.1){                          // look a little ahead; if a wall is there, turn until the way is clear
    const base = Math.atan2(out.my, out.mx), probe = R + 18;
    const blocked = (a: number) => castRay(b.x, b.y, Math.cos(a), Math.sin(a), probe) < probe - 1;
    if (blocked(base)){
      ai.side = ai.side || (Math.random() < 0.5 ? 1 : -1);
      for (const step of [0.5, 1.0, 1.5, 2.0, 2.6]){
        const a1 = base + step * ai.side, a2 = base - step * ai.side;
        if (!blocked(a1)){ out.mx = Math.cos(a1) * l; out.my = Math.sin(a1) * l; break; }
        if (!blocked(a2)){ out.mx = Math.cos(a2) * l; out.my = Math.sin(a2) * l; ai.side = -ai.side; break; }
      }
    } else if (Math.random() < 0.01) ai.side = 0;
  }
  const want = aimAt ? Math.atan2(aimAt.y-b.y, aimAt.x-b.x) + (Math.random()-0.5)*0.12
             : (l > 0.1 ? Math.atan2(out.my, out.mx) : b.ang + 0.02);
  const diff = angDiff(want, b.ang);
  out.aim = b.ang + Math.max(-0.09, Math.min(0.09, diff));
  out.shoot = canShoot && Math.abs(diff) < 0.18;
  out.light = !(!canShoot && ai.lastSeen && G.tick - ai.lastSeenT < 300 && Math.hypot(ai.lastSeen.x-b.x, ai.lastSeen.y-b.y) < 450);
  out.sneak = G.mode !== 'arena' && !canShoot && !!ai.lastSeen && G.tick - ai.lastSeenT < 300 && Math.hypot(ai.lastSeen.x-b.x, ai.lastSeen.y-b.y) < 300;
  // skills
  const hpF = b.hp / b.stats.hp, r = Math.random();
  switch (b.skill){
    case 'dash':     out.skill = canShoot && r < 0.012; break;
    case 'phase':    out.skill = !canShoot && target === ai.lastSeen && !!target && !los(b.x, b.y, target.x, target.y) && r < 0.02; break;
    case 'rewind':   out.skill = hpF < 0.4 && r < 0.05; break;
    case 'decoy':    out.skill = !canShoot && r < 0.004; break;
    case 'blackout': out.skill = canShoot && hpF < 0.7 && r < 0.01; out.tx = b.x; out.ty = b.y; break;
    case 'barrier':  out.skill = canShoot && hpF < 0.6 && r < 0.02; break;
  }
  if (G.tick % 30 === 0){
    if (Math.hypot(b.x-ai.lx, b.y-ai.ly) < 15 && !canShoot){ ai.wp = randomWaypoint(); ai.lastSeen = null; }
    ai.lx = b.x; ai.ly = b.y;
  }
  return out;
}
