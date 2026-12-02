import { describe, expect, it } from 'vitest';
import { GUNS } from '../shared/config/arsenal';
import { UPGRADES } from '../shared/config/items';
import { tierOf } from '../shared/config/queues';
import { NODE, TREE, nodeAvailable, siblingTaken } from '../shared/config/skillTree';
import { buildStats, xpNeed } from '../client/core/profile';

describe('skill tree data', () => {
  it('has unique ids and every parent exists', () => {
    expect(new Set(TREE.map(n => n.id)).size).toBe(TREE.length);
    for (const n of TREE) if (n.p) expect(NODE[n.p], `${n.id} -> ${n.p}`).toBeDefined();
    expect(TREE.filter(n => n.p === null)).toHaveLength(1);
  });
  it('forks into exactly two sides below each branch root', () => {
    for (const root of TREE.filter(n => n.p === 'core')) {
      expect(TREE.filter(n => n.p === root.id), root.id).toHaveLength(2);
    }
  });
});

describe('nodeAvailable', () => {
  it('starts with only the root available', () => {
    expect(TREE.filter(n => nodeAvailable(n, [])).map(n => n.id)).toEqual(['core']);
  });
  it('needs the parent first', () => {
    expect(nodeAvailable(NODE.g1, [])).toBe(false);
    expect(nodeAvailable(NODE.g1, ['core'])).toBe(true);
  });
  it('locks the other side of a fork once one side is taken', () => {
    const owned = ['core', 'g1', 'g2a'];
    expect(siblingTaken(NODE.g2b, owned)).toBe(true);
    expect(nodeAvailable(NODE.g2b, owned)).toBe(false);
    expect(nodeAvailable(NODE.g3a, owned)).toBe(true);
  });
  it('never offers a node twice', () => {
    expect(nodeAvailable(NODE.core, ['core'])).toBe(false);
  });
});

describe('buildStats', () => {
  it('uses the gun numbers when no nodes are owned', () => {
    const s = buildStats([], 'rifle'), g = GUNS.rifle;
    expect(s).toMatchObject({ hp: 100, cd: g.cd, dmg: g.dmg, pellets: g.pellets, flashR: g.flashR, gunId: 'rifle', ghost: false });
  });
  it('adds node effects together', () => {
    const s = buildStats(['core', 'g1', 'g2b'], 'pistol');     // +10 hp, +8% and +12% damage
    expect(s.hp).toBe(110);
    expect(s.dmg).toBeCloseTo(GUNS.pistol.dmg * 1.2);
    expect(s.spread).toBeCloseTo(GUNS.pistol.spread * 0.5);
  });
  it('turns boolean nodes into flags', () => {
    const s = buildStats(['core', 's1', 's2b'], 'pistol');
    expect(s.ghost).toBe(true);
    expect(s.nv).toBe(0);
  });
  it('never lets the fire-rate cooldown drop below 4 ticks', () => {
    const s = buildStats(['core', 'g1', 'g2a', 'g3a', 'g4a'], 'smg');
    expect(s.cd).toBeGreaterThanOrEqual(4);
  });
  it('ignores unknown node ids from old saves', () => {
    expect(buildStats(['nope'], 'pistol')).toEqual(buildStats([], 'pistol'));
  });
});

describe('round upgrades', () => {
  it('cap fire rate and beam width', () => {
    const s = buildStats([], 'smg');
    for (let i = 0; i < 20; i++) {
      UPGRADES.find(u => u.id === 'rapid')!.apply!(s);
      UPGRADES.find(u => u.id === 'wide')!.apply!(s);
    }
    expect(s.cd).toBe(4);
    expect(s.half).toBeCloseTo(1.3);
  });
});

describe('levels and ranks', () => {
  it('needs 40 more XP each level', () => {
    expect(xpNeed(1)).toBe(80);
    expect(xpNeed(2)).toBe(120);
    expect(xpNeed(10)).toBe(440);
  });
  it('maps rank points to tiers, with Master open-ended', () => {
    expect(tierOf(0)).toEqual({ name: 'Bronze', i: 0, into: 0 });
    expect(tierOf(99).name).toBe('Bronze');
    expect(tierOf(100)).toMatchObject({ name: 'Silver', into: 0 });
    expect(tierOf(250)).toMatchObject({ name: 'Gold', into: 50 });
    expect(tierOf(500)).toMatchObject({ name: 'Master', into: 0 });
    expect(tierOf(1234)).toMatchObject({ name: 'Master', into: 734 });
  });
});
