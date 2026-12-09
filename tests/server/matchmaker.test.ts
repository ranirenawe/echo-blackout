import { describe, expect, it } from 'vitest';
import { manualClock } from '../../server/game/clock';
import { Matchmaker, assignSlots } from '../../server/game/matchmaker';
import type { Seat } from '../../server/game/room';
import type { ServerMsg } from '../../shared/net/protocol';
import { newProfile } from '../../shared/progress';

function setup(){
  const clock = manualClock(), rooms: { queue: string; seats: Seat[] }[] = [], inbox: Record<string, ServerMsg[]> = {};
  const mm = new Matchmaker({ clock, startRoom: (queue, seats) => { rooms.push({ queue, seats }); } });
  const player = (id: string, rp = 0) => {
    inbox[id] = [];
    const profile = newProfile(); profile.rp = { solo: rp, duo: rp, squad: rp };
    return { userId: id, name: id.toUpperCase(), profile, send: (m: ServerMsg) => { inbox[id].push(m); } };
  };
  return { clock, mm, rooms, inbox, player };
}

describe('Matchmaker', () => {
  it('starts a 1v1 at once when two players queue, one on each team', () => {
    const t = setup();
    t.mm.join(t.player('a'), 'blackout'); t.mm.join(t.player('b'), 'blackout');
    expect(t.rooms).toHaveLength(1);
    expect(t.rooms[0].seats.map(s => [s.userId, s.slot])).toEqual([['a', 0], ['b', 1]]);
    expect(t.mm.queueOf('a')).toBeNull();
  });

  it('tells you that you are queued', () => {
    const t = setup();
    t.mm.join(t.player('a'), 'arena');
    expect(t.inbox.a).toEqual([{ t: 'queued', queue: 'arena', since: 0 }]);
  });

  it('fills with bots after 15 seconds, not before', () => {
    const t = setup();
    t.mm.join(t.player('a'), 'blackout');
    t.clock.advance(14_900);
    expect(t.rooms).toHaveLength(0);
    t.clock.advance(100);
    expect(t.rooms).toHaveLength(1);
    expect(t.rooms[0].seats).toHaveLength(1);
  });

  it('spreads humans over both teams of a 2v2', () => {
    const t = setup();
    for (const id of ['a', 'b', 'c']) t.mm.join(t.player(id), 'duo');
    t.clock.advance(15_000);
    expect(t.rooms[0].seats.map(s => s.slot)).toEqual([0, 2, 1]);
  });

  it('starts an arena when 4 players are in', () => {
    const t = setup();
    for (const id of ['a', 'b', 'c', 'd']) t.mm.join(t.player(id), 'arena');
    expect(t.rooms[0].seats.map(s => s.slot)).toEqual([0, 1, 2, 3]);
  });

  it('forgets players who leave the queue', () => {
    const t = setup();
    t.mm.join(t.player('a'), 'blackout'); t.mm.leave('a');
    t.clock.advance(20_000);
    expect(t.rooms).toHaveLength(0);
  });

  it('moves you when you join a different queue', () => {
    const t = setup();
    t.mm.join(t.player('a'), 'blackout'); t.mm.join(t.player('a'), 'arena');
    expect(t.mm.queueOf('a')).toBe('arena');
    t.mm.join(t.player('b'), 'blackout');
    expect(t.rooms).toHaveLength(0);
  });

  it('matches ranked players of far-apart ranks only after 7.5 seconds', () => {
    const t = setup();
    t.mm.join(t.player('a', 0), 'solo'); t.mm.join(t.player('b', 450), 'solo');
    t.clock.advance(7_000);
    expect(t.rooms).toHaveLength(0);
    t.clock.advance(1_000);
    expect(t.rooms).toHaveLength(1);
    expect(t.rooms[0].seats).toHaveLength(2);
  });

  it('matches ranked players one tier apart at once', () => {
    const t = setup();
    t.mm.join(t.player('a', 150), 'solo'); t.mm.join(t.player('b', 250), 'solo');
    expect(t.rooms).toHaveLength(1);
  });

  it('refuses unknown queues', () => {
    const t = setup();
    t.mm.join(t.player('a'), 'nope');
    expect(t.inbox.a).toEqual([{ t: 'error', code: 'bad_queue' }]);
    expect(t.mm.queueOf('a')).toBeNull();
  });
});

describe('assignSlots', () => {
  it('alternates teams in team modes and goes in order in the arena', () => {
    expect(assignSlots('squad', 4)).toEqual([0, 3, 1, 4]);
    expect(assignSlots('arena', 3)).toEqual([0, 1, 2]);
  });
});
