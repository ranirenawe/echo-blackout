/**
 * Shop currency packs, round upgrades (picked between loops) and map drops.
 */
import type { DropDef, Upgrade } from '../types';
export const GEM_PACKS = [{gems: 1, coins: 150}, {gems: 10, coins: 1300}];
export const BOOST = {gems: 3, matches: 3};

export const UPGRADES: Upgrade[] = [
  {id: 'echo',     name: 'ECHO',       desc: 'Your last run comes back as an echo every loop, with 33% of your HP and damage. When its replay ends, it fights on as an AI teammate. Max 3 per match.'},
  {id: 'rapid',    name: 'Rapid fire', desc: 'Fire rate +25%',          apply: s => s.cd = Math.max(4, Math.round(s.cd * 0.75))},
  {id: 'wide',     name: 'Wide beam',  desc: 'Flashlight angle +30%',   apply: s => s.half = Math.min(1.3, s.half * 1.3)},
  {id: 'long',     name: 'Long beam',  desc: 'Flashlight range +25%',   apply: s => s.range *= 1.25},
  {id: 'armor',    name: 'Armor',      desc: '+25 max HP',              apply: s => s.hp += 25},
  {id: 'swift',    name: 'Swift',      desc: 'Move speed +15%',         apply: s => s.speed *= 1.15},
  {id: 'silencer', name: 'Silencer',   desc: 'Your muzzle flash is 50% smaller', apply: s => s.flashR *= 0.5},
  {id: 'velocity', name: 'Velocity',   desc: 'Bullet speed +30%',       apply: s => s.bspeed *= 1.3},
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
