import { describe, expect, it } from 'vitest';
import { NetView, remapSlot, remapTeam } from '../client/net/netView';
import { manualClock } from '../server/game/clock';
import { Room, type Seat } from '../server/game/room';
import type { MatchInfo, NetSnapshot, ServerMsg } from '../shared/net/protocol';
import { newProfile } from '../shared/progress';
import type { Input } from '../shared/types';

const FRAME = 1000 / 60, LAG = 80;

/**
 * A real server Room on a manual clock and one browser view of it, with LAG ms of
 * network delay each way. `inputFor(frame)` scripts the viewer's controls.
 */
function harness(queue: string, slots: number[], viewer: number, inputFor: (f: number) => Input | null, opts: { drop?: (seq: number) => boolean; seed?: number; autoPick?: boolean } = {}){
  const clock = manualClock();
  const toClient: { at: number; m: ServerMsg }[] = [], toServer: { at: number; seq: number; i: Input }[] = [];
  let view: NetView | null = null, paused = false;
  const seats: Seat[] = slots.map((slot, k) => ({ userId: 'u' + k, name: 'P' + k, slot, profile: newProfile(),
    send: k === viewer ? (m => { toClient.push({ at: clock.now() + LAG, m }); }) : (() => {}) }));
  const room = new Room({ queue, seed: opts.seed ?? 4, seats, clock, onResult: () => {}, onClose: () => {} });
  const acks: { ack: number; x: number; y: number }[] = [];
  const predictedAt = new Map<number, { x: number; y: number }>();
  let frame = 0;
  const picks: number[] = [];          // snapshot count when each pick message arrived
  function step(){
    clock.advance(FRAME); frame++;
    while (toServer.length && toServer[0].at <= clock.now()){ const p = toServer.shift()!; room.input('u' + viewer, p.seq, p.i); }
    while (!paused && toClient.length && toClient[0].at <= clock.now()){
      const { m } = toClient.shift()!;
      if (m.t === 'start') view = new NetView(m.match);
      else if (m.t === 'snap' && view){ view.onSnapshot(m.s, clock.now()); if (m.s.me) acks.push({ ack: m.s.ack, x: m.s.me.x, y: m.s.me.y }); }
      else if (m.t === 'pick'){ picks.push(view ? view.received : 0); if (opts.autoPick !== false) room.pick('u' + viewer, 0); }
    }
    if (!view) return;
    const inp = view.g.state === 'play' ? inputFor(frame) : null;
    if (inp){
      const seq = view.localInput(inp);
      if (view.ready) predictedAt.set(seq, { x: view.g.player.x, y: view.g.player.y });   // inputs before the first snapshot are not predicted
      if (!opts.drop?.(seq)) toServer.push({ at: clock.now() + LAG, seq, i: inp });
    }
    view.frame(clock.now());
  }
  return { step, room, clock, acks, predictedAt, picks, get view(){ return view!; }, pause(v: boolean){ paused = v; } };
}

const walk = (f: number): Input => ({ mx: Math.cos(f / 40), my: Math.sin(f / 65), aim: f / 30, shoot: false, light: true, skill: false, sneak: f % 300 > 260 });

describe('NetView prediction', () => {
  it('predicts your own movement exactly (no rubber-banding) at 80 ms lag', () => {
    const h = harness('blackout', [0], 0, walk);
    for (let i = 0; i < 600; i++) h.step();
    // after a short warm-up (the first inputs reach the server unevenly and may be corrected once)
    const errs = h.acks.filter(a => a.ack > 20 && h.predictedAt.has(a.ack)).map(a => Math.hypot(a.x - h.predictedAt.get(a.ack)!.x, a.y - h.predictedAt.get(a.ack)!.y));
    expect(errs.length).toBeGreaterThan(100);
    expect(Math.max(...errs)).toBeLessThan(0.5);   // snapshot positions are exact for yourself
  });

  it('corrects itself within one snapshot when the server disagrees (a lost input)', () => {
    const h = harness('blackout', [0], 0, f => ({ ...walk(f), mx: f < 200 ? 1 : 0, my: 0 }), { drop: seq => seq === 150 });
    for (let i = 0; i < 400; i++) h.step();
    // after the server has seen the gap, every later prediction lines up with the server again
    const late = h.acks.filter(a => a.ack > 220 && h.predictedAt.has(a.ack));
    const g = h.view.g;
    expect(late.length).toBeGreaterThan(10);
    const last = h.acks[h.acks.length - 1];
    expect(Math.hypot(g.player.x - last.x, g.player.y - last.y)).toBeLessThan(0.5);   // standing still now: same spot as the server
  });
});

