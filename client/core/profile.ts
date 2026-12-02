/**
 * The player profile (level, currency, unlocks, settings), saved in localStorage,
 * (Stat building lives in shared/stats.ts.)
 */
import type { Rewards } from '../../shared/sim/rewards';
import { xpNeed } from '../../shared/stats';
import type { Profile, RankedQueue } from '../../shared/types';
import { QUEUES } from '../../shared/config/queues';

const newProfile = (): Profile => ({xp: 0, level: 1, coins: 0, gems: 0, sp: 0, nodes: [], guns: ['pistol'], gun: 'pistol', skill: 'dash', skillsOwned: ['dash'],
                           skins: ['cyan'], skin: 'cyan', boost: 0, mode: 'blackout', trails: ['none'], trail: 'none', vol: 0.7, sfxVol: 0.9, ambVol: 0.7, sens: 1, shake: true, muted: false, cat: 'casual', queue: 'blackout', rp: {solo: 0, duo: 0, squad: 0}});
function loadProfile(): Profile {
  try {
    const p = JSON.parse(localStorage.getItem('eb_profile') || 'null');
    if (p && p.level){
      const out = Object.assign(newProfile(), p);
      if (!out.skillsOwned.includes(out.skill)) out.skill = 'dash';
      if (!QUEUES[out.queue]) out.queue = 'blackout';
      out.rp = Object.assign({solo: 0, duo: 0, squad: 0}, p.rp || {});   // skills now have to be bought
      if (!Array.isArray(p.nodes)){ out.nodes = []; out.sp = p.level - 1; delete out.tree; }   // old save: refund points
      return out;
    }
  } catch (e) {}
  return newProfile();
}
export function saveProfile(){ try { localStorage.setItem('eb_profile', JSON.stringify(PROFILE)); } catch (e) {} }
export let PROFILE = loadProfile();

/** Adds a match's rewards to a profile: XP with level-ups (+1 skill point each, +1 gem every 10 levels), coins, rank points. */
export function applyRewards(profile: Profile, r: Rewards, queue: string): { levelsGained: number; gemsGained: number } {
  if (r.boostUsed) profile.boost = Math.max(0, profile.boost - 1);
  profile.xp += r.xp; profile.coins += r.coins; profile.gems += r.gems;
  if (queue in profile.rp) profile.rp[queue as RankedQueue] = Math.max(0, profile.rp[queue as RankedQueue] + r.rpDelta);
  let levelsGained = 0, gemsGained = 0;
  while (profile.xp >= xpNeed(profile.level)){
    profile.xp -= xpNeed(profile.level); profile.level++; profile.sp++; levelsGained++;
    if (profile.level % 10 === 0){ profile.gems++; gemsGained++; }
  }
  return { levelsGained, gemsGained };
}
