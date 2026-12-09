/**
 * Seeded random numbers. The simulation never uses the global random function: every match owns
 * an Rng, so a match can be replayed exactly and many matches can run side by side.
 */
export type Rng = () => number;

/** mulberry32: small, fast, good enough for games. Returns values in [0, 1). */
export function createRng(seed: number): Rng {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/** A random element of a non-empty array. */
/** A shuffled copy (Fisher–Yates). Always draws exactly length − 1 numbers, unlike sort with a
 *  random comparator, whose number of draws depends on the JS engine's sort algorithm. */
export function shuffle<T>(rng: Rng, arr: readonly T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export const pick = <T>(rng: Rng, arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)];
