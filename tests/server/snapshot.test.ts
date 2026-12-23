import { describe, expect, it } from 'vitest';
import { buildSnapshot, eventsFor } from '../../server/game/snapshot';
import type { SimEvent } from '../../shared/events';
import { afterRound, createMatch, type PlayerSetup } from '../../shared/sim/match';
import { tick } from '../../shared/sim/tick';
import { choosePick, resolvePickPhase } from '../../shared/sim/upgrades';
import { teamSees } from '../../shared/sim/visibility';
import type { Actor, Game } from '../../shared/types';

const human = (slot: number): PlayerSetup => ({ name: 'P' + slot, loadout: { nodes: ['core'], gun: 'rifle', skill: 'dash' }, trail: 'none', look: null, slot });

/** All entities of the match, alive or not. */
const everyone = (g: Game): Actor[] => [g.player, ...g.bots, ...g.echoes, ...g.decoys];

/** Plays a bot-only match, calling `check` with fresh snapshots for slot 0 every 3 ticks. */
function playAndCheck(queue: string, seed: number, ticks: number, check: (g: Game, s: ReturnType<typeof buildSnapshot>) => void){
  const g = createMatch({ queue, seed, humans: [human(0), human(1)] });
  let buffered: SimEvent[] = [];
  for (let i = 0; i < ticks && g.state !== 'over'; i++){
    if (g.state === 'pick'){ for (const s of g.humanSlots) choosePick(g, s, 0); resolvePickPhase(g); }
    else if (g.state === 'replay' && i % 50 === 0) afterRound(g);
    tick(g, new Map());
    buffered.push(...eventsFor(g, 0, g.events)); g.events.length = 0;
    if (g.tick % 3 === 0){ check(g, buildSnapshot(g, 0, 0, buffered)); buffered = []; }
  }
  return g;
}

describe('fog-filtered snapshots', () => {
  it('contains exactly the enemies your team can see, every snapshot', () => {
    let checked = 0, seenEnemies = 0, hiddenEnemies = 0;
    playAndCheck('blackout', 11, 6000, (g, s) => {
      const sent = new Set([...s.actors.map(a => a.id), s.me!.id]);
      for (const e of everyone(g)){
        if (e.team === 0){ if (e.alive) expect(sent.has(e.id)).toBe(true); continue; }
        const visible = e.alive && teamSees(g, 0, e.x, e.y, e);
        expect(sent.has(e.id), `enemy ${e.id} visible=${visible} tick=${g.tick}`).toBe(visible);
        if (visible) seenEnemies++; else if (e.alive) hiddenEnemies++;
      }
      checked++;
    });
    expect(checked).toBeGreaterThan(500);
    expect(seenEnemies).toBeGreaterThan(0);     // the test saw both cases
    expect(hiddenEnemies).toBeGreaterThan(0);
  });

  it('shows everyone in the arena, which is lit', () => {
    playAndCheck('arena', 16, 1500, (g, s) => {
      const sent = new Set(s.actors.map(a => a.id));
      for (const e of [...g.bots]) if (e.alive && e.slot !== 0) expect(sent.has(e.id)).toBe(true);
    });
  });

  it('never sends a bullet your team cannot see', () => {
    playAndCheck('blackout', 12, 4000, (g, s) => {
      for (const b of s.bullets) if (b.team !== 0) expect(teamSees(g, 0, b.x, b.y)).toBe(true);
    });
  });

  it('always includes you, with your private fields', () => {
    playAndCheck('blackout', 13, 600, (g, s) => {
      expect(s.me?.slot).toBe(0);
      expect(s.me?.charges).toBeTypeOf('number');
      expect(s.me?.stats).toEqual(g.player.stats);
      expect(s.me).toMatchObject({ dashT: g.player.dashT, dx: g.player.dx, dy: g.player.dy });
      for (const a of s.actors){ expect(a.stats).toBeUndefined(); expect(a.gun).toBeTypeOf('string'); expect(a.range).toBeGreaterThan(0); }
      for (const a of s.actors) if (a.slot !== 0) expect(a.charges).toBeUndefined();
    });
  });

  it('works in every match state and stays small', () => {
    const states = new Set<string>(); let biggest = 0;
    const g = playAndCheck('duo', 14, 40_000, (g2, s) => { states.add(g2.state); biggest = Math.max(biggest, JSON.stringify(s).length); });
    expect(states).toEqual(new Set(['play', 'replay', 'pick', 'rewind']));
    expect(g.state).toBe('over');
    expect(buildSnapshot(g, 0, 0, []).state).toBe('over');
    expect(biggest).toBeLessThan(5120);   // a full Duo fight (10 characters, 17 bullets) peaks near 4.9 KB; typical is 1.5 KB
  });
});

