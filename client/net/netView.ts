/**
 * The browser's view of an online match. It turns the server's snapshots into a
 * `Game`-shaped object, so the renderer, HUD and effects draw an online match
 * exactly like an offline one.
 *
 *  - Perspective: the renderer treats team 0 / slot 0 as "you". Your team and
 *    slot are swapped with 0 (everything else keeps its number).
 *  - Your character is predicted: each input moves you at once with the same
 *    movement code the server runs; every snapshot resets you to the server's
 *    position and replays the inputs it hasn't applied yet (reconciliation).
 *  - Everyone else is drawn ~100 ms in the past, interpolated between the two
 *    snapshots around that moment, so they move smoothly at 20 updates/s.
 *  - The kill-cam replays frames recorded here (no extra traffic).
 */
import { SKILLS } from '../../shared/config/arsenal';
import { REPLAY_TICKS, TPS } from '../../shared/config/constants';
import { DROPS } from '../../shared/config/items';
import type { SimEvent } from '../../shared/events';
import type { MatchInfo, NetActor, NetSnapshot } from '../../shared/net/protocol';
import { moveEntity } from '../../shared/sim/simulation';
import { buildStats } from '../../shared/stats';
import type { Barrier, Entity, Game, Input, Snapshot, Stats } from '../../shared/types';
import { createWorld, setBarriers } from '../../shared/world/world';

/** Swaps `mine` with 0 so the viewer is always team / slot 0; other values are unchanged. */
export const remapTeam = (t: number, mine: number) => t === mine ? 0 : t === 0 ? mine : t;
export const remapSlot = remapTeam;

const SNAP_MS = 3000 / TPS;          // a snapshot every 3 ticks
const DELAY_SNAPS = 2;               // draw others 2 snapshots (100 ms) in the past
const MAX_HISTORY = 120, MAX_FRAMES = REPLAY_TICKS + 30;

interface Received { s: NetSnapshot; idx: number; at: number }

export class NetView {
  readonly g: Game;
  /** True once the first snapshot arrived (nothing to draw before that). */
  ready = false;
  lastSnapshot: NetSnapshot | null = null;
  private mySlot: number; private myTeam: number;
  private buf: Received[] = []; private count = 0;
  private renderPos = 0;               // in snapshots: fractional index into the received stream
  private lastFrame = 0;
  private history: { seq: number; i: Input }[] = []; private nextSeq = 0;
  private me: Entity;
  private bySlot = new Map<number, Entity>();       // remapped slot → character
  private known = new Map<number, Entity>();        // every actor id ever seen
  private pending: { e: SimEvent; idx: number }[] = [];
  private replaying = false;

  constructor(info: MatchInfo){
    this.mySlot = info.slot; this.myTeam = info.team;
    const nTeams = info.mode === 'arena' ? 4 : 2;
    const slots = info.slots.map(() => ({ team: 0, name: '', look: null as MatchInfo['slots'][number]['look'], m: 0 }));
    const trails: string[] = [];
    info.slots.forEach((sl, i) => {
      const k = remapSlot(i, this.mySlot);
      slots[k] = { team: remapTeam(sl.team, this.myTeam), name: sl.name, look: sl.look, m: 0 };
      trails[k] = sl.trail;
    });
    this.me = this.blankEntity(0, slots[0].team, slots[0].name);
    this.me.look = slots[0].look; this.me.trail = trails[0];
    const others: Entity[] = [];
    for (let k = 1; k < slots.length; k++){
      const e = this.blankEntity(k, slots[k].team, slots[k].name);
      e.look = slots[k].look; e.trail = trails[k]; e.alive = false;
      others.push(e); this.bySlot.set(k, e);
    }
    this.g = {
      world: createWorld(info.mode), rng: () => 0, events: [], nextId: 0,
      mode: info.mode, queue: info.queue, ranked: info.queue === 'solo' || info.queue === 'duo' || info.queue === 'squad',
      size: info.mode === 'arena' ? 1 : info.slots.length / 2, slots, names: slots.map(s => s.name), humanSlots: [0],
      loop: 1, tick: 0, score: Array(nTeams).fill(0), state: 'play', sudden: false,
      stats: [], roundStats: [], skills: [], owned: slots.map(() => []), botLoad: { nodes: [], gun: 'pistol', skill: 'dash' },
      slotTrails: trails, arenaOrder: [0, 1, 2, 3],
      player: this.me, bots: others, bot: others[0], echoes: [], decoys: [], echoRecs: [], roundSpawns: [],
      bullets: [], barriers: [], zones: [], drops: [], dropPlan: [], dropNext: 0, frozen: Array(nTeams).fill(0),
      kill: null, killT: 0, snaps: [], replayPos: 0, replayHold: 0, rewindT: 0, offers: {}, picked: {}, lastPicks: null,
    } as unknown as Game;
  }

