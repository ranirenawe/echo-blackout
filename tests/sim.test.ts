import { describe, expect, it } from 'vitest';
import { afterRound, createMatch, type PlayerSetup } from '../shared/sim/match';
import { moveEntity, stepEntity } from '../shared/sim/simulation';
import { tick } from '../shared/sim/tick';
import { choosePick, enterPickPhase, resolvePickPhase } from '../shared/sim/upgrades';
import type { Game } from '../shared/types';

const setup: PlayerSetup = { name: 'YOU', loadout: { nodes: ['core', 'g1'], gun: 'rifle', skill: 'dash' }, trail: 'none', look: null, slot: 0 };

/** Advances one tick the way an all-bot match would: auto-pick upgrades and skip kill-cams. */
function step(g: Game){
  if (g.state === 'pick'){ choosePick(g, 0, 0); resolvePickPhase(g); }
  else if (g.state === 'replay') afterRound(g);
  tick(g, new Map());
  g.events.length = 0;
}
function play(g: Game, maxTicks = 80_000){
  for (let i = 0; i < maxTicks && g.state !== 'over'; i++) step(g);
  return g;
}

describe('headless matches', () => {
  it('a full Blackout match runs without a browser', () => {
    const g = play(createMatch({ queue: 'blackout', seed: 7, humans: [setup] }));
    expect(g.state).toBe('over');
    expect(Math.max(...g.score)).toBeGreaterThan(0);
  });

  it('the same seed plays the same match', () => {
    const run = () => { const g = createMatch({ queue: 'blackout', seed: 7, humans: [setup] }); for (let i = 0; i < 3000; i++) step(g); return g; };
    const a = run(), b = run();
    expect(a.score).toEqual(b.score);
    expect([a.player.x, a.player.y]).toEqual([b.player.x, b.player.y]);
  });

  it('matches running side by side do not affect each other', () => {
    const solo = (queue: string, seed: number) => { const g = createMatch({ queue, seed, humans: [setup] }); for (let i = 0; i < 3000; i++) step(g); return g; };
    const A = createMatch({ queue: 'blackout', seed: 1, humans: [setup] }), B = createMatch({ queue: 'arena', seed: 2, humans: [setup] });
    for (let i = 0; i < 3000; i++){ step(A); step(B); }
    const a = solo('blackout', 1), b = solo('arena', 2);
    expect([A.score, A.player.x, A.player.y]).toEqual([a.score, a.player.x, a.player.y]);
    expect([B.score, B.player.x, B.player.y]).toEqual([b.score, b.player.x, b.player.y]);
  });
});

describe('humans in chosen slots', () => {
  const look = { suit: '#111111', accent: '#222222', hair: '#333333', skin: '#444444', hat: 'none' } as const;
  const human = (name: string, slot: number): PlayerSetup => ({ ...setup, name, slot, look: { ...look } });

  it('puts the second human of a 1v1 on the enemy team', () => {
    const g = createMatch({ queue: 'blackout', seed: 3, humans: [human('ANNA', 0), human('BOB', 1)] });
    expect(g.humanSlots).toEqual([0, 1]);
    expect(g.slots[1]).toMatchObject({ team: 1, name: 'BOB' });
    expect(g.names).toEqual(['ANNA', 'BOB']);
  });

  it('can place humans on both teams of a 2v2, with bots in the other slots', () => {
    const g = createMatch({ queue: 'duo', seed: 3, humans: [human('ANNA', 0), human('BOB', 2)] });
    expect(g.humanSlots).toEqual([0, 2]);
    expect(g.slots.map(s => s.team)).toEqual([0, 0, 1, 1]);
    expect(g.names[0]).toBe('ANNA'); expect(g.names[2]).toBe('BOB');
    expect(g.names[1]).not.toBe('BOB'); expect(g.names[3]).not.toBe('ANNA');
    enterPickPhase(g);
    expect(Object.keys(g.offers).map(Number)).toEqual([0, 2]);
  });

  it('keeps recording a human slot that is not slot 0 after it dies', () => {
    const g = createMatch({ queue: 'duo', seed: 4, humans: [human('ANNA', 0), human('BOB', 2)] });
    const bob = g.bots[1]; expect(bob.slot).toBe(2); bob.alive = false;
    const before = bob.rec.length;
    tick(g, new Map());
    expect(bob.rec.length).toBe(before + 1);
  });
});

/** Every actor's position, hp and facing after a bot match, as one hash. Pins the simulation's exact behaviour. */
function fingerprint(queue: string, seed: number){
  const g = createMatch({ queue, seed, humans: [setup] });
  for (let i = 0; i < 4000; i++) step(g);
  const s = [g.player, ...g.bots, ...g.echoes].map(e => `${e.x.toFixed(3)},${e.y.toFixed(3)},${e.hp},${e.ang.toFixed(3)}`).join('|') + `#${g.score}#${g.tick}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(16);
}

describe('moveEntity', () => {
  it('moves a character exactly like the full simulation step does', () => {
    const A = createMatch({ queue: 'blackout', seed: 21, humans: [setup] }), B = createMatch({ queue: 'blackout', seed: 21, humans: [setup] });
    let sounds = 0;
    for (let i = 0; i < 400; i++){
      const inp = { mx: Math.cos(i / 30), my: Math.sin(i / 47), aim: i / 50, shoot: false, light: i % 90 < 60, skill: false, sneak: i % 200 > 150 };
      stepEntity(A, A.player, inp);
      if (moveEntity(B, B.player, inp)) sounds++;
    }
    for (const k of ['x', 'y', 'ang', 'walk', 'light'] as const) expect(B.player[k]).toBe(A.player[k]);
    expect(sounds).toBe(A.events.filter(e => e.type === 'step' && e.by === A.player.id).length);
  });
});

describe('simulation fingerprint', () => {
  it('stays exactly the same across refactors', () => {
    const got = ['blackout', 'duo', 'arena'].flatMap(q => [1, 2, 3].map(s => fingerprint(q, s)));
    expect(got).toEqual(FINGERPRINTS);
  });
});
// blackout and duo changed with card tiers (Dec 2026); arena has no cards and kept its values
const FINGERPRINTS: string[] = ["74a9e5a2","f50895f1","257d9447","5c2b33f2","90a9e0fe","2bb86ec2","868f0ff7","2bd2a86d","e72f0f91"];
