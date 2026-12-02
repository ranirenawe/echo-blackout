import { describe, expect, it } from 'vitest';
import { applyRewards } from '../client/core/profile';
import { computeRewards } from '../shared/sim/rewards';
import { xpNeed } from '../shared/stats';
import type { Game, Profile } from '../shared/types';

const match = (o: Partial<Game>): Game => ({ mode: 'blackout', queue: 'blackout', ranked: false, size: 1, forfeit: false,
  slots: [{ team: 0, name: 'YOU', look: null }, { team: 1, name: 'BOT', look: null }], score: [0, 0], ...o }) as Game;
const profile = (o: Partial<Profile> = {}): Profile => ({ xp: 0, level: 1, coins: 0, gems: 0, sp: 0, boost: 0, rp: { solo: 0, duo: 0, squad: 0 }, ...o }) as Profile;

describe('computeRewards', () => {
  it('pays a Blackout win 70 XP + 15 per loop won, 50 coins + 10 per loop', () => {
    expect(computeRewards(match({ score: [3, 1] }), 0, { boost: 0 })).toMatchObject({ result: 'win', xp: 115, coins: 80, rpDelta: 0, boostUsed: false });
  });
  it('gives +25 RP for a ranked win and -18 for a loss', () => {
    expect(computeRewards(match({ ranked: true, queue: 'solo', score: [3, 1] }), 0, { boost: 0 }).rpDelta).toBe(25);
    expect(computeRewards(match({ ranked: true, queue: 'solo', score: [1, 3] }), 0, { boost: 0 }).rpDelta).toBe(-18);
  });
  it('gives only the loss base for a surrender', () => {
    expect(computeRewards(match({ forfeit: true, score: [2, 1] }), 0, { boost: 0 })).toMatchObject({ result: 'loss', xp: 30, coins: 20 });
  });
  it('doubles XP while a boost is active', () => {
    expect(computeRewards(match({ score: [3, 1] }), 0, { boost: 2 })).toMatchObject({ xp: 230, coins: 80, boostUsed: true });
  });
  it('ranks arena players by kills', () => {
    const g = match({ mode: 'arena', queue: 'arena', score: [4, 9, 2, 1] });
    expect(computeRewards(g, 0, { boost: 0 })).toMatchObject({ place: 2, xp: 45 + 4 * 5, coins: 30 + 4 * 3 });
  });
});

describe('applyRewards', () => {
  it('never takes rank points below zero', () => {
    const p = profile({ rp: { solo: 10, duo: 0, squad: 0 } });
    applyRewards(p, { result: 'loss', xp: 30, coins: 20, gems: 0, rpDelta: -18, boostUsed: false }, 'solo');
    expect(p.rp.solo).toBe(0);
  });
  it('levels up with a skill point, and a gem every 10 levels', () => {
    const p = profile({ level: 9, xp: xpNeed(9) - 5 });
    const { levelsGained } = applyRewards(p, { result: 'win', xp: 10, coins: 0, gems: 0, rpDelta: 0, boostUsed: false }, 'blackout');
    expect(levelsGained).toBe(1);
    expect(p).toMatchObject({ level: 10, xp: 5, sp: 1, gems: 1 });
  });
  it('uses up one boosted match', () => {
    const p = profile({ boost: 3 });
    applyRewards(p, { result: 'win', xp: 0, coins: 0, gems: 0, rpDelta: 0, boostUsed: true }, 'blackout');
    expect(p.boost).toBe(2);
  });
});
