import { describe, expect, it } from 'vitest';
import { applyAction, applyRewards, newProfile } from '../shared/progress';
import type { Rewards } from '../shared/sim/rewards';
import { xpNeed } from '../shared/stats';

const fresh = (over: Partial<ReturnType<typeof newProfile>> = {}) => Object.assign(newProfile(), over);
const rewards = (xp: number): Rewards => ({ result: 'win', xp, coins: 0, gems: 0, rpDelta: 0, boostUsed: false });

describe('applyAction', () => {
  it('buys and equips a gun when the coins are there', () => {
    const p = fresh({ coins: 180 });
    expect(applyAction(p, { act: 'buy', id: 'silenced' })).toEqual({ ok: true });
    expect(p.coins).toBe(0);
    expect(p.guns).toContain('silenced');
    expect(p.gun).toBe('silenced');
  });

  it('refuses a purchase one coin short and leaves the profile untouched', () => {
    const p = fresh({ coins: 179 }), before = structuredClone(p);
    expect(applyAction(p, { act: 'buy', id: 'silenced' })).toEqual({ ok: false, error: 'cannot' });
    expect(p).toEqual(before);
  });

  it('rejects ids that do not exist', () => {
    const p = fresh({ coins: 9999, gems: 99, sp: 5 });
    expect(applyAction(p, { act: 'buy', id: 'nope' })).toEqual({ ok: false, error: 'unknown' });
    expect(applyAction(p, { act: 'gems', id: '99' })).toEqual({ ok: false, error: 'unknown' });
    expect(applyAction(p, { act: 'node', id: 'zzz' })).toEqual({ ok: false, error: 'unknown' });
    expect(applyAction(p, { act: 'skin', id: 'nope' })).toEqual({ ok: false, error: 'unknown' });
    expect(applyAction(p, { act: 'trail', id: 'nope' })).toEqual({ ok: false, error: 'unknown' });
    expect(applyAction(p, { act: 'buyskill', id: 'nope' })).toEqual({ ok: false, error: 'unknown' });
  });

  it('follows the skill tree: parent first, fork sides exclude each other', () => {
    const p = fresh({ sp: 1, nodes: ['core'] });
    expect(applyAction(p, { act: 'node', id: 'g1' })).toEqual({ ok: true });
    expect(p.sp).toBe(0);
    p.sp = 1;
    expect(applyAction(p, { act: 'node', id: 'g2a' })).toEqual({ ok: true });
    p.sp = 1;
    expect(applyAction(p, { act: 'node', id: 'g2b' })).toEqual({ ok: false, error: 'cannot' });
    expect(p.sp).toBe(1);
  });

  it('needs a skill point to pick a node', () => {
    const p = fresh({ sp: 0 });
    expect(applyAction(p, { act: 'node', id: 'core' })).toEqual({ ok: false, error: 'cannot' });
  });

  it('resets the tree for 50 gems and refunds the points', () => {
    const p = fresh({ gems: 50, sp: 0, nodes: ['core', 'g1'] });
    expect(applyAction(p, { act: 'reset', id: '' })).toEqual({ ok: true });
    expect(p).toMatchObject({ gems: 0, sp: 2, nodes: [] });
    const q = fresh({ gems: 49, nodes: ['core'] });
    expect(applyAction(q, { act: 'reset', id: '' })).toEqual({ ok: false, error: 'cannot' });
  });

  it('only equips things you own', () => {
    const p = fresh();
    expect(applyAction(p, { act: 'gun', id: 'smg' })).toEqual({ ok: false, error: 'cannot' });
    expect(applyAction(p, { act: 'skill', id: 'dash' })).toEqual({ ok: true });
    expect(applyAction(p, { act: 'equip', id: 'gold' })).toEqual({ ok: false, error: 'cannot' });
    expect(applyAction(p, { act: 'eqtrail', id: 'frost' })).toEqual({ ok: false, error: 'cannot' });
    expect(p.gun).toBe('pistol');
  });

  it('pays gems for skins and trails that cost gems', () => {
    const p = fresh({ gems: 6 });
    expect(applyAction(p, { act: 'trail', id: 'stardust' })).toEqual({ ok: true });
    expect(p).toMatchObject({ gems: 0, trail: 'stardust' });
  });

  it('buys an XP boost with gems', () => {
    const p = fresh({ gems: 3 });
    expect(applyAction(p, { act: 'boost', id: 'xp' })).toEqual({ ok: true });
    expect(p).toMatchObject({ boost: 3, gems: 0 });
  });

  it('trades coins for a gem pack', () => {
    const p = fresh({ coins: 150 });
    expect(applyAction(p, { act: 'gems', id: '0' })).toEqual({ ok: true });
    expect(p).toMatchObject({ coins: 0, gems: 1 });
  });
});

describe('applyRewards', () => {
  it('handles several level-ups at once, with the level-10 gem', () => {
    const p = fresh({ level: 9, xp: 0, sp: 0 });
    const r = applyRewards(p, rewards(xpNeed(9) + xpNeed(10)), 'blackout');
    expect(r).toEqual({ levelsGained: 2, gemsGained: 1 });
    expect(p).toMatchObject({ level: 11, sp: 2, gems: 1, xp: 0 });
  });
});