  // ---------- input and prediction ----------

  /** Applies your input now (prediction) and returns its sequence number for the server. */
  localInput(i: Input): number {
    const seq = this.nextSeq++;
    this.history.push({ seq, i });
    if (this.history.length > MAX_HISTORY) this.history.shift();
    if (this.ready && this.g.state === 'play' && this.me.alive) this.predict(i);
    return seq;
  }
  /** After a reconnect the server counts our inputs from 0 again. */
  resetPrediction(){ this.history = []; this.nextSeq = 0; }

  private predict(i: Input){
    moveEntity(this.g, this.me, i);
    for (const k in this.me.fx) if (this.me.fx[k] > 0) this.me.fx[k]--;
  }

  // ---------- snapshots ----------

  /** How many snapshots have arrived so far. */
  get received(){ return this.count; }

  /**
   * True once a snapshot that arrived after the pick message (when `received` was `since`)
   * shows the server has left the pick phase. The drawn state lags behind, so it can't decide this.
   */
  pickPhaseOver(since: number): boolean {
    const s = this.lastSnapshot;
    return this.count > since && !!s && s.state !== 'pick' && s.state !== 'replay';
  }

  onSnapshot(s: NetSnapshot, arrivedAt: number){
    const idx = this.count++;
    this.learnChars(s.chars);
    if (!this.ready){ this.renderPos = idx; this.lastFrame = arrivedAt; }
    this.buf.push({ s, idx, at: arrivedAt });
    if (this.buf.length > 20) this.buf.shift();
    this.lastSnapshot = s;
    for (const e of s.events) this.pending.push({ e, idx });
    setBarriers(this.g.world, s.barriers as Barrier[]);
    if (s.me) this.reconcile(s.me, s.ack, s.state === 'play');
    this.ready = true;
  }

  /** Ties every slot's current character id to the object drawn for that slot. */
  private learnChars(chars: number[] | undefined){
    chars?.forEach((id, i) => {
      if (id < 0) return;
      const k = remapSlot(i, this.mySlot);
      const e = k === 0 ? this.me : this.bySlot.get(k);
      if (!e || this.known.get(id) === e) return;
      this.known.forEach((v, old) => { if (v === e) this.known.delete(old); });
      this.known.set(id, e); e.id = id;
    });
  }

  /** Puts you where the server says, then replays the inputs it hasn't applied yet. */
  private reconcile(a: NetActor, ack: number, playing: boolean){
    const me = this.me;
    this.copyActor(me, a);
    me.id = a.id; me.slot = 0; me.team = 0;
    this.known.set(a.id, me);
    if (a.stats) me.stats = a.stats;
    me.charges = a.charges ?? me.charges; me.cd = a.cd ?? me.cd; me.skill = a.skill ?? me.skill;
    me.dashT = a.dashT ?? 0; me.dx = a.dx ?? 0; me.dy = a.dy ?? 0; me.stepAcc = a.stepAcc ?? 0;
    this.history = this.history.filter(h => h.seq > ack);
    if (playing && me.alive) for (const h of this.history) this.predict(h.i);
  }

  // ---------- drawing ----------

