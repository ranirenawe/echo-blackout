import { describe, expect, it } from 'vitest';
import { createRng, pick } from '../shared/rng';

describe('createRng', () => {
  it('gives the same sequence for the same seed', () => {
    const a = createRng(42), b = createRng(42);
    for (let i = 0; i < 100; i++) expect(a()).toBe(b());
  });
  it('gives a different sequence for a different seed', () => {
    expect(createRng(42)()).not.toBe(createRng(43)());
  });
  it('stays in [0, 1)', () => {
    const r = createRng(9);
    for (let i = 0; i < 10_000; i++) { const v = r(); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  });
});

describe('pick', () => {
  it('returns every element roughly evenly', () => {
    const r = createRng(1), counts: Record<string, number> = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 3000; i++) counts[pick(r, ['a', 'b', 'c'])]++;
    for (const k of ['a', 'b', 'c']) expect(counts[k]).toBeGreaterThanOrEqual(800);
  });
});
