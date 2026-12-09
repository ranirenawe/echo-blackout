/**
 * One online match. Runs the shared simulation at 60 ticks a second, applies
 * each player's newest input, and every 3 ticks sends each player a snapshot
 * of what their team can see.
 *
 * Players who disconnect are played by the bot AI until they come back (60 s
 * limit). Surrendering is leaving: you get a loss at once and a bot finishes
 * the match in your place. When the match ends, every remaining seat gets its
 * result. Nothing a client sends can throw out of here.
 */
import { randomUUID } from 'node:crypto';
import { QUEUES } from '../../shared/config/queues';
import { TPS } from '../../shared/config/constants';
import type { SimEvent } from '../../shared/events';
import type { MatchInfo, ServerMsg } from '../../shared/net/protocol';
import { createMatch } from '../../shared/sim/match';
import { computeRewards, type Rewards } from '../../shared/sim/rewards';
import { tick } from '../../shared/sim/tick';
import { choosePick, resolvePickPhase } from '../../shared/sim/upgrades';
import { skinLook } from '../../shared/config/cosmetics';
import type { Game, Input, Look, Profile } from '../../shared/types';
import type { Clock } from './clock';
import { buildSnapshot, eventsFor } from './snapshot';

export const SNAP_EVERY = 3, PICK_MS = 10_000, REJOIN_MS = 60_000;
const TICK_MS = 1000 / TPS, MAX_CATCH_UP = 5, MAX_PENDING = 8, CATCH_UP_ABOVE = 4, HOLD_MS = 250;
const IDLE: Input = { mx: 0, my: 0, aim: 0, shoot: false, light: true, skill: false };
/** Just the look of a skin (not its shop data). */
const lookOf = (skin: string): Look => { const { suit, accent, hair, skin: sk, hat } = skinLook(skin); return { suit, accent, hair, skin: sk, hat }; };

export interface Seat {
  userId: string; name: string; slot: number; profile: Profile;
  send: (m: ServerMsg) => void;
}
export interface SeatResult { userId: string; slot: number; rewards: Rewards; queue: string }

interface SeatState {
  seat: Seat; send: ((m: ServerMsg) => void) | null;
  lastSeq: number; input: Input | null; events: SimEvent[];
  /** Inputs received but not applied yet: one is applied per tick, in order. */
  pending: { seq: number; i: Input }[]; lastRecv: number; inputAt: number;
  leftAt: number | null; gone: boolean;   // gone: settled (surrendered, away longer than REJOIN_MS, or match over)
  stopAway: (() => void) | null;          // the 60 s rejoin timer
}

export interface RoomOptions {
  queue: string; seed: number; seats: Seat[]; clock: Clock;
  /** A seat's final result (at surrender, or at match end). */
  onResult(r: SeatResult): void;
  /** The room has stopped. */
  onClose(): void;
}

export class Room {
  readonly id = randomUUID();
  readonly g: Game;
  over = false;
  private seats = new Map<string, SeatState>();
  private steps = 0; private started: number; private ran = 0;
  private stopLoop: () => void;
  private stopPick: (() => void) | null = null;
  private pickEndsAt = 0;

  constructor(private opts: RoomOptions){
    this.g = createMatch({ queue: opts.queue, seed: opts.seed, humans: opts.seats.map(s => ({
      name: s.name, slot: s.slot, trail: s.profile.trail, look: lookOf(s.profile.skin),
      loadout: { nodes: s.profile.nodes, gun: s.profile.gun, skill: s.profile.skill } })) });
    for (const seat of opts.seats) this.seats.set(seat.userId, { seat, send: seat.send, lastSeq: -1, input: null, events: [], pending: [], lastRecv: -1, inputAt: 0, leftAt: null, gone: false, stopAway: null });
    for (const s of this.seats.values()) this.sendTo(s, { t: 'start', match: this.info(s.seat) });
    this.started = opts.clock.now();
    this.drainEvents();
    // Fixed timestep: catch up on ticks the timer was late for (bounded, so an overloaded server slows instead of spiralling).
    this.stopLoop = opts.clock.every(TICK_MS, () => {
      const due = Math.floor((opts.clock.now() - this.started) / TICK_MS) - this.ran;
      for (let k = 0; k < Math.min(due, MAX_CATCH_UP) && !this.over; k++) this.step();
      if (due > MAX_CATCH_UP) this.ran += due - MAX_CATCH_UP;   // drop what can't be caught up
    });
  }

