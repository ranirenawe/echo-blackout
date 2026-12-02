/**
 * A loaded map: its walls (plus temporary BARRIER walls) and the wall edges used for
 * ray casting. Each match owns its own World, so matches never affect each other.
 */
import { MAPS } from '../config/maps';
import type { Rect, Seg, Spawn } from '../types';

export interface World {
  id: string; w: number; h: number;
  walls: Rect[]; spawns: Spawn[]; spawnPool?: [number, number][]; dropSpots: [number, number][];
  /** Edges of the permanent walls and the map border. */
  segsStatic: Seg[];
  /** segsStatic plus the edges of current barriers: what rays hit. */
  segs: Seg[];
  /** walls plus current barriers: what bodies collide with. */
  allWalls: Rect[];
}

const rectSegs = (x: number, y: number, w: number, h: number): Seg[] => [[x,y,x+w,y],[x+w,y,x+w,y+h],[x+w,y+h,x,y+h],[x,y+h,x,y]];

export function createWorld(mapId: string): World {
  const m = MAPS[mapId];
  const segsStatic: Seg[] = [];
  m.walls.forEach(r => segsStatic.push(...rectSegs(...r)));
  segsStatic.push(...rectSegs(0, 0, m.w, m.h));
  return { id: mapId, w: m.w, h: m.h, walls: m.walls, spawns: m.spawns, spawnPool: m.spawnPool, dropSpots: m.drops,
           segsStatic, segs: segsStatic, allWalls: m.walls };
}

/** Replaces the temporary barrier walls (from the BARRIER skill) in this world. */
export function setBarriers(world: World, barriers: { x: number; y: number; w: number; h: number }[]){
  const b: Rect[] = barriers.map(o => [o.x, o.y, o.w, o.h]);
  world.allWalls = world.walls.concat(b);
  world.segs = world.segsStatic.concat(...b.map(r => rectSegs(...r)));
}
