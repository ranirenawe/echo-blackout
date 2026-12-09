import { describe, expect, it } from 'vitest';
import { manualClock } from '../../server/game/clock';
import { Room, type Seat, type SeatResult } from '../../server/game/room';
import type { ServerMsg } from '../../shared/net/protocol';
import { newProfile } from '../../shared/progress';
import type { Input } from '../../shared/types';

const still: Input = { mx: 0, my: 0, aim: 0, shoot: false, light: true, skill: false };

function setup(queue: string, slots: number[], opts: { seed?: number } = {}){
  const clock = manualClock();
  const inbox = new Map<string, ServerMsg[]>(), results: SeatResult[] = [];
  let closed = false;
  const seats: Seat[] = slots.map((slot, k) => {
    const userId = 'u' + k; inbox.set(userId, []);
    return { userId, name: 'P' + k, slot, profile: newProfile(), send: m => { inbox.get(userId)!.push(m); } };
  });
  const room = new Room({ queue, seed: opts.seed ?? 5, seats, clock, onResult: r => { results.push(r); }, onClose: () => { closed = true; } });
  /** Runs the room until it closes or `ms` of game time passed. */
  const run = (ms: number) => { for (let t = 0; t < ms && !closed; t += 100) clock.advance(100); };
  return { clock, room, inbox, results, run, isClosed: () => closed, msgs: (u: string, t: string) => inbox.get(u)!.filter(m => m.t === t) };
}

