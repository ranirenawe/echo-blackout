/**
 * Turns simulation events into what the player sees and hears: particles, rings,
 * corpses, popups, kill-feed toasts, screen shake and sound. Visual only: nothing
 * here changes the match, and random numbers here don't affect the simulation.
 */
import { GUN_LEN } from '../../shared/config/arsenal';
import { COLORS, TEAM_P } from '../../shared/config/constants';
import { DROPS } from '../../shared/config/items';
import type { SimEvent } from '../../shared/events';
import { who } from '../../shared/sim/names';
import type { Actor, Corpse, Decal, Game, Particle, Popup, RewindTrail, Ring, Toast, TrailParticle } from '../../shared/types';
import { emitTrail, stepTrail } from '../render/cosmetics';
import { lookOf } from './looks';

export interface Fx {
  parts: Particle[]; rings: Ring[]; tparts: TrailParticle[]; corpses: Corpse[]; decals: Decal[];
  popups: Popup[]; toasts: Toast[]; trails: RewindTrail[];
  shake: number; hurt: number;
  /** Last position per actor id, to emit trail particles faster while moving. */
  lastPos: Map<number, { x: number; y: number }>;
}
/** Clears every effect (new loop or new match). */
export function resetFx(fx: Fx){ Object.assign(fx, createFx()); }
/** The effects shown on this screen. */
export const createFx = (): Fx => ({ parts: [], rings: [], tparts: [], corpses: [], decals: [], popups: [], toasts: [], trails: [], shake: 0, hurt: 0, lastPos: new Map() });

type SoundFn = (name: string, x?: number, y?: number, opt?: { maxD?: number; vol?: number; gun?: string }) => void;
let sound: SoundFn = () => {};
/** The sound player (the Web Audio one in the browser; a stub in tests). */
export function setSound(fn: SoundFn){ sound = fn; }

const R = Math.random;
function burst(fx: Fx, x: number, y: number, n: number, color: string, speed: number, life: number, size: number, drag = 0.9){
  for (let i = 0; i < n; i++){
    const a = R() * Math.PI * 2, v = speed * (0.3 + R() * 0.7);
    fx.parts.push({x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.6 + R() * 0.4), max: life, color, size, drag});
  }
  if (fx.parts.length > 600) fx.parts.splice(0, fx.parts.length - 600);
}
function cone(fx: Fx, x: number, y: number, ang: number, n: number, color: string, speed: number, life: number, size: number, spread = 0.5){
  for (let i = 0; i < n; i++){
    const a = ang + (R() - 0.5) * spread, v = speed * (0.4 + R() * 0.6);
    fx.parts.push({x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.6 + R() * 0.4), max: life, color, size, drag: 0.86});
  }
}
function smoke(fx: Fx, x: number, y: number, n: number){
  for (let i = 0; i < n; i++) fx.parts.push({x, y, vx: (R()-0.5)*0.6, vy: (R()-0.5)*0.6, life: 40, max: 40, color: 'smoke', size: 4 + R()*3, drag: 0.96});
}
const ring = (fx: Fx, x: number, y: number, color: string) => { fx.rings.push({x, y, r: 6, life: 24, color}); };
function toast(fx: Fx, text: string, color: string){ fx.toasts.push({text, color, t: 150}); if (fx.toasts.length > 3) fx.toasts.shift(); }

const actors = (g: Game): Actor[] => [g.player, ...g.bots, ...g.echoes, ...g.decoys];
const byId = (g: Game, id: number) => actors(g).find(a => a.id === id);