  // ---------- from players ----------
  input(userId: string, seq: number, i: Input){
    const s = this.seats.get(userId);
    if (!s || s.gone || !s.send || seq <= s.lastRecv) return;
    s.lastRecv = seq; s.pending.push({ seq, i });
    if (s.pending.length > MAX_PENDING) s.pending.shift();   // a client far ahead: drop the oldest instead of lagging
  }
  pick(userId: string, index: number){
    const s = this.seats.get(userId);
    if (!s || s.gone || this.g.state !== 'pick') return;
    choosePick(this.g, s.seat.slot, index);
    this.checkPickDone();
  }
  /** Ends the pick phase early once every connected player has picked. */
  private checkPickDone(){
    const waiting = [...this.seats.values()].some(o => !o.gone && o.send && !this.g.picked[o.seat.slot]);
    if (!waiting) this.endPick();
  }
  surrender(userId: string){
    const s = this.seats.get(userId);
    if (!s || s.gone || this.over) return;
    this.finishSeat(s, true);
    s.send = null; s.input = null;
    if (![...this.seats.values()].some(o => !o.gone)) this.close();
  }
  disconnect(userId: string){
    const s = this.seats.get(userId);
    if (!s || s.gone || !s.send) return;
    s.send = null; s.input = null; s.pending = []; s.leftAt = this.opts.clock.now();
    // Not back within 60 s: the seat is settled now (a ranked loss), and they are free to queue again.
    s.stopAway = this.opts.clock.after(REJOIN_MS, () => {
      if (s.send || s.gone || this.over) return;
      this.finishSeat(s, this.g.ranked);
      if (![...this.seats.values()].some(o => !o.gone)) this.close();
    });
    if (this.g.state === 'pick') this.checkPickDone();
  }
  /** Puts a returning player back in their seat. False if there is no seat to return to. */
  reconnect(userId: string, send: (m: ServerMsg) => void): boolean {
    const s = this.seats.get(userId);
    if (!s || s.gone || this.over) return false;
    s.stopAway?.(); s.stopAway = null;
    // A reloaded page counts its inputs from 0 again.
    s.send = send; s.leftAt = null; s.events = []; s.lastSeq = -1; s.lastRecv = -1; s.pending = []; s.input = null;
    this.sendTo(s, { t: 'start', match: this.info(s.seat) });
    if (this.g.state === 'pick' && !this.g.picked[s.seat.slot]) this.sendPick(s);
    return true;
  }
  /** Stops the match without results (server shutting down). */
  abort(){ this.close(); }
  hasSeat(userId: string){ const s = this.seats.get(userId); return !!s && !s.gone && !this.over; }

  // ---------- the loop ----------
  private step(){
    this.ran++;
    try { this.stepUnsafe(); }
    catch (e){
      // A bug in one match must never take down the others (this runs inside a timer).
      console.error(`room ${this.id}: crashed, closing it`, e);
      this.close();
    }
  }
  private stepUnsafe(){
    const g = this.g, inputs = new Map<number, Input>();
    const now = this.opts.clock.now();
    for (const s of this.seats.values()){
      if (!s.send) continue;
      if (g.state !== 'play'){ s.pending = []; s.input = null; continue; }     // between loops: nothing carries over
      // Behind after a burst (frame hitch, packet bunching)? Skip ahead to the newest two instead of staying late.
      if (s.pending.length > CATCH_UP_ABOVE) s.pending.splice(0, s.pending.length - 2);
      const next = s.pending.shift();
      if (next){ s.input = next.i; s.lastSeq = next.seq; s.inputAt = now; }
      else if (now - s.inputAt > HOLD_MS) s.input = null;                       // inputs stopped: stand still
      // nothing new: hold the last input briefly; nothing at all: stand still (a bot only plays seats that left)
      inputs.set(s.seat.slot, s.input ?? IDLE);
    }
    tick(g, inputs);
    this.drainEvents();
    if (this.over) return;
    if (++this.steps % SNAP_EVERY === 0) for (const s of this.seats.values()){
      if (!s.send) continue;
      this.sendTo(s, { t: 'snap', s: buildSnapshot(g, s.seat.slot, s.lastSeq, s.events) });
      s.events = [];
    }
  }

