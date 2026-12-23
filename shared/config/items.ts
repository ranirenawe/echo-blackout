/**
 * Shop currency packs, round upgrades (picked between loops) and map drops.
 */
import type { DropDef, Upgrade } from '../types';
export const GEM_PACKS = [{gems: 1, coins: 150}, {gems: 10, coins: 1300}];
export const BOOST = {gems: 3, matches: 3};

/** What tiers I to IV of each card give. Every pick of the same card is worth more than the last. */
const by = (steps: number[], tier = 1) => steps[Math.min(steps.length, Math.max(1, tier)) - 1];
export const UPGRADES: Upgrade[] = [
  {id: 'echo',     name: 'ECHO',       desc: 'Your last run comes back every loop and fights beside you.'},
  {id: 'rapid',    name: 'Rapid fire', desc: 'Faster shooting',         apply: (s, t) => s.cd = Math.max(4, Math.round(s.cd * by([0.75, 0.73, 0.71, 0.68], t)))},
  {id: 'wide',     name: 'Wide beam',  desc: 'Wider flashlight',        apply: (s, t) => s.half = Math.min(1.3, s.half * by([1.3, 1.32, 1.35, 1.4], t))},
  {id: 'long',     name: 'Long beam',  desc: 'Longer flashlight',       apply: (s, t) => s.range *= by([1.25, 1.27, 1.3, 1.35], t)},
  {id: 'armor',    name: 'Armor',      desc: 'More health',             apply: (s, t) => s.hp += by([25, 30, 35, 45], t)},
  {id: 'swift',    name: 'Swift',      desc: 'Faster movement',         apply: (s, t) => s.speed *= by([1.15, 1.16, 1.17, 1.2], t)},
  {id: 'silencer', name: 'Silencer',   desc: 'Smaller muzzle flash',    apply: (s, t) => s.flashR *= by([0.5, 0.45, 0.4, 0.3], t)},
  {id: 'velocity', name: 'Velocity',   desc: 'Faster bullets',          apply: (s, t) => s.bspeed *= by([1.3, 1.32, 1.35, 1.4], t)},
];

export const DROPS: DropDef[] = [
  {id: 'flare',  name: 'FLARE',     tag: 'FL', color: '#ffe066'},
  {id: 'multi',  name: 'MULTISHOT', tag: '+1', color: '#ff9f43'},
  {id: 'shield', name: 'SHIELD',    tag: 'SH', color: '#e8ecf2'},
  {id: 'speed',  name: 'SPEED',     tag: '>>', color: '#5dffa0'},
  {id: 'cloak',  name: 'CLOAK',     tag: 'CL', color: '#b98cff'},
  {id: 'stasis', name: 'STASIS',    tag: '||', color: '#7fd8ff'},
];
export const FX_TICKS: Record<string, number> = {flare: 120, multi: 480, speed: 300, cloak: 240, stasis: 240};
