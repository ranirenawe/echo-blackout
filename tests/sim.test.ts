import { describe, expect, it } from 'vitest';
import { afterRound, createMatch, type PlayerSetup } from '../shared/sim/match';
import { tick } from '../shared/sim/tick';
import { choosePick, resolvePickPhase } from '../shared/sim/upgrades';
import type { Game } from '../shared/types';

const setup: PlayerSetup = { name: 'YOU', loadout: { nodes: ['core', 'g1'], gun: 'rifle', skill: 'dash' }, trail: 'none', look: null };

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