/** Applies one tick's events. `viewer` is the id of the actor this screen belongs to. */
export function applyEvents(fx: Fx, g: Game, events: SimEvent[], viewer: number){
  const me = byId(g, viewer);
  for (const e of events){
    switch (e.type){
      case 'shot': {
        const a = byId(g, e.by), gun = a?.stats.gunId ?? e.gun, ml = (12 + (GUN_LEN[gun] || 10)) * 1.2;
        const mx = e.x + Math.cos(e.ang) * ml, my = e.y + Math.sin(e.ang) * ml;
        cone(fx, mx, my, e.ang, 4, '#ffd27a', 4, 10, 1.6, 0.6); smoke(fx, mx, my, 2);
        sound('shot', e.x, e.y, {gun: e.gun, vol: e.echo ? 0.55 : 1, maxD: 1100});
        if (e.by === viewer && a) fx.shake = Math.max(fx.shake, a.stats.pellets > 1 || a.stats.dmg > 60 ? 4 : 1.5);
        break;
      }
      case 'step': sound('step', e.x, e.y, {vol: e.echo ? 0.25 : e.by === viewer ? 0.35 : 0.8, maxD: 520}); break;
      case 'wallHit':
        cone(fx, e.x, e.y, e.ang, 6, '#ffb347', 3.5, 14, 1.4, 1.6); smoke(fx, e.x, e.y, 1);
        if (R() < 0.6) sound('wall', e.x, e.y, {vol: 0.6, maxD: 600});
        break;
      case 'hit':
        if (e.kind === 'late') burst(fx, e.x, e.y, 4, '#ffffff', 2, 10, 1.1);
        else if (e.kind === 'echo'){ burst(fx, e.x, e.y, 6, '#9fdcff', 3, 14, 1.4); sound('absorb', e.x, e.y, {vol: 0.6}); }
        else if (e.kind === 'protected') burst(fx, e.x, e.y, 5, '#ffffff', 2.5, 12, 1.2);
        else if (e.kind === 'shield'){ ring(fx, e.ex, e.ey, '#e8ecf2'); sound('shield', e.ex, e.ey); burst(fx, e.x, e.y, 8, '#ffffff', 3, 14, 1.4); }
        else {
          const t = byId(g, e.target);
          cone(fx, e.x, e.y, e.ang, 8, t?.team === TEAM_P ? COLORS[0] : '#ff6a5a', 3.5, 18, 1.8, 1.2);
          if (e.target === viewer){ fx.shake = 9; fx.hurt = 1; sound('hurt'); } else sound('hit', e.ex, e.ey);
        }
        break;
      case 'echoDown': {
        const t = byId(g, e.target);
        burst(fx, e.x, e.y, 26, '#9fdcff', 4, 28, 2); ring(fx, e.x, e.y, '#9fdcff'); sound('pop', e.x, e.y);
        if (t) toast(fx, `${who(t)} destroyed`, '#9fdcff');
        break;
      }
      case 'decoyPop': burst(fx, e.x, e.y, 18, '#c9d3e6', 3, 22, 1.8); ring(fx, e.x, e.y, '#c9d3e6'); sound('pop', e.x, e.y); break;
      case 'kill': {
        const v = byId(g, e.victim), k = byId(g, e.killer);
        if (!v || !k) break;
        burst(fx, e.x, e.y, 36, v.team === TEAM_P ? COLORS[0] : '#ff5a4f', 5, 34, 2.2); burst(fx, e.x, e.y, 14, '#fff3c4', 3, 20, 1.6);
        ring(fx, e.x, e.y, '#ffffff'); smoke(fx, e.x, e.y, 6); fx.shake = Math.max(fx.shake, 12);
        const sp = Math.hypot(e.vx, e.vy) || 1;
        fx.corpses.push({x: e.x, y: e.y, ang: v.ang, look: lookOf(v), gunId: v.stats.gunId, vx: e.vx / sp * 4.5, vy: e.vy / sp * 4.5,
                         spin: (R() - 0.5) * 0.25, fall: 0, t: g.mode === 'arena' ? 360 : 99999});
        fx.decals.push({x: e.x, y: e.y, r: 22 + R() * 8, color: COLORS[v.team]});
        sound('kill', e.x, e.y, {maxD: 1400});
        if (me && k.team === me.team && k.slot === me.slot) sound('killsting');
        if (e.victim === viewer) sound('death');
        if (me && k.team === me.team) fx.popups.push({text: `ELIMINATED ${who(v)}`, color: '#ffcc4d', t: 110, big: true, mark: true});
        if (e.victim === viewer) fx.popups.push({text: `ELIMINATED BY ${who(k)}`, color: '#ff5a4f', t: 130, big: true});
        if (g.mode === 'arena') toast(fx, `${who(k)}  ✕  ${who(v)}`, COLORS[k.team]);
        else if (g.size > 1) toast(fx, `${who(k)}  ✕  ${who(v)}`, k.team === TEAM_P ? COLORS[0] : COLORS[1]);
        break;
      }
      case 'skill':
        if (e.skill === 'dash'){ smoke(fx, e.x, e.y, 5); sound('dash', e.x, e.y); }
        else if (e.skill === 'phase') sound('phase', e.x, e.y);
        else if (e.skill === 'rewind'){
          const a = byId(g, e.by);
          fx.trails.push({x1: e.x, y1: e.y, x2: e.tx ?? e.x, y2: e.ty ?? e.y, t: 30, team: a?.team ?? 0}); sound('rewind', e.x, e.y);
        }
        else if (e.skill === 'decoy') sound('decoy', e.x, e.y);
        else if (e.skill === 'blackout'){
          const tx = e.tx ?? e.x, ty = e.ty ?? e.y;
          sound('blackout', tx, ty, {maxD: 1200}); ring(fx, tx, ty, '#b98cff'); burst(fx, tx, ty, 20, '#5b3d8f', 4, 30, 2.5);
        }
        else if (e.skill === 'barrier'){
          const tx = e.tx ?? e.x, ty = e.ty ?? e.y;
          burst(fx, tx, ty, 14, '#8fb3ff', 2.5, 18, 1.6); sound('barrier', tx, ty);
        }
        break;
      case 'dropSpawn': {
        const d = DROPS.find(x => x.id === e.drop);
        if (d){ sound('drop', e.x, e.y, {maxD: 2000, vol: 0.8}); toast(fx, `${d.name} dropped`, d.color); }
        break;
      }
      case 'dropPick': {
        const d = DROPS.find(x => x.id === e.drop), a = byId(g, e.by);
        if (d && a){ toast(fx, `${who(a)} grabbed ${d.name}`, COLORS[a.team]); sound('pickup', e.x, e.y); ring(fx, e.x, e.y, d.color); burst(fx, e.x, e.y, 14, d.color, 3, 22, 1.6); }
        break;
      }
      case 'respawn': { const a = byId(g, e.by); ring(fx, e.x, e.y, COLORS[a?.team ?? 0]); sound('spawn', e.x, e.y); break; }
      case 'rewind': sound('rewindRound'); break;
      case 'pickPhase': case 'loopStart': case 'matchEnd': break;   // screens: handled by the match controller
    }
  }
}

