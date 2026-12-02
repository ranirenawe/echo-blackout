/**
 * Shared bits for the menu pages.
 */
import { PROFILE } from '../core/profile';
import type { Currency } from '../../shared/types';

export const price = (n: number, cur: Currency) => cur === 'gems' ? `${n} gems` : `${n}c`;
export const canPay = (n: number, cur: Currency) => (cur === 'gems' ? PROFILE.gems : PROFILE.coins) >= n;
export function pay(n: number, cur: Currency){ if (cur === 'gems') PROFILE.gems -= n; else PROFILE.coins -= n; }

export const SKILL_ICON: Record<string, string> = {dash: '»', phase: '⟟', rewind: '⟲', decoy: '◐', blackout: '●', barrier: '▮'};
