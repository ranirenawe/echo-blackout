/**
 * What each player is sent. Fog of war is enforced here, on the server: a
 * player's snapshot only holds enemies, echoes, decoys and bullets that their
 * team can see right now, so a modified client has nothing hidden to reveal.
 * Sounds (shots, footsteps) still reach everyone, as in the game's rules.
 */
import type { SimEvent } from '../../shared/events';
import type { NetActor, NetSnapshot } from '../../shared/net/protocol';
import { inZone, teamSees } from '../../shared/sim/visibility';
import type { Actor, Entity, Game } from '../../shared/types';

const r1 = (v: number) => Math.round(v * 10) / 10;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Can this team see that point (and that actor)? The arena is a lit map: everyone is
 * visible except inside BLACKOUT smoke or while cloaked, as in the offline game.
 */
function sees(g: Game, team: number, x: number, y: number, tgt?: Actor): boolean {
  if (g.mode === 'arena') return !inZone(g, x, y) && !(tgt && tgt.fx.cloak > 0 && tgt.flash === 0);
  return teamSees(g, team, x, y, tgt);
}

const entityOfSlot = (g: Game, slot: number): Entity | undefined => slot === 0 ? g.player : g.bots[slot - 1];
const allActors = (g: Game): Actor[] => [g.player, ...g.bots, ...g.echoes, ...g.decoys];

function teamOfId(g: Game, id: number): number | undefined {
  return allActors(g).find(a => a.id === id)?.team;
}

/** How far sounds carry, as in the offline game (client/game/fx.ts). */
export const HEAR_STEP = 520, HEAR_SHOT = 1100;

/** Events the viewer's team may learn about. Call every tick, before positions move on. */
export function eventsFor(g: Game, team: number, events: readonly SimEvent[]): SimEvent[] {
  const ours = (id: number) => teamOfId(g, id) === team;
  const seen = (x: number, y: number) => sees(g, team, x, y);
  const ears = [g.player, ...g.bots].filter(o => o.team === team && o.alive);
  const heard = (x: number, y: number, range: number) => ears.some(o => Math.hypot(o.x - x, o.y - y) <= range);
  return events.filter(e => {
    switch (e.type){
      case 'step': return ours(e.by) || heard(e.x, e.y, HEAR_STEP);   // heard nearby, not across the map
      case 'shot': return ours(e.by) || heard(e.x, e.y, HEAR_SHOT);
      case 'wallHit':                                    // only marks where a bullet stopped
      case 'kill': case 'dropSpawn':                     // shown to everyone
      case 'pickPhase': case 'loopStart': case 'rewind': case 'matchEnd':
        return true;
      case 'hit': return ours(e.target) || ours(e.by) || seen(e.ex, e.ey);
      case 'echoDown': case 'decoyPop': return ours(e.target) || seen(e.x, e.y);
      case 'skill': case 'dropPick': case 'respawn': return ours(e.by) || seen(e.x, e.y);
    }
  });
}

function netActor(g: Game, a: Actor, full: boolean): NetActor {
  const e = a as Partial<Entity> & Actor;
  const out: NetActor = { id: a.id, slot: a.slot, team: a.team, x: r1(a.x), y: r1(a.y), ang: r3(a.ang),
    hp: a.hp, maxHp: a.maxHp ?? a.stats.hp, alive: a.alive, light: a.light, walk: r1(a.walk ?? 0),
    gun: a.stats.gunId, range: a.stats.range, half: a.stats.half, nv: a.stats.nv };
  // timers and effects only when running (most are 0 most of the time)
  if (a.flash) out.flash = a.flash;
  if (a.shield) out.shield = a.shield;
  if (a.phaseT) out.phaseT = a.phaseT;
  if (a.hitT) out.hitT = a.hitT;
  const fx: NonNullable<NetActor['fx']> = {};
  for (const k of ['flare', 'multi', 'speed', 'cloak'] as const) if (a.fx[k] > 0) fx[k] = a.fx[k];
  if (Object.keys(fx).length) out.fx = fx;
  if (a.isEcho){ out.isEcho = true; out.num = a.num; if (g.frozen[a.team] > 0) out.frozen = true; }
  if (a.isDecoy) out.isDecoy = true;
  if (full){
    out.cd = e.cd; out.charges = e.charges; out.skill = e.skill; out.stats = { ...a.stats };
    out.x = a.x; out.y = a.y; out.ang = a.ang; out.walk = a.walk ?? 0;   // exact, for prediction
    out.dashT = e.dashT; out.dx = e.dx; out.dy = e.dy; out.stepAcc = e.stepAcc ?? 0;
  }
  return out;
}

/** The snapshot for one player. `events` are what eventsFor collected since the last one. */
export function buildSnapshot(g: Game, slot: number, ack: number, events: SimEvent[]): NetSnapshot {
  const team = g.slots[slot].team, me = entityOfSlot(g, slot);
  const visible = (a: Actor) => a.team === team ? (a.alive || !a.isEcho) : a.alive && sees(g, team, a.x, a.y, a);
  return {
    tick: g.tick, state: g.state, loop: g.loop, score: [...g.score], ack,
    me: me ? netActor(g, me, true) : null,
    actors: allActors(g).filter(a => a !== me && visible(a)).map(a => netActor(g, a, false)),
    bullets: g.bullets.filter(b => b.team === team || sees(g, team, b.x, b.y))
      .map(b => ({ x: r1(b.x), y: r1(b.y), vx: r1(b.vx), vy: r1(b.vy), team: b.team })),
    drops: g.drops.map(d => ({ x: d.x, y: d.y, id: d.d.id })),
    barriers: g.barriers.map(o => ({ x: o.x, y: o.y, w: o.w, h: o.h, t: o.t, team: o.team })),
    zones: g.zones.map(z => ({ x: z.x, y: z.y, r: z.r, t: z.t })),
    events,
    sudden: g.sudden, owned: [...g.owned[slot]], chars: g.slots.map((_, i) => entityOfSlot(g, i)?.id ?? -1), rewindT: g.rewindT, frozen: [...g.frozen],
    kill: g.state === 'replay' && g.kill ? { killer: g.kill.killer.id, victim: g.kill.victim.id } : null,
    echoes: g.score.map((_, t) => g.echoRecs.filter(r => r.team === t).length).slice(0, g.mode === 'arena' ? 4 : 2),
  };
}
