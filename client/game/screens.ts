/**
 * Text for the match screens, shared by offline and online play (no DOM here).
 */
import type { Rewards } from '../../shared/sim/rewards';

const ordinal = (n: number) => n + (['th', 'st', 'nd', 'rd'][n] || 'th');

/** The end screen's title (HTML). */
export function endTitle(r: Rewards, mode: string, forfeit: boolean): string {
  if (forfeit) return '<span class="b">Surrendered</span>';
  if (mode === 'arena') return r.place === 1 ? '<span class="a">1st place</span>' : `<span class="b">${ordinal(r.place ?? 4)} place</span>`;
  return r.result === 'win' ? '<span class="a">Victory</span>' : r.result === 'draw' ? 'Draw' : '<span class="b">Defeat</span>';
}

/** The pick screen's timer line, `elapsed` ms after the server said `msLeft`. */
export function pickCountdown(msLeft: number, elapsed: number): string {
  const s = Math.ceil((msLeft - elapsed) / 1000);
  return s > 0 ? `${s} s left to pick` : 'Picking a card for you…';
}

/** How long to wait for the server's result before showing a plain "match over" screen. */
export const END_WAIT_MS = 3000;

/**
 * True when the match is over (or was gone when we reconnected) but the result never came.
 * `overSince` / `rejoinedWithoutMatchSince` are the times those started, or null.
 */
export function needFallbackEnd(o: { now: number; endShown: boolean; overSince: number | null; rejoinedWithoutMatchSince: number | null }): boolean {
  if (o.endShown) return false;
  const waited = (t: number | null) => t !== null && o.now - t > END_WAIT_MS;
  return waited(o.overSince) || waited(o.rejoinedWithoutMatchSince);
}
