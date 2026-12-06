/**
 * Progress rules: what a player may buy, equip and pick in the skill tree, and
 * how match rewards are added. Pure functions, used by the offline client and
 * by the server, so both apply exactly the same rules.
 */
import { GUNS, SKILLS } from './config/arsenal';
import { SKINS, TRAILS } from './config/cosmetics';
import { BOOST, GEM_PACKS } from './config/items';
import { NODE, RESET_GEMS, nodeAvailable } from './config/skillTree';
import type { Rewards } from './sim/rewards';
import { xpNeed } from './stats';
import type { Currency, Profile, RankedQueue } from './types';

export type ProgressAct = 'buy' | 'buyskill' | 'skin' | 'trail' | 'gems' | 'boost' | 'gun' | 'skill' | 'equip' | 'eqtrail' | 'node' | 'reset';
export const PROGRESS_ACTS: readonly ProgressAct[] = ['buy', 'buyskill', 'skin', 'trail', 'gems', 'boost', 'gun', 'skill', 'equip', 'eqtrail', 'node', 'reset'];
export interface ProgressAction { act: ProgressAct; id: string }
export type ActionResult = { ok: true } | { ok: false; error: 'unknown' | 'cannot' };

export const newProfile = (): Profile => ({xp: 0, level: 1, coins: 0, gems: 0, sp: 0, nodes: [], guns: ['pistol'], gun: 'pistol', skill: 'dash', skillsOwned: ['dash'],
  skins: ['cyan'], skin: 'cyan', boost: 0, mode: 'blackout', trails: ['none'], trail: 'none', vol: 0.7, sfxVol: 0.9, ambVol: 0.7, sens: 1, shake: true, muted: false,
  cat: 'casual', queue: 'blackout', rp: {solo: 0, duo: 0, squad: 0}});

const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const canPay = (p: Profile, n: number, cur: Currency) => (cur === 'gems' ? p.gems : p.coins) >= n;
const pay = (p: Profile, n: number, cur: Currency) => { if (cur === 'gems') p.gems -= n; else p.coins -= n; };

const OK: ActionResult = { ok: true }, UNKNOWN: ActionResult = { ok: false, error: 'unknown' }, CANNOT: ActionResult = { ok: false, error: 'cannot' };

/** Applies one shop / loadout / skill-tree action. Changes `p` only when the result is ok. */
export function applyAction(p: Profile, a: ProgressAction): ActionResult {
  const { act, id } = a;
  /** Buys an item the player doesn't own yet, then runs `take`. */
  const purchase = (owned: boolean, price: number, cur: Currency, take: () => void): ActionResult => {
    if (owned || !canPay(p, price, cur)) return CANNOT;
    pay(p, price, cur); take(); return OK;
  };
  switch (act){
    case 'buy':
      if (!has(GUNS, id)) return UNKNOWN;
      return purchase(p.guns.includes(id), GUNS[id].price, 'coins', () => { p.guns.push(id); p.gun = id; });
    case 'buyskill':
      if (!has(SKILLS, id)) return UNKNOWN;
      return purchase(p.skillsOwned.includes(id), SKILLS[id].price, 'coins', () => { p.skillsOwned.push(id); p.skill = id; });
    case 'skin': {
      const k = SKINS.find(x => x.id === id); if (!k) return UNKNOWN;
      return purchase(p.skins.includes(id), k.price, k.cur, () => { p.skins.push(id); p.skin = id; });
    }
    case 'trail': {
      const t = TRAILS.find(x => x.id === id); if (!t) return UNKNOWN;
      return purchase(p.trails.includes(id), t.price, t.cur, () => { p.trails.push(id); p.trail = id; });
    }
    case 'gems': {
      const g = /^\d+$/.test(id) ? GEM_PACKS[+id] : undefined; if (!g) return UNKNOWN;
      return purchase(false, g.coins, 'coins', () => { p.gems += g.gems; });
    }
    case 'boost':
      return purchase(false, BOOST.gems, 'gems', () => { p.boost += BOOST.matches; });
    case 'gun':
      if (!has(GUNS, id)) return UNKNOWN;
      if (!p.guns.includes(id)) return CANNOT;
      p.gun = id; return OK;
    case 'skill':
      if (!has(SKILLS, id)) return UNKNOWN;
      if (!p.skillsOwned.includes(id)) return CANNOT;
      p.skill = id; return OK;
    case 'equip':
      if (!SKINS.some(x => x.id === id)) return UNKNOWN;
      if (!p.skins.includes(id)) return CANNOT;
      p.skin = id; return OK;
    case 'eqtrail':
      if (!TRAILS.some(x => x.id === id)) return UNKNOWN;
      if (!p.trails.includes(id)) return CANNOT;
      p.trail = id; return OK;
    case 'node': {
      if (!has(NODE, id)) return UNKNOWN;
      if (p.sp <= 0 || !nodeAvailable(NODE[id], p.nodes)) return CANNOT;
      p.sp--; p.nodes.push(id); return OK;
    }
    case 'reset':
      if (p.gems < RESET_GEMS || !p.nodes.length) return CANNOT;
      p.gems -= RESET_GEMS; p.sp += p.nodes.length; p.nodes = []; return OK;
    default:
      return UNKNOWN;
  }
}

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
