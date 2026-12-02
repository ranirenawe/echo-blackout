/**
 * Pure geometry against the current walls: ray casts, line of sight, collision.
 */
import { R } from '../config/constants';
import type { World } from './world';

/** Distance along a unit direction (dx, dy) from (ox, oy) to the first wall edge, capped at max. */
export function castRay(world: World, ox: number, oy: number, dx: number, dy: number, max: number){
  let best = max;
  for (const s of world.segs){
    const ex = s[2]-s[0], ey = s[3]-s[1], den = dx*ey - dy*ex;
    if (Math.abs(den) < 1e-9) continue;
    const px = s[0]-ox, py = s[1]-oy, t = (px*ey - py*ex) / den, u = (px*dy - py*dx) / den;
    if (t > 0 && t < best && u >= 0 && u <= 1) best = t;
  }
  return best;
}
/** Line of sight: true if no wall blocks the straight line between the two points. */
export function los(world: World, ax: number, ay: number, bx: number, by: number){
  const d = Math.hypot(bx-ax, by-ay); if (d < 1) return true;
  return castRay(world, ax, ay, (bx-ax)/d, (by-ay)/d, d) >= d - 1;
}
export function inWall(world: World, x: number, y: number){
  if (x < 0 || y < 0 || x > world.w || y > world.h) return true;
  for (const [rx,ry,rw,rh] of world.allWalls) if (x>=rx && x<=rx+rw && y>=ry && y<=ry+rh) return true;
  return false;
}
/** Pushes a circle of radius R out of every wall and keeps it inside the map. */
export function collide(world: World, e: { x: number; y: number; phaseT?: number }){
  e.x = Math.max(R, Math.min(world.w-R, e.x)); e.y = Math.max(R, Math.min(world.h-R, e.y));
  if ((e.phaseT ?? 0) > 0) return;               // PHASE: walls don't stop you
  for (let pass = 0; pass < 4; pass++){   // repeat so being pushed out of one wall can't leave you inside another
    let moved = false;
    for (const [rx,ry,rw,rh] of world.allWalls){
      const cx = Math.max(rx, Math.min(rx+rw, e.x)), cy = Math.max(ry, Math.min(ry+rh, e.y));
      const dx = e.x-cx, dy = e.y-cy, d = Math.hypot(dx, dy);
      if (d >= R) continue;
      moved = true;
      if (d > 1e-6){ e.x = cx + dx/d*R; e.y = cy + dy/d*R; }
      else {                              // centre is inside: leave by the nearest side that is actually free
        const exits = ([[e.x-rx, rx-R, e.y], [rx+rw-e.x, rx+rw+R, e.y], [e.y-ry, e.x, ry-R], [ry+rh-e.y, e.x, ry+rh+R]] as const)
          .map(([dist, x, y], k) => ({dist, x: k < 2 ? x : e.x, y: k < 2 ? e.y : y})).sort((a, b) => a.dist - b.dist);
        const ok = exits.find(o => o.x >= R && o.y >= R && o.x <= world.w-R && o.y <= world.h-R && !inWall(world, o.x, o.y)) || exits[0];
        e.x = ok.x; e.y = ok.y;
      }
      e.x = Math.max(R, Math.min(world.w-R, e.x)); e.y = Math.max(R, Math.min(world.h-R, e.y));
    }
    if (!moved) break;
  }
}
/** Signed smallest difference between two angles, in (-PI, PI]. */
export const angDiff = (a: number, b: number) => { let d = (a-b) % (2*Math.PI); if (d > Math.PI) d -= 2*Math.PI; if (d < -Math.PI) d += 2*Math.PI; return d; };
