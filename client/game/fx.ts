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
import type { Actor, Corpse, Decal, Game, Look, Particle, Popup, RewindTrail, Ring, Toast, TrailParticle } from '../../shared/types';
import { emitTrail, stepTrail } from '../render/cosmetics';
import { lookOf } from './looks';

/** A spent casing on the floor. */
export interface Shell { x: number; y: number; vx: number; vy: number; ang: number; spin: number; t: number }
/** A bullet scar on a wall. */
export interface Mark { x: number; y: number; s: number }
/** Coloured light in the air: tints what is there, never cuts the darkness (so it reveals nobody). */
export interface Glow { x: number; y: number; r: number; life: number; max: number; color: string }
/** An afterimage. `hidden` ones (enemies) are drawn under the darkness. */
export interface Ghost { x: number; y: number; ang: number; look: Look; gunId: string; color: string; life: number; max: number; hidden: boolean }
/** Cracks in time where someone died. */
export interface Fracture { x: number; y: number; life: number; color: string; lines: [number, number][][] }

export interface Fx {
  shells: Shell[]; marks: Mark[]; glows: Glow[]; ghosts: Ghost[]; fractures: Fracture[];
  /** Counts down after your bullet hits an enemy (crosshair hit marker). */
  hitmark: number;
  parts: Particle[]; rings: Ring[]; tparts: TrailParticle[]; corpses: Corpse[]; decals: Decal[];
  popups: Popup[]; toasts: Toast[]; trails: RewindTrail[];
  shake: number; hurt: number;
  /** Last position per actor id, to emit trail particles faster while moving. */
  lastPos: Map<number, { x: number; y: number }>;
}
/** Clears every effect (new loop or new match). */
export function resetFx(fx: Fx){ Object.assign(fx, createFx()); }
/** The effects shown on this screen. */
export const createFx = (): Fx => ({ shells: [], marks: [], glows: [], ghosts: [], fractures: [], hitmark: 0, parts: [], rings: [], tparts: [], corpses: [], decals: [], popups: [], toasts: [], trails: [], shake: 0, hurt: 0, lastPos: new Map() });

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
  capParts(fx);
}
/** Bright streaks thrown out in a cone. */
function sparks(fx: Fx, x: number, y: number, ang: number, n: number, color: string, speed: number, life: number, spread: number){
  for (let i = 0; i < n; i++){
    const a = ang + (R() - 0.5) * spread, v = speed * (0.35 + R() * 0.9);
    fx.parts.push({x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.5 + R() * 0.5), max: life, color, size: 0.8 + R() * 0.9, drag: 0.89, kind: 'spark'});
  }
  capParts(fx);
}
/** Glassy splinters that tumble outward. */
function shards(fx: Fx, x: number, y: number, n: number, color: string, speed: number, life: number, size: number){
  for (let i = 0; i < n; i++){
    const a = R() * Math.PI * 2, v = speed * (0.3 + R() * 0.8);
    fx.parts.push({x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.6 + R() * 0.4), max: life, color, size: size * (0.5 + R()), drag: 0.92, kind: 'shard', rot: R() * 6, spin: (R() - 0.5) * 0.4});
  }
  capParts(fx);
}
function capParts(fx: Fx){ if (fx.parts.length > 600) fx.parts.splice(0, fx.parts.length - 600); }
const glow = (fx: Fx, x: number, y: number, r: number, color: string, life: number) => { fx.glows.push({x, y, r, color, life, max: life}); };
function fracture(fx: Fx, x: number, y: number, color: string){
  const lines = Array.from({length: 9}, (_, i) => {
    let a = (i + R() * 0.7) / 9 * Math.PI * 2, d = 6; const line: [number, number][] = [];
    for (let k = 0; k < 5; k++){ line.push([Math.cos(a) * d, Math.sin(a) * d]); d += 8 + R() * 16; a += (R() - 0.5) * 0.5; }
    return line;
  });
  fx.fractures.push({x, y, life: 34, color, lines});
}
function smoke(fx: Fx, x: number, y: number, n: number){
  for (let i = 0; i < n; i++) fx.parts.push({x, y, vx: (R()-0.5)*0.6, vy: (R()-0.5)*0.6, life: 40, max: 40, color: 'smoke', size: 4 + R()*3, drag: 0.96});
}
const ring = (fx: Fx, x: number, y: number, color: string, big = false) => { fx.rings.push({x, y, r: 6, life: 24, color, big}); };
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
        sparks(fx, mx, my, e.ang, 5, '#ffd27a', 7, 9, 0.55); smoke(fx, mx, my, 2);
        if (!e.echo){                                                // the casing lands under the darkness: only light finds it
          const side = e.ang + Math.PI / 2 + (R() - 0.5) * 0.7, v = 2 + R() * 1.6;
          fx.shells.push({x: e.x + Math.cos(e.ang) * 12, y: e.y + Math.sin(e.ang) * 12, vx: Math.cos(side) * v, vy: Math.sin(side) * v, ang: R() * 6, spin: (R() - 0.5) * 0.9, t: 1200});
          if (fx.shells.length > 90) fx.shells.shift();
        }
        sound('shot', e.x, e.y, {gun: e.gun, vol: e.echo ? 0.55 : 1, maxD: 1100});
        capParts(fx);
        if (e.by === viewer && a) fx.shake = Math.max(fx.shake, a.stats.pellets > 1 || a.stats.dmg > 60 ? 4 : 1.5);
        break;
      }
      case 'step': sound('step', e.x, e.y, {vol: e.echo ? 0.25 : e.by === viewer ? 0.35 : 0.8, maxD: 520}); break;
      case 'wallHit':
        sparks(fx, e.x, e.y, e.ang, 9, '#ffb347', 6, 16, 2); smoke(fx, e.x, e.y, 1); capParts(fx); glow(fx, e.x, e.y, 34, '#ffa040', 9);
        fx.marks.push({x: e.x, y: e.y, s: 2 + R() * 1.6}); if (fx.marks.length > 120) fx.marks.shift();
        if (R() < 0.6) sound('wall', e.x, e.y, {vol: 0.6, maxD: 600});
        break;
      case 'hit':
        if (e.kind === 'late') burst(fx, e.x, e.y, 4, '#ffffff', 2, 10, 1.1);
        else if (e.kind === 'echo'){ shards(fx, e.x, e.y, 7, '#9fdcff', 3.4, 18, 2.6); glow(fx, e.x, e.y, 30, '#5ab8ff', 10); sound('absorb', e.x, e.y, {vol: 0.6}); }
        else if (e.kind === 'protected') burst(fx, e.x, e.y, 5, '#ffffff', 2.5, 12, 1.2);
        else if (e.kind === 'shield'){ ring(fx, e.ex, e.ey, '#e8ecf2'); sound('shield', e.ex, e.ey); shards(fx, e.x, e.y, 10, '#ffffff', 4, 20, 3); glow(fx, e.ex, e.ey, 60, '#cfe0ff', 14); }
        else {
          const t = byId(g, e.target);
          sparks(fx, e.x, e.y, e.ang, 10, t?.team === TEAM_P ? COLORS[0] : '#ff6a5a', 6, 18, 1.1);
          if (e.by === viewer && t?.team !== TEAM_P) fx.hitmark = 12;
          if (e.target === viewer){ fx.shake = 9; fx.hurt = 1; sound('hurt'); } else sound('hit', e.ex, e.ey);
        }
        break;
      case 'echoDown': {
        const t = byId(g, e.target);
        shards(fx, e.x, e.y, 30, '#9fdcff', 5, 40, 4); glow(fx, e.x, e.y, 90, '#5ab8ff', 22); fracture(fx, e.x, e.y, '#9fdcff'); ring(fx, e.x, e.y, '#9fdcff'); sound('pop', e.x, e.y);
        if (t) toast(fx, `${who(t)} destroyed`, '#9fdcff');
        break;
      }
      case 'decoyPop': burst(fx, e.x, e.y, 18, '#c9d3e6', 3, 22, 1.8); ring(fx, e.x, e.y, '#c9d3e6'); sound('pop', e.x, e.y); break;
      case 'kill': {
        const v = byId(g, e.victim), k = byId(g, e.killer);
        if (!v || !k) break;
        const col = v.team === TEAM_P ? COLORS[0] : '#ff5a4f';
        shards(fx, e.x, e.y, 26, col, 6, 46, 4.5); burst(fx, e.x, e.y, 18, col, 4, 40, 2); sparks(fx, e.x, e.y, Math.atan2(e.vy, e.vx), 22, '#fff3c4', 11, 22, 1.3);
        glow(fx, e.x, e.y, 150, col, 30); glow(fx, e.x, e.y, 60, '#ffffff', 8); fracture(fx, e.x, e.y, col);
        ring(fx, e.x, e.y, '#ffffff', true); ring(fx, e.x, e.y, col); smoke(fx, e.x, e.y, 6); fx.shake = Math.max(fx.shake, 12);
        const sp = Math.hypot(e.vx, e.vy) || 1;
        fx.corpses.push({x: e.x, y: e.y, ang: v.ang, look: lookOf(v), gunId: v.stats.gunId, vx: e.vx / sp * 4.5, vy: e.vy / sp * 4.5,
                         spin: (R() - 0.5) * 0.25, fall: 0, t: g.mode === 'arena' ? 360 : 99999});
        const da = Math.atan2(e.vy, e.vx);
        fx.decals.push({x: e.x, y: e.y, r: 22 + R() * 8, color: COLORS[v.team],
                        drops: Array.from({length: 16}, () => { const a = da + (R() - 0.5) * 1.6, d = 14 + R() * R() * 70; return [Math.cos(a) * d, Math.sin(a) * d, 0.8 + R() * 2.2] as [number, number, number]; })});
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
          sound('blackout', tx, ty, {maxD: 1200}); ring(fx, tx, ty, '#b98cff', true); glow(fx, tx, ty, 110, '#7a4fd6', 24); burst(fx, tx, ty, 20, '#5b3d8f', 4, 30, 2.5);
        }
        else if (e.skill === 'barrier'){
          const tx = e.tx ?? e.x, ty = e.ty ?? e.y;
          shards(fx, tx, ty, 16, '#8fb3ff', 3, 24, 3); glow(fx, tx, ty, 70, '#5a8cff', 16); sound('barrier', tx, ty);
        }
        break;
      case 'dropSpawn': {
        const d = DROPS.find(x => x.id === e.drop);
        if (d){ sound('drop', e.x, e.y, {maxD: 2000, vol: 0.8}); toast(fx, `${d.name} dropped`, d.color); }
        break;
      }
      case 'dropPick': {
        const d = DROPS.find(x => x.id === e.drop), a = byId(g, e.by);
        if (d && a){ toast(fx, `${who(a)} grabbed ${d.name}`, COLORS[a.team]); sound('pickup', e.x, e.y); ring(fx, e.x, e.y, d.color); sparks(fx, e.x, e.y, 0, 16, d.color, 5, 24, Math.PI * 2); glow(fx, e.x, e.y, 70, d.color, 18); }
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
  for (const p of fx.parts){ p.x += p.vx; p.y += p.vy; p.vx *= p.drag; p.vy *= p.drag; p.life--; if (p.color === 'smoke') p.size += 0.15; if (p.spin) p.rot = (p.rot ?? 0) + p.spin; }
  fx.parts = fx.parts.filter(p => p.life > 0);
  for (const r of fx.rings){ r.r += (r.big ? 9 : 5) * (r.life / 24); r.life--; }
  for (const o of fx.shells){ o.x += o.vx; o.y += o.vy; o.vx *= 0.84; o.vy *= 0.84; o.ang += o.spin; o.spin *= 0.86; o.t--; }
  fx.shells = fx.shells.filter(o => o.t > 0);
  for (const list of [fx.glows, fx.ghosts, fx.fractures]) for (const o of list) o.life--;
  fx.glows = fx.glows.filter(o => o.life > 0); fx.ghosts = fx.ghosts.filter(o => o.life > 0); fx.fractures = fx.fractures.filter(o => o.life > 0);
  if (fx.hitmark > 0) fx.hitmark--;
  fx.rings = fx.rings.filter(r => r.life > 0);
  fx.shake *= 0.85; fx.hurt *= 0.92;
  for (const c of fx.corpses){ c.x += c.vx; c.y += c.vy; c.vx *= 0.86; c.vy *= 0.86; c.ang += c.spin; c.spin *= 0.88; c.fall = Math.min(1, c.fall + 0.08); c.t--; }
  fx.corpses = fx.corpses.filter(c => c.t > 0);
  for (const p of fx.popups) p.t--;
  fx.popups = fx.popups.filter(p => p.t > 0);
  stepTrail(fx.tparts);
  if (g.state !== 'play') return;
  fx.trails = fx.trails.filter(t => --t.t > 0);
  for (const e of [g.player, ...g.bots, ...g.echoes]){               // afterimages: dashing, sped up, or an echo of the past
    const every = e.dashT > 0 ? 1 : e.fx?.speed > 0 ? 4 : e.isEcho ? 7 : 0;
    if (!e.alive || !every || g.tick % every || (e.team !== TEAM_P && e.fx?.cloak > 0)) continue;
    const life = e.dashT > 0 ? 16 : 22;
    fx.ghosts.push({x: e.x, y: e.y, ang: e.ang, look: lookOf(e), gunId: e.stats.gunId, color: COLORS[e.team], life, max: life, hidden: e.team !== TEAM_P});
    if (fx.ghosts.length > 80) fx.ghosts.shift();
  }
  for (const e of [g.player, ...g.bots]) if (e.alive && e.trail && e.trail !== 'none'){
    const last = fx.lastPos.get(e.id), mv = !!last && Math.hypot(e.x - last.x, e.y - last.y) > 0.3;
    if (g.tick % (mv ? 2 : 7) === 0) emitTrail(fx.tparts, e.x, e.y, e.trail);
    fx.lastPos.set(e.id, {x: e.x, y: e.y});
  }
}

/** This browser's effects store. */
export const fx = createFx();
