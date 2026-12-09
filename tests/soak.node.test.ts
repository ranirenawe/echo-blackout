import { describe, expect, it } from 'vitest';
import { LOOP_TICKS, R } from '../shared/config/constants';
import { afterRound, createMatch } from '../shared/sim/match';
import { tick } from '../shared/sim/tick';
import { choosePick, resolvePickPhase } from '../shared/sim/upgrades';
import { inWall } from '../shared/world/geometry';

/**
 * Plays full bot-vs-bot matches in every mode in Node, checking game invariants every tick.
 * (The same checks as e2e/soak.spec.ts, without a browser.)
 */
describe('headless soak test', () => {
  const queues = ['blackout', 'arena', 'solo', 'duo', 'squad'];
  for (let seed = 1; seed <= 10; seed++){
    const queue = queues[(seed - 1) % queues.length];
    it(`${queue} match, seed ${seed}, keeps the game state valid`, () => {
      const g = createMatch({ queue, seed, humans: [{ name: 'YOU', loadout: { nodes: [], gun: 'pistol', skill: ['dash','phase','rewind','decoy','blackout','barrier'][seed % 6] }, trail: 'none', look: null, slot: 0 }] });
      const issues = new Set<string>();
      for (let i = 0; i < 80_000 && g.state !== 'over'; i++){
        if (g.state === 'pick'){ choosePick(g, 0, i % 3); resolvePickPhase(g); }
        if (g.state === 'replay') afterRound(g);
        tick(g, new Map());
        g.events.length = 0;
        if (g.state !== 'play') continue;
        for (const e of [g.player, ...g.bots, ...g.echoes, ...g.decoys]){
          if (![e.x, e.y, e.ang].every(Number.isFinite)) issues.add('NaN position');
          if (!e.alive) continue;
          if (!e.isDecoy && !(e.hp > 0)) issues.add('alive with no HP');
          if (e.x < R - 1 || e.y < R - 1 || e.x > g.world.w - R + 1 || e.y > g.world.h - R + 1) issues.add('out of bounds');
          if (!(e.phaseT > 0) && inWall(g.world, e.x, e.y)) issues.add('inside a wall');
          if ('charges' in e && e.charges < 0) issues.add('negative skill charges');
        }
        for (const slot of new Set(g.echoRecs.map(r => r.slot)))
          if (g.echoRecs.filter(r => r.slot === slot).length > 3) issues.add('more than 3 echoes');
        if (g.mode !== 'arena' && g.tick > LOOP_TICKS + 120) issues.add('loop ran past its time limit');
      }
      expect([...issues]).toEqual([]);
      expect(g.state).toBe('over');
    });
  }
});
