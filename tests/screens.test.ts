import { describe, expect, it } from 'vitest';
import { endTitle, pickCountdown } from '../client/game/screens';
import type { Rewards } from '../shared/sim/rewards';

const r = (o: Partial<Rewards>): Rewards => ({ result: 'win', xp: 0, coins: 0, gems: 0, rpDelta: 0, boostUsed: false, ...o });

describe('endTitle', () => {
  it('names the result like the offline game does', () => {
    expect(endTitle(r({ result: 'win' }), 'blackout', false)).toBe('<span class="a">Victory</span>');
    expect(endTitle(r({ result: 'loss' }), 'blackout', false)).toBe('<span class="b">Defeat</span>');
    expect(endTitle(r({ result: 'draw' }), 'blackout', false)).toBe('Draw');
    expect(endTitle(r({ result: 'loss' }), 'blackout', true)).toBe('<span class="b">Surrendered</span>');
    expect(endTitle(r({ result: 'win', place: 1 }), 'arena', false)).toBe('<span class="a">1st place</span>');
    expect(endTitle(r({ result: 'loss', place: 3 }), 'arena', false)).toBe('<span class="b">3rd place</span>');
  });
});

describe('pickCountdown', () => {
  it('counts down whole seconds and stops at zero', () => {
    expect(pickCountdown(10_000, 0)).toBe('10 s left to pick');
    expect(pickCountdown(10_000, 1_200)).toBe('9 s left to pick');
    expect(pickCountdown(10_000, 9_990)).toBe('1 s left to pick');
    expect(pickCountdown(10_000, 12_000)).toBe('Picking a card for you…');
  });
});
