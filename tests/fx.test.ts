import { beforeEach, describe, expect, it } from 'vitest';
import { applyEvents, createFx, setSound, stepFx, type Fx } from '../client/game/fx';
import type { SimEvent } from '../shared/events';
import type { Actor, Game } from '../shared/types';

// Minimal match with: you (id 1, team 0, slot 0), your echo (id 2), an enemy bot (id 3, team 1, slot 1).
const stats = { gunId: 'pistol', flashT: 8 } as Actor['stats'];
const actor = (id: number, team: number, slot: number, extra: Partial<Actor> = {}): Actor =>
  ({ id, team, slot, name: slot ? 'RAVEN' : 'YOU', look: null, x: 100 * id, y: 50, ang: 0, hp: 100, alive: true, stats,
     light: true, flash: 0, shield: 0, phaseT: 0, fx: {}, ...extra } as Actor);
let g: Game, fx: Fx, sounds: { name: string; x?: number; y?: number; vol?: number }[];
const ev = (e: Partial<SimEvent> & { type: SimEvent['type'] }) => ({ tick: 0, ...e }) as SimEvent;

beforeEach(() => {
  const you = actor(1, 0, 0), echo = actor(2, 0, 0, { isEcho: true, num: 1 }), bot = actor(3, 1, 1);
  g = { mode: 'blackout', size: 1, player: you, bots: [bot], echoes: [echo], decoys: [] } as unknown as Game;
  fx = createFx(); sounds = [];
  setSound((name, x, y, opt) => sounds.push({ name, x, y, vol: opt?.vol }));
});
const run = (...events: SimEvent[]) => applyEvents(fx, g, events, 1);

describe('shots', () => {
  it('play at full volume for real players and shake your screen for your own', () => {
    run(ev({ type: 'shot', by: 1, x: 0, y: 0, ang: 0, gun: 'pistol', echo: false }));
    expect(sounds).toContainEqual(expect.objectContaining({ name: 'shot', vol: 1 }));
    expect(fx.shake).toBeGreaterThanOrEqual(1.5);
  });
  it('are quieter for echoes', () => {
    run(ev({ type: 'shot', by: 2, x: 0, y: 0, ang: 0, gun: 'pistol', echo: true }));
    expect(sounds).toContainEqual(expect.objectContaining({ name: 'shot', vol: 0.55 }));
    expect(fx.shake).toBe(0);
  });
});

describe('footsteps', () => {
  it('are quiet for you, quieter for echoes, loud for everyone else', () => {
    run(ev({ type: 'step', by: 1, x: 0, y: 0, echo: false }), ev({ type: 'step', by: 2, x: 0, y: 0, echo: true }), ev({ type: 'step', by: 3, x: 0, y: 0, echo: false }));
    expect(sounds.map(s => s.vol)).toEqual([0.35, 0.25, 0.8]);
  });
});

describe('hits', () => {
  it('on you hurt and shake the screen', () => {
    run(ev({ type: 'hit', target: 1, by: 3, x: 0, y: 0, ex: 0, ey: 0, ang: 0, kind: 'flesh' }));
    expect(sounds.map(s => s.name)).toContain('hurt');
    expect(fx.shake).toBe(9);
    expect(fx.hurt).toBe(1);
  });
  it('on someone else play a hit sound where they are', () => {
    run(ev({ type: 'hit', target: 3, by: 1, x: 5, y: 6, ex: 300, ey: 50, ang: 0, kind: 'flesh' }));
    expect(sounds).toContainEqual(expect.objectContaining({ name: 'hit', x: 300, y: 50 }));
    expect(fx.hurt).toBe(0);
  });
});

describe('kills', () => {
  it('by you show ELIMINATED and play the kill sting', () => {
    g.bots[0].alive = false;
    run(ev({ type: 'kill', victim: 3, killer: 1, x: 300, y: 50, vx: 1, vy: 0 }));
    expect(sounds.map(s => s.name)).toEqual(expect.arrayContaining(['kill', 'killsting']));
    expect(fx.popups[0].text).toBe('ELIMINATED RAVEN');
    expect(fx.corpses).toHaveLength(1);
  });
  it('of you show ELIMINATED BY', () => {
    g.player.alive = false;
    run(ev({ type: 'kill', victim: 1, killer: 3, x: 100, y: 50, vx: 1, vy: 0 }));
    expect(sounds.map(s => s.name)).toContain('death');
    expect(sounds.map(s => s.name)).not.toContain('killsting');
    expect(fx.popups[0].text).toBe('ELIMINATED BY RAVEN');
  });
});

describe('toasts', () => {
  it('announce drops and never stack past 3', () => {
    for (let i = 0; i < 5; i++) run(ev({ type: 'dropSpawn', drop: 'flare', x: 0, y: 0 }));
    expect(fx.toasts).toHaveLength(3);
    expect(fx.toasts[0].text).toBe('FLARE dropped');
  });
});

describe('fair play: effects never point at someone in the dark', () => {
  it('an enemy shot drops its casing on the floor layer (under the darkness) and adds no glow above it', () => {
    run(ev({ type: 'shot', by: 3, x: 300, y: 50, ang: 0, gun: 'pistol', echo: false }));
    expect(fx.shells).toHaveLength(1);
    expect(fx.glows).toHaveLength(0);
  });
  it('a dashing enemy leaves afterimages only on the floor layer; yours are drawn on top', () => {
    const foe = g.bots[0]; foe.dashT = 5; g.player.dashT = 5; g.state = 'play'; g.tick = 0;
    stepFx(fx, g);
    expect(fx.ghosts.find(x => x.x === foe.x)?.hidden).toBe(true);
    expect(fx.ghosts.find(x => x.x === g.player.x)?.hidden).toBe(false);
  });
  it('a cloaked enemy leaves no afterimages at all', () => {
    const foe = g.bots[0]; foe.dashT = 5; foe.fx.cloak = 100; g.state = 'play'; g.tick = 0;
    stepFx(fx, g);
    expect(fx.ghosts.some(x => x.x === foe.x)).toBe(false);
  });
});

describe('hit marker', () => {
  it('shows when you hit an enemy, not when someone else does', () => {
    const hit = (by: number) => ev({ type: 'hit', target: 3, by, x: 5, y: 6, ex: 300, ey: 50, ang: 0, kind: 'flesh' });
    run(hit(2)); expect(fx.hitmark).toBe(0);
    run(hit(1)); expect(fx.hitmark).toBeGreaterThan(0);
  });
});

describe('long matches', () => {
  it('casings and wall marks are capped', () => {
    for (let i = 0; i < 500; i++) run(ev({ type: 'shot', by: 1, x: 0, y: 0, ang: 0, gun: 'pistol', echo: false }), ev({ type: 'wallHit', x: i, y: 0, ang: 0 }));
    expect(fx.shells.length).toBeLessThanOrEqual(90);
    expect(fx.marks.length).toBeLessThanOrEqual(120);
    expect(fx.parts.length).toBeLessThanOrEqual(600);
  });
});