  /** Updates `g` for the frame drawn at time `now` (ms). */
  frame(now: number){
    if (!this.ready || !this.buf.length) return;
    const newest = this.buf[this.buf.length - 1];
    // Advance smoothly with real time, nudged toward "2 snapshots behind the newest"; never backwards.
    const dt = Math.max(0, now - this.lastFrame); this.lastFrame = now;
    const target = newest.idx - DELAY_SNAPS + Math.min(1.5, (now - newest.at) / SNAP_MS);
    this.renderPos = Math.max(this.renderPos + dt / SNAP_MS, this.renderPos + (target - this.renderPos) * 0.1);
    this.renderPos = Math.min(this.renderPos, newest.idx);          // buffer ran dry: hold the newest
    this.renderPos = Math.max(this.renderPos, this.buf[0].idx);

    let ai = this.buf.length - 1;
    while (ai > 0 && this.buf[ai].idx > this.renderPos) ai--;
    const A = this.buf[ai], B = this.buf[Math.min(ai + 1, this.buf.length - 1)];
    const f = B.idx > A.idx ? Math.min(1, Math.max(0, (this.renderPos - A.idx) / (B.idx - A.idx))) : 0;
    this.applyShared(B.s);
    this.applyActors(A.s, B.s, f);
    // bullets: fly on from the older snapshot
    const ticks = f * 3;
    this.g.bullets = A.s.bullets.map(b => ({ x: b.x + b.vx * ticks, y: b.y + b.vy * ticks, vx: b.vx, vy: b.vy, team: remapTeam(b.team, this.myTeam), life: 1, dmg: 0, owner: this.me }));
    this.recordOrReplay(dt);
  }

  /** Everything that is not interpolated: state, score, timers, world objects. */
  private applyShared(s: NetSnapshot){
    const g = this.g, t = (x: number) => remapTeam(x, this.myTeam);
    g.state = s.state; g.loop = s.loop; g.tick = s.tick; g.sudden = s.sudden; g.rewindT = s.rewindT;
    g.score = remapArray(s.score, this.myTeam);
    g.frozen = remapArray(s.frozen, this.myTeam);
    g.owned[0] = s.owned;
    g.echoRecs = s.echoes.flatMap((n, team) => Array.from({ length: n }, () => ({ team: t(team) }))) as Game['echoRecs'];
    g.drops = s.drops.map(d => ({ x: d.x, y: d.y, d: DROPS.find(x => x.id === d.id) ?? DROPS[0] }));
    g.barriers = s.barriers.map(o => ({ ...o, team: t(o.team) }));
    g.zones = s.zones.map(z => ({ ...z }));
    g.kill = s.kill ? { killer: this.known.get(s.kill.killer) ?? this.me, victim: this.known.get(s.kill.victim) ?? this.me } : null;
  }

  /** Other actors: drawn between snapshots A and B. Hidden ones are not alive (not drawn). */
  private applyActors(A: NetSnapshot, B: NetSnapshot, f: number){
    const prev = new Map(A.actors.map(a => [a.id, a]));
    for (const e of this.bySlot.values()) e.alive = false;
    const echoes: Entity[] = [], decoys: Entity[] = [];
    for (const b of B.actors){
      const a = prev.get(b.id);
      const e = this.entityFor(b);
      this.copyActor(e, b);
      if (a && a.alive === b.alive){ e.x = a.x + (b.x - a.x) * f; e.y = a.y + (b.y - a.y) * f; e.ang = lerpAngle(a.ang, b.ang, f); }
      if (b.isEcho) echoes.push(e); else if (b.isDecoy) decoys.push(e);
    }
    this.g.echoes = echoes;
    this.g.decoys = decoys as unknown as Game['decoys'];
  }

