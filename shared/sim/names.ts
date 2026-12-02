/**
 * How actors are named in the kill feed and popups.
 */
import { TEAM_P } from '../config/constants';
import type { Actor } from '../types';

/** "your echo #2", "RAVEN's echo #1", "RAVEN"... */
export const who = (e: Actor) => { const n = e.name || (e.team === TEAM_P ? 'YOU' : 'BOT'); return e.isEcho ? (e.slot === 0 ? `your echo #${e.num}` : `${n}'s echo #${e.num}`) : n; };
