/**
 * Public matchmaking: one queue per mode. A match starts as soon as it is full,
 * or 15 s after the first player in it joined, with bots in the empty slots.
 * Ranked queues match players within one tier of each other at first, and any
 * tier once the oldest player has waited 7.5 s.
 */
import { QUEUES, tierOf } from '../../shared/config/queues';
import type { ServerMsg } from '../../shared/net/protocol';
import type { Profile, RankedQueue } from '../../shared/types';
import type { Clock } from './clock';
import type { Seat } from './room';

export const FILL_MS = 15_000, WIDEN_MS = 7_500, POLL_MS = 250;

export interface QueuedPlayer { userId: string; name: string; profile: Profile; send(m: ServerMsg): void }
interface Entry { p: QueuedPlayer; queue: string; since: number }

/** Total seats in a match of this queue. */
const capacity = (queue: string) => QUEUES[queue].map === 'arena' ? 4 : QUEUES[queue].size * 2;

/** Slots for the first n humans: alternating teams in team modes (team 0 holds slots 0..size-1), in order in the arena. */
export function assignSlots(queue: string, n: number): number[] {
  const Q = QUEUES[queue];
  if (Q.map === 'arena') return Array.from({ length: n }, (_, i) => i);
  return Array.from({ length: n }, (_, i) => (i % 2 === 0 ? 0 : Q.size) + Math.floor(i / 2));
}

export class Matchmaker {
  private entries: Entry[] = [];
  private stopPoll: () => void;

  constructor(private opts: { clock: Clock; startRoom(queue: string, seats: Seat[]): void }){
    this.stopPoll = opts.clock.every(POLL_MS, () => this.match());
  }

  join(p: QueuedPlayer, queue: string){
    if (!Object.prototype.hasOwnProperty.call(QUEUES, queue)){ safeSend(p, { t: 'error', code: 'bad_queue' }); return; }
    this.leave(p.userId);
    this.entries.push({ p, queue, since: this.opts.clock.now() });
    safeSend(p, { t: 'queued', queue, since: 0 });
    this.match();
  }
  leave(userId: string){ this.entries = this.entries.filter(e => e.p.userId !== userId); }
  queueOf(userId: string){ return this.entries.find(e => e.p.userId === userId)?.queue ?? null; }
  stop(){ this.stopPoll(); }

  /** Starts every match that can start now. */
  private match(){
    const now = this.opts.clock.now();
    for (const queue of Object.keys(QUEUES)){
      for (;;){
        const waiting = this.entries.filter(e => e.queue === queue);
        if (!waiting.length) break;
        const oldest = waiting[0], waited = now - oldest.since, cap = capacity(queue);
        const ranked = QUEUES[queue].cat === 'ranked';
        const tier = (e: Entry) => tierOf(e.p.profile.rp[queue as RankedQueue] ?? 0).i;
        const fits = (e: Entry) => !ranked || waited >= WIDEN_MS || Math.abs(tier(e) - tier(oldest)) <= 1;
        const group = [oldest, ...waiting.slice(1).filter(fits)].slice(0, cap);
        if (group.length < cap && waited < FILL_MS) break;
        this.entries = this.entries.filter(e => !group.includes(e));
        const slots = assignSlots(queue, group.length);
        try { this.opts.startRoom(queue, group.map((e, i) => ({ userId: e.p.userId, name: e.p.name, profile: e.p.profile, send: m => e.p.send(m), slot: slots[i] }))); }
        catch (err){ console.error(`matchmaker: could not start a ${queue} match`, err); }
      }
    }
  }
}

function safeSend(p: QueuedPlayer, m: ServerMsg){ try { p.send(m); } catch { /* socket already gone */ } }
