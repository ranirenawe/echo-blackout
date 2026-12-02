/**
 * The loaded map's walls (plus temporary barriers) and their edges for ray casting.
 */
import type { Rect, Seg, Spawn } from '../types';
import { MAPS } from '../config/maps';

export let W = 1280, H = 800;
export let SPAWNS: Spawn[] = [{x: 80, y: 400, a: 0}, {x: 1200, y: 400, a: Math.PI}];
export let DROP_SPOTS = MAPS.blackout.drops, WALLS = MAPS.blackout.walls;

const rectSegs = (x: number, y: number, w: number, h: number): Seg[] => [[x,y,x+w,y],[x+w,y,x+w,y+h],[x+w,y+h,x,y+h],[x,y+h,x,y]];
export let SEGS_STATIC: Seg[] = [], SEGS: Seg[] = [], ALLWALLS: Rect[] = [];
/** Loads a map's walls, spawns and drop spots, and precomputes the wall edges used for ray casts. */
export function setMap(id: string){
  const m = MAPS[id]; W = m.w; H = m.h; WALLS = m.walls; SPAWNS = m.spawns; DROP_SPOTS = m.drops;
  SEGS_STATIC = []; WALLS.forEach(r => SEGS_STATIC.push(...rectSegs(...r))); SEGS_STATIC.push(...rectSegs(0, 0, W, H));
  SEGS = SEGS_STATIC; ALLWALLS = WALLS;
}
/** Adds temporary barrier walls (from the BARRIER skill) to the collision and light geometry. */
export function rebuildWalls(barriers: { x: number; y: number; w: number; h: number }[] = []){
  const b: Rect[] = barriers.map(o => [o.x, o.y, o.w, o.h]);
  ALLWALLS = WALLS.concat(b);
  SEGS = SEGS_STATIC.concat(...b.map(r => rectSegs(...r)));
}