  private entityFor(a: NetActor): Entity {
    const slot = remapSlot(a.slot, this.mySlot), team = remapTeam(a.team, this.myTeam);
    let e = this.known.get(a.id);
    if (!e){
      if (!a.isEcho && !a.isDecoy && slot !== 0 && this.bySlot.has(slot)){
        e = this.bySlot.get(slot)!;          // a character keeps its object (the HUD indexes bots by slot)
        this.known.forEach((v, id) => { if (v === e) this.known.delete(id); });
      } else e = this.blankEntity(slot, team, this.g.slots[slot]?.name ?? '');
      e.id = a.id;
      e.look = this.g.slots[slot]?.look ?? null; e.trail = a.isEcho || a.isDecoy ? 'none' : this.g.slotTrails[slot];
      this.known.set(a.id, e);
    }
    e.slot = slot; e.team = team;
    if (e.stats.gunId !== a.gun || e.stats.range !== a.range) e.stats = { ...buildStats([], a.gun), range: a.range, half: a.half, nv: a.nv };
    return e;
  }

  private copyActor(e: Entity, a: NetActor){
    e.x = a.x; e.y = a.y; e.ang = a.ang; e.hp = a.hp; e.maxHp = a.maxHp; e.alive = a.alive; e.light = a.light; e.walk = a.walk;
    e.flash = a.flash ?? 0; e.shield = a.shield ?? 0; e.phaseT = a.phaseT ?? 0; e.hitT = a.hitT ?? 0;
    e.fx = { flare: a.fx?.flare ?? 0, multi: a.fx?.multi ?? 0, speed: a.fx?.speed ?? 0, cloak: a.fx?.cloak ?? 0 };
    e.isEcho = !!a.isEcho; if (a.isDecoy) (e as Entity & { isDecoy: boolean }).isDecoy = true;
    if (a.num !== undefined) e.num = a.num;
    e.frozen = !!a.frozen;
  }

  /** Records frames for the kill-cam while playing, and plays them back during the replay. */
  private recordOrReplay(dt: number){
    const g = this.g;
    if (g.state === 'play'){
      this.replaying = false;
      const ents = [g.player, ...g.bots, ...g.echoes, ...g.decoys].filter(e => e.alive).map(e => ({ ...e, fx: { ...e.fx } }));
      g.snaps.push({ ents, bullets: g.bullets.map(b => ({ ...b })), drops: g.drops, barriers: g.barriers, zones: g.zones } as Snapshot);
      if (g.snaps.length > MAX_FRAMES) g.snaps.shift();
    } else if (g.state === 'replay'){
      if (!this.replaying){ this.replaying = true; g.replayPos = Math.max(0, g.snaps.length - REPLAY_TICKS); }
      g.replayPos = Math.min(g.snaps.length - 1, g.replayPos + 0.4 * dt / (1000 / TPS));
    } else if (g.state === 'rewind') g.snaps = [];
  }

  // ---------- events ----------

  /** Events to turn into sound and effects now: yours at once, others' when their moment is drawn. */
  drainEvents(): SimEvent[] {
    const out: SimEvent[] = [], keep: typeof this.pending = [];
    for (const p of this.pending){
      const mine = 'by' in p.e && p.e.by === this.me.id;
      if (mine || p.idx <= this.renderPos + 1) out.push(p.e); else keep.push(p);
    }
    this.pending = keep;
    return out;
  }

  private blankEntity(slot: number, team: number, name: string): Entity {
    const stats = buildStats([], 'pistol') as Stats;
    return { id: -1 - slot, slot, team, name, look: null, x: 0, y: 0, ang: 0, hp: stats.hp, maxHp: stats.hp, alive: true, stats,
      light: true, flash: 0, shield: 0, phaseT: 0, fx: { flare: 0, multi: 0, speed: 0, cloak: 0 }, walk: 0, hitT: 0,
      isEcho: false, rec: [], idx: 0, skill: 'dash', spawn: { x: 0, y: 0, a: 0 }, cd: 0, charges: SKILLS.dash.charges, regen: 0,
      dashT: 0, dx: 0, dy: 0, hist: [], stepAcc: 0, respawnT: 0, prot: 0, lastHit: 0 } as Entity;
  }
}

/** Reorders a per-team array so the viewer's team comes first. */
function remapArray<T>(arr: T[], mine: number): T[] {
  const out = [...arr];
  arr.forEach((v, t) => { out[remapTeam(t, mine)] = v; });
  return out;
}
function lerpAngle(a: number, b: number, f: number){
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * f;
}