  /** Hands this tick's events to each player (fog-filtered) and reacts to phase changes. */
  private drainEvents(){
    const g = this.g, evs = g.events.splice(0);
    if (!evs.length) return;
    const perTeam = new Map<number, SimEvent[]>();
    for (const s of this.seats.values()){
      if (!s.send) continue;
      const team = g.slots[s.seat.slot].team;
      if (!perTeam.has(team)) perTeam.set(team, eventsFor(g, team, evs));
      s.events.push(...perTeam.get(team)!);
    }
    for (const e of evs){
      if (e.type === 'pickPhase') this.startPick();
      if (e.type === 'matchEnd') this.endMatch();
    }
  }

  private startPick(){
    this.pickEndsAt = this.opts.clock.now() + PICK_MS;
    for (const s of this.seats.values()) if (s.send && !s.gone) this.sendPick(s);
    this.stopPick = this.opts.clock.after(PICK_MS, () => this.endPick());
  }
  private sendPick(s: SeatState){
    const offers = (this.g.offers[s.seat.slot] ?? []).map(u => ({ id: u.id, name: u.name, desc: u.desc }));
    this.sendTo(s, { t: 'pick', offers, msLeft: Math.max(0, Math.round(this.pickEndsAt - this.opts.clock.now())) });
  }
  private endPick(){
    this.stopPick?.(); this.stopPick = null;
    if (this.g.state === 'pick'){ resolvePickPhase(this.g); this.drainEvents(); }
  }

  private endMatch(){
    if (this.over) return;
    const ranked = this.g.ranked;
    for (const s of this.seats.values()){
      if (s.gone) continue;
      const leaver = ranked && s.leftAt !== null;   // a ranked player who left and never came back
      this.finishSeat(s, leaver);
      if (s.send){
        const snap = buildSnapshot(this.g, s.seat.slot, s.lastSeq, s.events);
        this.sendTo(s, { t: 'snap', s: snap });
      }
    }
    this.close();
  }

  /** Works out and reports one seat's rewards; `forfeit` makes it a loss. */
  private finishSeat(s: SeatState, forfeit: boolean){
    const g = this.g, team = g.slots[s.seat.slot].team;
    const was = g.forfeit; g.forfeit = forfeit || undefined;
    const rewards = computeRewards(g, s.seat.slot, { boost: s.seat.profile.boost });
    g.forfeit = was;
    // Ranked points only move when a real person was on the other side.
    const humanEnemy = [...this.seats.values()].some(o => g.slots[o.seat.slot].team !== team);
    if (!humanEnemy) rewards.rpDelta = 0;
    s.gone = true;
    try { this.opts.onResult({ userId: s.seat.userId, slot: s.seat.slot, rewards, queue: this.opts.queue }); }
    catch (e){ console.error(`room ${this.id}: onResult failed`, e); }
  }

  private close(){
    if (this.over) return;
    this.over = true;
    this.stopLoop(); this.stopPick?.();
    for (const s of this.seats.values()){ s.stopAway?.(); s.stopAway = null; }
    try { this.opts.onClose(); } catch (e){ console.error(`room ${this.id}: onClose failed`, e); }
  }

  private info(seat: Seat): MatchInfo {
    const g = this.g;
    return { id: this.id, queue: this.opts.queue, mode: QUEUES[this.opts.queue].map, slot: seat.slot, team: g.slots[seat.slot].team, tps: TPS,
      slots: g.slots.map((sl, i) => ({ name: sl.name, team: sl.team, look: sl.look, trail: g.slotTrails[i] })) };
  }

  private sendTo(s: SeatState, m: ServerMsg){
    if (!s.send) return;
    try { s.send(m); } catch { /* a broken socket is the ws layer's problem; the match goes on */ }
  }
}
