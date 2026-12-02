/**
 * Active skills (Q / right click): dash, phase, rewind, decoy, blackout bomb, barrier.
 */
import { emit, nextId } from '../../shared/events';
import { G } from './match';
import { collide } from '../../shared/world/geometry';
import { setBarriers } from '../../shared/world/world';
import type { Entity, Input } from '../../shared/types';

export function useSkill(e: Entity, inp: Input){
  const c = Math.cos(e.ang), s = Math.sin(e.ang);
  switch (e.skill){
    case 'dash': {
      let dx = inp.mx, dy = inp.my; if (!dx && !dy){ dx = c; dy = s; }
      e.dx = dx; e.dy = dy; e.dashT = 10; e.regen = 0; emit(G, {type: 'skill', by: e.id, skill: 'dash', x: e.x, y: e.y}); break;
    }
    case 'phase': e.phaseT = 42; emit(G, {type: 'skill', by: e.id, skill: 'phase', x: e.x, y: e.y}); break;
    case 'rewind': {
      if (e.hist.length < 10) return;
      const [ox, oy] = e.hist[0];
      emit(G, {type: 'skill', by: e.id, skill: 'rewind', x: e.x, y: e.y, tx: ox, ty: oy}); e.x = ox; e.y = oy; e.hist = []; collide(G.world, e); break;
    }
    case 'decoy':
      emit(G, {type: 'skill', by: e.id, skill: 'decoy', x: e.x, y: e.y});
      G.decoys.push({id: nextId(G), team: e.team, slot: e.slot, look: e.look, name: e.name, isDecoy: true, x: e.x, y: e.y, ang: e.ang, dx: c, dy: s, t: 180, alive: true, light: true,
                     flash: 0, fx: {flare: 0, multi: 0, speed: 0, cloak: 0}, shield: 0, stats: e.stats, hp: 1, phaseT: 0});
      break;
    case 'blackout': {
      let tx = inp.tx ?? e.x, ty = inp.ty ?? e.y; const d = Math.hypot(tx-e.x, ty-e.y);
      if (d > 350){ tx = e.x + (tx-e.x)/d*350; ty = e.y + (ty-e.y)/d*350; }
      G.zones.push({x: tx, y: ty, r: 140, t: 240}); emit(G, {type: 'skill', by: e.id, skill: 'blackout', x: e.x, y: e.y, tx, ty}); break;
    }
    case 'barrier': {
      const cx = e.x + c*45, cy = e.y + s*45, vert = Math.abs(c) > Math.abs(s);
      const w = vert ? 16 : 100, h = vert ? 100 : 16;
      G.barriers.push({x: cx - w/2, y: cy - h/2, w, h, t: 360, team: e.team}); setBarriers(G.world, G.barriers);
      for (const o of [G.player, ...G.bots, ...G.echoes, ...G.decoys]) if (o.alive) collide(G.world, o); emit(G, {type: 'skill', by: e.id, skill: 'barrier', x: e.x, y: e.y, tx: cx, ty: cy}); break;
    }
  }
  e.charges--;
}
