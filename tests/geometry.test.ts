import { beforeEach, describe, expect, it } from 'vitest';
import { R } from '../shared/config/constants';
import { angDiff, castRay, collide, inWall, los } from '../shared/world/geometry';
import { ALLWALLS, H, W, WALLS, rebuildWalls, setMap } from '../shared/world/walls';

// The blackout map has a solid 80x80 block in the middle at (600, 360).
beforeEach(() => setMap('blackout'));

describe('castRay', () => {
  it('stops at the first wall in the way', () => {
    // from the left of the centre block, looking right, the block's left face is 100 px away
    expect(castRay(500, 400, 1, 0, 1000)).toBeCloseTo(100);
  });
  it('returns max when nothing is hit within range', () => {
    expect(castRay(500, 400, 1, 0, 50)).toBe(50);
  });
  it('is stopped by the map border', () => {
    expect(castRay(100, 400, -1, 0, 1000)).toBeCloseTo(100);
  });
});

describe('los (line of sight)', () => {
  it('is blocked by a wall between the points', () => {
    expect(los(560, 400, 720, 400)).toBe(false);
  });
  it('is clear in open space', () => {
    expect(los(450, 330, 450, 470)).toBe(true);
  });
  it('treats a point as seeing itself', () => {
    expect(los(10, 10, 10.5, 10)).toBe(true);
  });
});

describe('inWall', () => {
  it('detects points inside walls and outside the map', () => {
    expect(inWall(640, 400)).toBe(true);
    expect(inWall(100, 400)).toBe(false);
    expect(inWall(-1, 400)).toBe(true);
    expect(inWall(W + 1, 400)).toBe(true);
  });
});

describe('collide', () => {
  it('pushes a body touching a wall out to exactly R from it', () => {
    const e = { x: 600 - R + 4, y: 400 };      // overlapping the block's left face by 4 px
    collide(e);
    expect(e.x).toBeCloseTo(600 - R);
    expect(e.y).toBe(400);
  });
  it('moves a body whose centre is inside a wall to a free spot', () => {
    const e = { x: 640, y: 400 };              // dead centre of the block
    collide(e);
    expect(inWall(e.x, e.y)).toBe(false);
    for (const [rx, ry, rw, rh] of WALLS) {
      const cx = Math.max(rx, Math.min(rx + rw, e.x)), cy = Math.max(ry, Math.min(ry + rh, e.y));
      expect(Math.hypot(e.x - cx, e.y - cy)).toBeGreaterThanOrEqual(R - 1e-6);
    }
  });
  it('keeps bodies inside the map', () => {
    const e = { x: -50, y: H + 50 };
    collide(e);
    expect(e.x).toBe(R);
    expect(e.y).toBe(H - R);
  });
  it('lets PHASE walk through walls', () => {
    const e = { x: 640, y: 400, phaseT: 10 };
    collide(e);
    expect(e).toMatchObject({ x: 640, y: 400 });
  });
});

describe('barriers', () => {
  it('become solid walls for collision and rays, then disappear', () => {
    expect(los(100, 100, 200, 100)).toBe(true);
    rebuildWalls([{ x: 140, y: 80, w: 20, h: 40 }]);
    expect(ALLWALLS).toHaveLength(WALLS.length + 1);
    expect(los(100, 100, 200, 100)).toBe(false);
    rebuildWalls([]);
    expect(los(100, 100, 200, 100)).toBe(true);
  });
});

describe('angDiff', () => {
  it('gives the shortest signed difference', () => {
    expect(angDiff(0.1, -0.1)).toBeCloseTo(0.2);
    expect(angDiff(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(-0.2);
    expect(angDiff(-Math.PI + 0.1, Math.PI - 0.1)).toBeCloseTo(0.2);
  });
});
