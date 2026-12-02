/**
 * Guns and skills: base numbers and shop prices.
 */
import type { Gun, Skill } from '../types';
export const GUNS: Record<string, Gun> = {
  pistol:   {name: 'Pistol',          price: 0,   cd: 22, dmg: 34, speed: 11, life: 50, spread: 0.03, pellets: 1, flashR: 110, flashT: 8,  desc: 'Starter gun. Slow and weak.'},
  silenced: {name: 'Silenced pistol', price: 180, cd: 18, dmg: 30, speed: 12, life: 50, spread: 0.03, pellets: 1, flashR: 35,  flashT: 4,  desc: 'Tiny muzzle flash. Stay hidden.'},
  smg:      {name: 'SMG',             price: 150, cd: 6,  dmg: 13, speed: 12, life: 42, spread: 0.14, pellets: 1, flashR: 110, flashT: 6,  desc: 'Sprays fast, not accurate.'},
  shotgun:  {name: 'Shotgun',         price: 220, cd: 42, dmg: 17, speed: 11, life: 22, spread: 0.32, pellets: 6, flashR: 130, flashT: 9,  desc: 'Deadly up close, useless far.'},
  rifle:    {name: 'Rifle',           price: 260, cd: 12, dmg: 24, speed: 14, life: 60, spread: 0.035,pellets: 1, flashR: 120, flashT: 7,  desc: 'Solid all-rounder.'},
  sniper:   {name: 'Sniper',          price: 380, cd: 62, dmg: 80, speed: 22, life: 70, spread: 0,    pellets: 1, flashR: 230, flashT: 12, desc: 'Huge damage. Huge flash.'},
};
export const GUN_ORDER = ['pistol', 'silenced', 'smg', 'shotgun', 'rifle', 'sniper'];

export const SKILLS: Record<string, Skill> = {
  dash:     {name: 'DASH',          price: 0,   charges: 3, regen: 360, desc: 'Quick burst where you move. Recharges.'},
  phase:    {name: 'PHASE',         price: 200, charges: 3, desc: 'Walk through walls for 0.7s.'},
  rewind:   {name: 'REWIND',        price: 250, charges: 2, desc: 'Jump back to where you were 3s ago.'},
  decoy:    {name: 'DECOY',         price: 200, charges: 2, desc: 'A fake you with a lit flashlight walks forward.'},
  blackout: {name: 'BLACKOUT BOMB', price: 300, charges: 2, desc: 'Thrown at the cursor: no light works there for 4s.'},
  barrier:  {name: 'BARRIER',       price: 250, charges: 2, desc: 'A wall in front of you for 6s. Blocks bullets & light.'},
};
export const SKILL_ORDER = ['dash', 'phase', 'rewind', 'decoy', 'blackout', 'barrier'];
/** Barrel length per gun in pixels (where the muzzle flash appears). */
export const GUN_LEN: Record<string, number> = {pistol: 9, silenced: 15, smg: 13, shotgun: 17, rifle: 19, sniper: 26};
