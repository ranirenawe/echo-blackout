/**
 * Display names: the rule they must follow and generated guest names.
 */
export const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;

const WORDS = ['Shadow', 'Ember', 'Raven', 'Viper', 'Ghost', 'Echo', 'Moth', 'Nova', 'Drift', 'Flint', 'Onyx', 'Static', 'Cinder', 'Wraith', 'Lumen', 'Hollow'];

/** `rand` returns a number in [0, 1). Gives names like `Shadow4821`. */
export function guestName(rand: () => number): string {
  return WORDS[Math.floor(rand() * WORDS.length)] + String(Math.floor(rand() * 10000)).padStart(4, '0');
}

/** Postgres "unique_violation". */
export const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === '23505';
