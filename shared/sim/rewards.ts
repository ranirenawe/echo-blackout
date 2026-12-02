/**
 * What a player earns from a finished match. Pure: the browser (offline) or the
 * server (online) applies the result to the player's profile.
 */
import type { Game } from '../types';

export interface Rewards {
  result: 'win' | 'loss' | 'draw';
  /** Arena only: 1st to 4th by kills. */
  place?: number;
  xp: number; coins: number;
  /** Gems straight from the match (none today; level-up gems are added when applying). */
  gems: number;
  /** Rank points to add (ranked queues only; may be negative). */
  rpDelta: number;
  boostUsed: boolean;
}

/** Rewards for the player in `slot`. `boost` is how many boosted matches they have left. */
export function computeRewards(g: Game, slot: number, ctx: { boost: number }): Rewards {
  const ff = !!g.forfeit, sc = g.score, team = g.slots[slot].team;
  let r: Rewards;
  if (g.mode === 'arena'){
    const mine = sc[team], place = ff ? sc.length : 1 + sc.filter((k, i) => i !== team && k > mine).length;
    r = { result: place === 1 ? 'win' : 'loss', place, xp: [70, 45, 30, 30][place - 1] + (ff ? 0 : mine * 5),
          coins: [50, 30, 20, 20][place - 1] + (ff ? 0 : mine * 3), gems: 0, rpDelta: 0, boostUsed: false };
  } else {
    const p = sc[team], b = sc[1 - team], win = !ff && p > b, draw = !ff && p === b;
    r = { result: win ? 'win' : draw ? 'draw' : 'loss', xp: (win ? 70 : draw ? 45 : 30) + (ff ? 0 : p * 15),
          coins: (win ? 50 : draw ? 30 : 20) + (ff ? 0 : p * 10), gems: 0, rpDelta: g.ranked ? (win ? 25 : draw ? 0 : -18) : 0, boostUsed: false };
  }
  if (ctx.boost > 0){ r.xp *= 2; r.boostUsed = true; }
  return r;
}
