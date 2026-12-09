/**
 * The player profile (level, currency, unlocks, settings), saved in localStorage,
 * (Stat building lives in shared/stats.ts.)
 */
import { newProfile } from '../../shared/progress';
import type { Profile } from '../../shared/types';
import { QUEUES } from '../../shared/config/queues';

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
/** 'local': saved in this browser (offline game). 'server': the game server keeps it (online). */
let source: 'local' | 'server' = 'local';
export function setProfileSource(s: 'local' | 'server'){ source = s; }
export const profileIsLocal = () => source === 'local';
export function saveProfile(){ if (source !== 'local') return; try { localStorage.setItem('eb_profile', JSON.stringify(PROFILE)); } catch (e) {} }
export let PROFILE = loadProfile();

export { applyRewards } from '../../shared/progress';