describe('Room', () => {
  it('starts with a start message, then a snapshot every 3 ticks', () => {
    const r = setup('blackout', [0]);
    expect(r.inbox.get('u0')![0]).toMatchObject({ t: 'start', match: { slot: 0, team: 0, queue: 'blackout', tps: 60 } });
    const start = r.inbox.get('u0')![0] as Extract<ServerMsg, { t: 'start' }>;
    expect(Object.keys(start.match.slots[0].look!).sort()).toEqual(['accent', 'hair', 'hat', 'skin', 'suit']);
    r.clock.advance(1000);
    expect(r.msgs('u0', 'snap').length).toBeGreaterThanOrEqual(19);
    expect(r.msgs('u0', 'snap').length).toBeLessThanOrEqual(21);
  });

  it('plays to the end with a silent player (a bot plays them) and reports a result', () => {
    const r = setup('blackout', [0]);
    r.run(15 * 60_000);
    expect(r.isClosed()).toBe(true);
    expect(r.room.over).toBe(true);
    expect(r.results).toHaveLength(1);
    expect(r.results[0]).toMatchObject({ userId: 'u0', slot: 0 });
    expect(r.results[0].rewards.xp).toBeGreaterThan(0);
  });

  it('applies the newest input and acknowledges its seq', () => {
    const r = setup('blackout', [0]);
    r.room.input('u0', 5, still);
    r.room.input('u0', 3, { ...still, mx: 1 });   // older: ignored
    r.clock.advance(100);
    const snaps = r.msgs('u0', 'snap'), last = snaps[snaps.length - 1] as Extract<ServerMsg, { t: 'snap' }>;
    expect(last.s.ack).toBe(5);
  });

  it('continues after the pick timer runs out with no pick', () => {
    const r = setup('blackout', [0, 1]);
    for (let i = 0; i < 200 && !r.msgs('u0', 'pick').length; i++) r.clock.advance(1000);
    const pickMsg = r.msgs('u0', 'pick')[0] as Extract<ServerMsg, { t: 'pick' }>;
    expect(pickMsg.offers).toHaveLength(3);
    expect(pickMsg.endsAt).toBeGreaterThan(r.clock.now() + 8000);   // a time 10 s after the phase began
    const before = r.msgs('u0', 'snap').length;
    r.clock.advance(10_100);
    const s = r.msgs('u0', 'snap').slice(before).map(m => (m as Extract<ServerMsg, { t: 'snap' }>).s.state);
    expect(s).toContain('pick');
    expect(s[s.length - 1]).not.toBe('pick');
  });

  it('lets a disconnected player back in within 60 s, not after', () => {
    const r = setup('blackout', [0, 1]);
    r.clock.advance(1000);
    r.room.disconnect('u0');
    const n = r.msgs('u0', 'snap').length;
    r.clock.advance(5000);
    expect(r.msgs('u0', 'snap').length).toBe(n);           // nothing sent while away
    const got: ServerMsg[] = [];
    expect(r.room.reconnect('u0', m => { got.push(m); })).toBe(true);
    r.clock.advance(500);
    expect(got[0]).toMatchObject({ t: 'start' });
    expect(got.some(m => m.t === 'snap')).toBe(true);
    r.room.disconnect('u1');
    r.clock.advance(61_000);
    expect(r.room.reconnect('u1', () => {})).toBe(false);
  });

  it('gives a surrendering player a loss right away, and a bot takes over', () => {
    const r = setup('blackout', [0, 1]);
    r.clock.advance(2000);
    r.room.surrender('u0');
    expect(r.results).toEqual([expect.objectContaining({ userId: 'u0', rewards: expect.objectContaining({ result: 'loss' }) })]);
    expect(r.room.reconnect('u0', () => {})).toBe(false);
    expect(r.isClosed()).toBe(false);                        // u1 still playing
    r.run(15 * 60_000);
    expect(r.results.map(x => x.userId).sort()).toEqual(['u0', 'u1']);
  });

  it('closes at once when the last human surrenders', () => {
    const r = setup('blackout', [0]);
    r.clock.advance(1000);
    r.room.surrender('u0');
    expect(r.isClosed()).toBe(true);
  });

  it('keeps running when sending to a player throws', () => {
    const clock = manualClock(); let snaps = 0;
    const seats: Seat[] = [
      { userId: 'bad', name: 'BAD', slot: 0, profile: newProfile(), send: () => { throw new Error('socket gone'); } },
      { userId: 'ok', name: 'OK', slot: 1, profile: newProfile(), send: m => { if (m.t === 'snap') snaps++; } }];
    new Room({ queue: 'blackout', seed: 1, seats, clock, onResult: () => {}, onClose: () => {} });
    clock.advance(1000);
    expect(snaps).toBeGreaterThan(15);
  });

  it('ignores input from unknown users and garbage pick indexes', () => {
    const r = setup('blackout', [0]);
    expect(() => { r.room.input('nobody', 1, still); r.room.pick('u0', 99); r.room.pick('nobody', 0); r.room.surrender('nobody'); }).not.toThrow();
  });

  describe('ranked points', () => {
    it('are kept when the enemy team had a human', () => {
      const r = setup('solo', [0, 1]);
      r.run(15 * 60_000);
      expect(r.results.map(x => x.rewards.rpDelta).some(d => d !== 0)).toBe(true);
    });
    it('are zero against bots only', () => {
      const r = setup('solo', [0]);
      r.run(15 * 60_000);
      expect(r.results[0].rewards.rpDelta).toBe(0);
    });
    it('count a ranked leaver who never came back as a forfeit loss (no bonus for rounds won)', () => {
      for (const seed of [1, 2, 3, 4, 5, 6]){
        const r = setup('solo', [0, 1], { seed });
        r.clock.advance(1000);
        r.room.disconnect('u1');
        r.run(15 * 60_000);
        expect(r.results.find(x => x.userId === 'u1')!.rewards).toMatchObject({ result: 'loss', xp: 30, coins: 20 });
      }
    });
  });
});

describe('manualClock', () => {
  it('fires timers in time order as time advances', () => {
    const c = manualClock(), log: string[] = [];
    c.after(50, () => log.push('a')); const stop = c.every(20, () => log.push('e'));
    c.advance(60); stop(); c.advance(100);
    expect(log).toEqual(['e', 'e', 'a', 'e']);
  });
});
