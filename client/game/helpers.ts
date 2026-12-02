/**
 * Small helpers about entities that need match state.
 */
import { TEAM_P } from '../../shared/config/constants';
import { skinLook } from '../../shared/config/cosmetics';
import { BOT_LOOKS } from '../../shared/config/queues';
import { PROFILE } from '../core/profile';
import type { Actor, Look } from '../../shared/types';
import { G } from './match';

/** Display name used in the kill feed ("your echo #2", "RAVEN"...). */
export const who = (e: Actor) => { const n = e.name || (e.team === TEAM_P ? 'YOU' : 'BOT'); return e.isEcho ? (e.slot === 0 ? `your echo #${e.num}` : `${n}'s echo #${e.num}`) : n; };
/** Outfit to draw an entity in: your equipped skin for you and your echoes, otherwise the slot's look. */
export const lookOf = (e: Actor): Look => e.slot === 0 || (!e.look && e.team === TEAM_P) ? skinLook(PROFILE.skin) : (e.look || BOT_LOOKS[0]);
/** True inside a BLACKOUT BOMB zone, where no light works. */
export const inZone = (x: number, y: number) => G.zones.some(z => Math.hypot(z.x-x, z.y-y) < z.r);
