/**
 * What happened during a tick. The simulation never draws or plays sounds itself;
 * it reports events, and each client turns them into sound, particles and popups.
 * (On the server, the same events are sent to players over the network.)
 * Actors are referred to by their numeric id.
 */
import type { Game } from './types';

export type HitKind =
  | 'flesh'      // normal damage
  | 'shield'     // a shield charge absorbed it
  | 'protected'  // arena spawn protection
  | 'echo'       // an echo took the bullet
  | 'late';      // the round was already decided, no damage

export type SimEvent =
  | { type: 'shot'; tick: number; by: number; x: number; y: number; ang: number; gun: string; echo: boolean }
  | { type: 'step'; tick: number; by: number; x: number; y: number; echo: boolean }
  | { type: 'wallHit'; tick: number; x: number; y: number; ang: number }
  | { type: 'hit'; tick: number; target: number; by: number; x: number; y: number; ex: number; ey: number; ang: number; kind: HitKind }
  | { type: 'kill'; tick: number; victim: number; killer: number; x: number; y: number; vx: number; vy: number }
  | { type: 'echoDown'; tick: number; target: number; x: number; y: number }
  | { type: 'decoyPop'; tick: number; target: number; x: number; y: number }
  | { type: 'skill'; tick: number; by: number; skill: string; x: number; y: number; tx?: number; ty?: number }
  | { type: 'dropSpawn'; tick: number; drop: string; x: number; y: number }
  | { type: 'dropPick'; tick: number; drop: string; by: number; x: number; y: number }
  | { type: 'respawn'; tick: number; by: number; x: number; y: number }
  | { type: 'pickPhase'; tick: number }
  | { type: 'loopStart'; tick: number; loop: number }
  | { type: 'rewind'; tick: number }
  | { type: 'matchEnd'; tick: number };

/** Distributes Omit over each member of a union (plain Omit would merge them). */
type WithoutTick<E> = E extends unknown ? Omit<E, 'tick'> : never;

/** Records an event for this tick. */
export function emit(g: Game, e: WithoutTick<SimEvent>){ g.events.push({ ...e, tick: g.tick } as SimEvent); }

/** A new actor id, unique within the match. */
export const nextId = (g: Game) => ++g.nextId;
