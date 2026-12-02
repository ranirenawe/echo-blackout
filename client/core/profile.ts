/**
 * The player profile (level, currency, unlocks, settings), saved in localStorage,
 * and the functions that turn it into in-match stats.
 */
import type { Profile, Stats } from '../../shared/types';
import { GUNS, GUN_ORDER, SKILL_ORDER } from '../../shared/config/arsenal';
import { QUEUES } from '../../shared/config/queues';
import { NODE, TREE, nodeAvailable } from '../../shared/config/skillTree';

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
export const xpNeed = (l: number) => 80 + 40 * (l - 1);
export const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];

/** Combines the gun's base numbers with every owned skill-tree node into final stats. */
export function buildStats(nodes: string[], gunId: string): Stats {
  const g = GUNS[gunId], sum: Record<string, number> = {hp: 0, dmg: 0, rate: 0, speed: 0, range: 0, half: 0, charges: 0, spread: 0, bspeed: 0, flash: 0}, fl: Record<string, boolean> = {};
  for (const id of nodes){ const n = NODE[id]; if (!n) continue; for (const [k, v] of Object.entries(n.fx)) if (typeof v === 'number') sum[k] += v; else fl[k] = !!v; }
  return { speed: 3 * (1 + sum.speed), cd: Math.max(4, Math.round(g.cd * (1 - sum.rate))),
           half: 0.45 * (1 + sum.half), range: 380 * (1 + sum.range), hp: 100 + sum.hp,
           flashR: g.flashR * Math.max(0.2, 1 + sum.flash), flashT: g.flashT, bspeed: g.speed * (1 + sum.bspeed), dmg: g.dmg * (1 + sum.dmg),
           pellets: g.pellets, spread: g.spread * (1 + sum.spread), life: g.life, charges: sum.charges, gun: g.name, gunId,
           nv: fl.nv ? 90 : 0, ghost: !!fl.ghost, startCloak: !!fl.startCloak, startShield: !!fl.startShield, regen: !!fl.regen };
}
// bots copy your real power (picks you've spent, how strong your gun is), not just your level number
export function botLoadout(){
  const nodes: string[] = [];
  for (let i = 0; i < PROFILE.nodes.length; i++){ const av = TREE.filter(n => nodeAvailable(n, nodes)); if (!av.length) break; nodes.push(pick(av).id); }
  const myPrice = GUNS[PROFILE.gun].price;
  const pool = GUN_ORDER.filter(id => Math.abs(GUNS[id].price - myPrice) <= 110);
  return {nodes, gun: pick(pool.length ? pool : [PROFILE.gun]), skill: pick(SKILL_ORDER)};
}
