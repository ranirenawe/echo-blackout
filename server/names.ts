/**
 * Display names: the rule they must follow and generated guest names.
 */
export const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;

/** A basic word filter: rude words, also when written with look-alike digits (sh1t, n4zi). */
const BLOCKED = ['fuck', 'shit', 'bitch', 'cunt', 'nigg', 'fag', 'nazi', 'hitler', 'asshole', 'dick', 'pussy', 'whore', 'slut', 'rape', 'retard', 'kys'];
const LOOKALIKE: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's' };
export function isCleanName(name: string): boolean {
  const plain = name.toLowerCase().replace(/[_\W]/g, '');
  const unleet = plain.replace(/[0-9@$]/g, c => LOOKALIKE[c] ?? c);
  return !BLOCKED.some(w => plain.includes(w) || unleet.includes(w));
}

const WORDS = ['Shadow', 'Ember', 'Raven', 'Viper', 'Ghost', 'Echo', 'Moth', 'Nova', 'Drift', 'Flint', 'Onyx', 'Static', 'Cinder', 'Wraith', 'Lumen', 'Hollow'];

/** `rand` returns a number in [0, 1). Gives names like `Shadow4821`. */
export function guestName(rand: () => number): string {
  return WORDS[Math.floor(rand() * WORDS.length)] + String(Math.floor(rand() * 10000)).padStart(4, '0');
}

/** Postgres "unique_violation". */
export const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === '23505';
