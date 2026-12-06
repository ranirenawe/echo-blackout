/**
 * Adds a finished match's rewards to a player's saved profile, in one transaction.
 * Called by the match rooms (phase 2b); the client never sends rewards itself.
 */
import { applyRewards } from '../shared/progress';
import type { Rewards } from '../shared/sim/rewards';
import type { Profile } from '../shared/types';
import type { Db } from './db';
import { loadProfile, saveProfile } from './profiles';

export async function grantRewards(db: Db, userId: string, r: Rewards, queue: string): Promise<{ profile: Profile; levelsGained: number; gemsGained: number }> {
  return db.tx(async q => {
    const profile = await loadProfile(q, userId, true);
    const out = applyRewards(profile, r, queue);
    await saveProfile(q, userId, profile);
    return { profile, ...out };
  });
}
