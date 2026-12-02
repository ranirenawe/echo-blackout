/**
 * Which outfit to draw an actor in.
 */
import { TEAM_P } from '../../shared/config/constants';
import { skinLook } from '../../shared/config/cosmetics';
import { BOT_LOOKS } from '../../shared/config/queues';
import type { Actor, Look } from '../../shared/types';
import { PROFILE } from '../core/profile';

/** Your equipped skin for you and your echoes, otherwise the slot's look. */
export const lookOf = (e: Actor): Look => e.slot === 0 || (!e.look && e.team === TEAM_P) ? skinLook(PROFILE.skin) : (e.look || BOT_LOOKS[0]);
