import { expect, test } from '@playwright/test';

/**
 * Soak test: plays full matches in every mode with bots on both sides (the player is
 * driven by the same AI), stepping the simulation as fast as possible and checking
 * game invariants on every tick.
 */
test('bot-vs-bot matches in every mode keep the game state valid', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/');
  await page.waitForFunction(() => !!window.__dbg);

  const issues = await page.evaluate(({ matches, queues }) => {
    type Any = any;
    const dbg = window.__dbg as Any, game = window.__game as () => Any, profile = window.__profile as () => Any;
    const found: string[] = [], add = (msg: string) => { if (!found.includes(msg)) found.push(msg); };
    window.__autopilot = true;
    for (let m = 0; m < matches; m++) {
      const q = queues[m % queues.length], P = profile();
      P.skillsOwned = ['dash', 'phase', 'rewind', 'decoy', 'blackout', 'barrier']; P.skill = P.skillsOwned[m % 6];
      dbg.newMatch(q);
      let i = 0;
      for (; i < 80000 && game().state !== 'over'; i++) {
        const G = game();
        if (G.state === 'pick') dbg.choose(Math.floor(Math.random() * 3));
        dbg.tick();
        if (G.state !== 'play') continue;
        const [W, H] = dbg.size(), R = dbg.R;
        for (const e of [G.player, ...G.bots, ...G.echoes, ...G.decoys]) {
          if (![e.x, e.y, e.ang].every(Number.isFinite)) add(`${q}: NaN position`);
          if (!e.alive) continue;
          if (!e.isDecoy && !(e.hp > 0)) add(`${q}: alive with no HP`);
          if (e.x < R - 1 || e.y < R - 1 || e.x > W - R + 1 || e.y > H - R + 1) add(`${q}: out of bounds`);
          if (!(e.phaseT > 0) && dbg.inWall(e.x, e.y)) add(`${q}: inside a wall`);
          if (e.charges < 0) add(`${q}: negative skill charges`);
        }
        for (const slot of new Set(G.echoRecs.map((r: Any) => r.slot)))
          if (G.echoRecs.filter((r: Any) => r.slot === slot).length > 3) add(`${q}: more than 3 echoes`);
        if (G.mode !== 'arena' && G.tick > 1800 + 120) add(`${q}: loop ran past its time limit`);
      }
      if (game().state !== 'over') add(`${q}: match did not finish`);
      document.getElementById('end')!.classList.add('hidden');
    }
    window.__autopilot = false;
    return found;
  }, { matches: 10, queues: ['blackout', 'arena', 'solo', 'duo', 'squad'] });

  expect(issues).toEqual([]);
  expect(errors).toEqual([]);
});