/** Advances every effect by one tick (called once per simulation tick). */
export function stepFx(fx: Fx, g: Game){
  fx.toasts = fx.toasts.filter(t => --t.t > 0);
  for (const p of fx.parts){ p.x += p.vx; p.y += p.vy; p.vx *= p.drag; p.vy *= p.drag; p.life--; if (p.color === 'smoke') p.size += 0.15; }
  fx.parts = fx.parts.filter(p => p.life > 0);
  for (const r of fx.rings){ r.r += 3.2; r.life--; }
  fx.rings = fx.rings.filter(r => r.life > 0);
  fx.shake *= 0.85; fx.hurt *= 0.92;
  for (const c of fx.corpses){ c.x += c.vx; c.y += c.vy; c.vx *= 0.86; c.vy *= 0.86; c.ang += c.spin; c.spin *= 0.88; c.fall = Math.min(1, c.fall + 0.08); c.t--; }
  fx.corpses = fx.corpses.filter(c => c.t > 0);
  for (const p of fx.popups) p.t--;
  fx.popups = fx.popups.filter(p => p.t > 0);
  stepTrail(fx.tparts);
  if (g.state !== 'play') return;
  fx.trails = fx.trails.filter(t => --t.t > 0);
  for (const e of [g.player, ...g.bots]) if (e.alive && e.trail && e.trail !== 'none'){
    const last = fx.lastPos.get(e.id), mv = !!last && Math.hypot(e.x - last.x, e.y - last.y) > 0.3;
    if (g.tick % (mv ? 2 : 7) === 0) emitTrail(fx.tparts, e.x, e.y, e.trail);
    fx.lastPos.set(e.id, {x: e.x, y: e.y});
  }
}

/** This browser's effects store. */
export const fx = createFx();