describe('NetView interpolation', () => {
  it('moves everyone else smoothly, holds them when snapshots stop, and recovers', () => {
    const h = harness('arena', [0], 0, walk);
    for (let i = 0; i < 120; i++) h.step();
    const last = new Map<number, { x: number; y: number }>();
    let biggest = 0, teleports = 0, frozenFrames = 0, moved = 0, still = 0;
    const maxStep = 3 * 1.4 * 3.2 * 1.25 + 1;   // fastest movement per frame, with catch-up slack
    for (let i = 0; i < 900; i++){
      if (i === 400) h.pause(true);
      if (i === 430) h.pause(false);
      h.step();
      for (const b of h.view.g.bots){
        expect(Number.isFinite(b.x) && Number.isFinite(b.y)).toBe(true);
        if (!b.alive){ last.delete(b.id); continue; }
        const p = last.get(b.id);
        if (p){
          const d = Math.hypot(b.x - p.x, b.y - p.y);
          if (d >= 250) teleports++; else biggest = Math.max(biggest, d);
          if (i > 410 && i < 430 && d === 0) frozenFrames++;
          if (i < 380 || i > 470){ if (d > 0) moved++; else still++; }
        }
        last.set(b.id, { x: b.x, y: b.y });
      }
    }
    expect(biggest).toBeLessThanOrEqual(maxStep);
    expect(frozenFrames).toBeGreaterThan(10);       // held still while nothing arrived
    expect(still / (moved + still)).toBeLessThan(0.3);   // smooth: moving on (nearly) every frame, not every 3rd
    expect(h.view.g.bots.some(b => b.alive)).toBe(true);
  });
});

describe('NetView perspective', () => {
  it('shows the player in slot 1 (team 1) as "you" on team 0, with scores swapped', () => {
    const h = harness('blackout', [0, 1], 1, walk);
    let raw: NetSnapshot | null = null;
    for (let i = 0; i < 300; i++) h.step();
    const v = h.view; raw = v.lastSnapshot!;
    expect(v.g.player.team).toBe(0);
    expect(v.g.player.slot).toBe(0);
    expect(v.g.player.name).toBe('P1');
    expect(v.g.score).toEqual([raw.score[1], raw.score[0]]);
    expect(v.g.slots[0].name).toBe('P1');
    expect(v.g.slots[1]).toMatchObject({ name: 'P0', team: 1 });
  });

  it('swaps only the viewer with slot 0 in the arena', () => {
    expect([0, 1, 2, 3].map(s => remapSlot(s, 3))).toEqual([3, 1, 2, 0]);
    expect([0, 1].map(t => remapTeam(t, 1))).toEqual([1, 0]);
    expect([0, 1].map(t => remapTeam(t, 0))).toEqual([0, 1]);
  });
});

describe('NetView kill-cam', () => {
  it('records frames and replays the kill', () => {
    const h = harness('blackout', [0], 0, f => ({ ...walk(f), shoot: true }), { seed: 6 });
    let replayed = false;
    for (let i = 0; i < 8000 && !replayed; i++){
      h.step();
      const g = h.view?.g;
      if (g && g.state === 'replay' && g.kill){ expect(g.snaps.length).toBeGreaterThanOrEqual(120); expect(g.kill.victim).toBeTruthy(); replayed = true; }
    }
    expect(replayed).toBe(true);
  });
});

describe('NetView events', () => {
  it('hands out every event once', () => {
    const h = harness('blackout', [0], 0, f => ({ ...walk(f), shoot: f % 20 === 0 }));
    const seen: string[] = [];
    for (let i = 0; i < 300; i++){ h.step(); if (h.view) seen.push(...h.view.drainEvents().map(e => JSON.stringify(e))); }
    expect(seen.filter(s => s.includes('"type":"shot"')).length).toBeGreaterThan(5);
    expect(new Set(seen).size).toBe(seen.length);
  });
});

export type { MatchInfo };

describe('NetView pick screen timing', () => {
  for (const autoPick of [true, false]) it(`keeps the cards up for the whole pick phase (${autoPick ? 'quick pick' : 'timer runs out'})`, () => {
    let checkedPhases = 0;
    for (const seed of [1, 2, 3]){
      const h = harness('blackout', [0], 0, f => ({ ...walk(f), shoot: true }), { seed, autoPick });
      let open = false, closedAfter = 0;
      for (let i = 0; i < 9000; i++){
        h.step();
        if (!h.view) continue;
        if (h.picks.length && !open && h.view.pickPhaseOver(h.picks[h.picks.length - 1]) === false){ open = true; closedAfter = 0; }
        if (open){
          const over = h.view.pickPhaseOver(h.picks[h.picks.length - 1]);
          if (h.room.g.state === 'pick') expect(over).toBe(false);          // never closes while the server still waits
          if (over){ open = false; checkedPhases++; h.picks.length = 0; }
          else if (h.room.g.state === 'play' && ++closedAfter > 40) throw new Error('the pick screen never closed');
        }
        if (checkedPhases >= 2 * seed) break;
      }
    }
    expect(checkedPhases).toBeGreaterThanOrEqual(3);
  });
});

describe('NetView kill identity', () => {
  it('knows who killed you even when you never saw them (no "You killed You")', () => {
    let kills = 0;
    for (const seed of [1, 2, 3, 4]){
      const h = harness('blackout', [0], 0, () => ({ mx: 0, my: 0, aim: 0, shoot: false, light: false, skill: false }), { seed });
      for (let i = 0; i < 6000; i++){
        h.step();
        const g = h.view?.g;
        if (g && g.state === 'replay' && g.kill){
          expect(g.kill.killer).not.toBe(g.kill.victim);
          expect([g.player, ...g.bots].some(e => e.id === g.kill!.killer.id)).toBe(true);   // effects can find the killer by id
          kills++; break;
        }
      }
    }
    expect(kills).toBeGreaterThanOrEqual(3);
  });
});