describe('eventsFor', () => {
  const g = createMatch({ queue: 'blackout', seed: 1, humans: [human(0), human(1)] });
  const enemy = g.bots[0];
  it('passes sounds and round events to everyone', () => {
    const ev: SimEvent[] = [{ type: 'shot', tick: 0, by: enemy.id, x: g.player.x, y: g.player.y, ang: 0, gun: 'rifle', echo: false },
      { type: 'loopStart', tick: 0, loop: 1 }, { type: 'kill', tick: 0, victim: 1, killer: 2, x: 0, y: 0, vx: 0, vy: 0 }];
    expect(eventsFor(g, 0, ev)).toEqual(ev);
  });
  it('lets you hear footsteps and shots only within hearing range, like the offline game', () => {
    const me = g.player; me.alive = true;
    const near = { x: me.x + 300, y: me.y }, far = { x: me.x + 2000, y: me.y };
    const step = (p: { x: number; y: number }): SimEvent => ({ type: 'step', tick: 0, by: enemy.id, x: p.x, y: p.y, echo: false });
    const shot = (p: { x: number; y: number }): SimEvent => ({ type: 'shot', tick: 0, by: enemy.id, x: p.x, y: p.y, ang: 0, gun: 'rifle', echo: false });
    expect(eventsFor(g, 0, [step(near), step(far)])).toEqual([step(near)]);
    expect(eventsFor(g, 0, [shot({ x: me.x + 1000, y: me.y }), shot(far)])).toEqual([shot({ x: me.x + 1000, y: me.y })]);
    const own: SimEvent = { type: 'step', tick: 0, by: me.id, x: me.x, y: me.y, echo: false };
    expect(eventsFor(g, 0, [own])).toEqual([own]);
  });

  it('hides an enemy skill used where your team cannot see', () => {
    g.player.light = false; g.player.x = 100; g.player.y = 100;
    const far: SimEvent = { type: 'skill', tick: 0, by: enemy.id, skill: 'dash', x: g.world.w - 60, y: g.world.h - 60 };
    expect(teamSees(g, 0, far.x, far.y)).toBe(false);
    expect(eventsFor(g, 0, [far])).toEqual([]);
    expect(eventsFor(g, 1, [far])).toEqual([far]);   // your own team's skills always reach you
  });
});

describe('match details for the HUD', () => {
  it('reports sudden death, kill-cam ids, your upgrades, echo counts and timers', () => {
    let sawKill = false, sawOwned = false;
    const g = playAndCheck('blackout', 15, 40_000, (g2, s) => {
      expect(s.sudden).toBe(g2.sudden);
      expect(s.echoes).toEqual([0, 1].map(t => g2.echoRecs.filter(r => r.team === t).length));
      expect(s.owned).toEqual(g2.owned[0]);
      expect(s.frozen).toEqual(g2.frozen);
      expect(s.rewindT).toBe(g2.rewindT);
      if (g2.state === 'replay' && g2.kill){ expect(s.kill).toEqual({ killer: g2.kill.killer.id, victim: g2.kill.victim.id }); sawKill = true; }
      else expect(s.kill).toBeNull();
      if (s.owned.length) sawOwned = true;
    });
    expect(g.state).toBe('over');
    expect(sawKill).toBe(true); expect(sawOwned).toBe(true);
  });
});
