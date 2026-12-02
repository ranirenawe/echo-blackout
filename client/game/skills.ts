/**
 * Active skills (Q / right click): dash, phase, rewind, decoy, blackout bomb, barrier.
 */
import { sfx } from '../audio/sound';
import { burst, ring, smoke } from './effects';
import { G } from './match';
import { collide } from '../../shared/world/geometry';
import { setBarriers } from '../../shared/world/world';
import type { Entity, Input } from '../../shared/types';

export function useSkill(e: Entity, inp: Input){
  const c = Math.cos(e.ang), s = Math.sin(e.ang);
  switch (e.skill){
    case 'dash': {
      let dx = inp.mx, dy = inp.my; if (!dx && !dy){ dx = c; dy = s; }
      e.dx = dx; e.dy = dy; e.dashT = 10; e.regen = 0; smoke(e.x, e.y, 5); sfx('dash', e.x, e.y); break;
    }
    case 'phase': e.phaseT = 42; sfx('phase', e.x, e.y); break;
    case 'rewind': {
      if (e.hist.length < 10) return;
      const [ox, oy] = e.hist[0];
      G.trails.push({x1: e.x, y1: e.y, x2: ox, y2: oy, t: 30, team: e.team});
      sfx('rewind', e.x, e.y); e.x = ox; e.y = oy; e.hist = []; collide(G.world, e); break;
    }
    case 'decoy':
      sfx('decoy', e.x, e.y);
      G.decoys.push({team: e.team, slot: e.slot, look: e.look, name: e.name, isDecoy: true, x: e.x, y: e.y, ang: e.ang, dx: c, dy: s, t: 180, alive: true, light: true,
                     flash: 0, fx: {flare: 0, multi: 0, speed: 0, cloak: 0}, shield: 0, stats: e.stats, hp: 1, phaseT: 0});
      break;
    case 'blackout': {
      let tx = inp.tx ?? e.x, ty = inp.ty ?? e.y; const d = Math.hypot(tx-e.x, ty-e.y);
      if (d > 350){ tx = e.x + (tx-e.x)/d*350; ty = e.y + (ty-e.y)/d*350; }
      G.zones.push({x: tx, y: ty, r: 140, t: 240}); sfx('blackout', tx, ty, {maxD: 1200}); ring(tx, ty, '#b98cff'); burst(tx, ty, 20, '#5b3d8f', 4, 30, 2.5); break;
    }
    case 'barrier': {
      const cx = e.x + c*45, cy = e.y + s*45, vert = Math.abs(c) > Math.abs(s);
      const w = vert ? 16 : 100, h = vert ? 100 : 16;
      G.barriers.push({x: cx - w/2, y: cy - h/2, w, h, t: 360, team: e.team}); setBarriers(G.world, G.barriers);
      for (const o of [G.player, ...G.bots, ...G.echoes, ...G.decoys]) if (o.alive) collide(G.world, o); burst(cx, cy, 14, '#8fb3ff', 2.5, 18, 1.6); sfx('barrier', cx, cy); break;
    }
  }
  e.charges--;
}
