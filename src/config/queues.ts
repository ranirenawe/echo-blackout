/**
 * Game modes / matchmaking queues, rank tiers and bot/teammate looks.
 */
import type { Look, Queue } from '../types';
export const BOT_LOOKS: Look[] = [
  {suit: '#7d2520', accent: '#ff5a4f', hair: '#1a1a1a', skin: '#d9a47c', hat: 'beanie'},
  {suit: '#8a5414', accent: '#ff9f43', hair: '#2a1d14', skin: '#c98e66', hat: 'cap'},
  {suit: '#6d1f5c', accent: '#ff5ad1', hair: '#111111', skin: '#e0b48c', hat: 'helmet'},
];
export const ARENA_NAMES = ['YOU', 'RAVEN', 'VIPER', 'MOTH'];
export const QUEUES: Record<string, Queue> = {
  blackout: {cat: 'casual', map: 'blackout', size: 1, name: 'BLACKOUT', desc: '1v1 in the dark. Flashlights, echoes, 5 loops. No rank on the line.'},
  arena:    {cat: 'casual', map: 'arena',    size: 1, name: 'ARENA',    desc: 'Lit free-for-all on a big map. 4 players, respawns, first to 10 kills.'},
  solo:     {cat: 'ranked', map: 'blackout', size: 1, name: 'SOLO',     desc: 'Blackout 1v1. Win to climb.'},
  duo:      {cat: 'ranked', map: 'blackout', size: 2, name: 'DUO',      desc: 'Blackout 2v2. Wipe the other team to take the round.'},
  squad:    {cat: 'ranked', map: 'blackout', size: 3, name: 'SQUAD',    desc: 'Blackout 3v3. Shared vision: your team\u2019s lights are yours.'},
};
const TIERS = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Master'];
/** Rank tier for a rank-point total: every 100 RP is a tier, Master is open-ended. */
export const tierOf = (rp: number) => { const i = Math.min(TIERS.length - 1, Math.floor(rp / 100)); return {name: TIERS[i], i, into: i === TIERS.length - 1 ? rp - 500 : rp % 100}; };
export const TIER_COLOR = ['#c48a5a', '#c8d0dc', '#ffcc4d', '#5dd6c9', '#7fb8ff', '#ff6ad5'];
export const ALLY_LOOKS: Look[] = [
  {suit: '#24566e', accent: '#7fd8ff', hair: '#2a1d14', skin: '#c98e66', hat: 'cap'},
  {suit: '#2d4f63', accent: '#9fe6ff', hair: '#111111', skin: '#e0b48c', hat: 'helmet'},
];
export const ALLY_NAMES = ['ACE', 'KIT'], ENEMY_NAMES = ['RAVEN', 'VIPER', 'MOTH'];
