import { expect, test, type Page } from '@playwright/test';

/** Reads the match the page is showing (dev hook), or null. */
const match = (p: Page) => p.evaluate(() => {
  const g = (window.__game?.() ?? null) as null | { state: string; slots: { name: string }[]; player: { x: number; y: number; name: string }; bots: { x: number; y: number; name: string; alive: boolean }[] };
  return g && { state: g.state, names: g.slots.map(s => s.name), me: { x: g.player.x, y: g.player.y, name: g.player.name },
    others: g.bots.map(b => ({ name: b.name, x: b.x, y: b.y, alive: b.alive })) };
});
async function guestName(p: Page){
  const chip = p.locator('.acct');
  await expect(chip).toBeVisible({ timeout: 10_000 });
  return (await chip.innerText()).replace(/Guest$/, '').trim();
}

test('two browsers find each other, play, and both reach the end screen', async ({ browser }) => {
  const errors: string[] = [];
  const tabs = await Promise.all([0, 1].map(async () => {
    const ctx = await browser.newContext(), page = await ctx.newPage();
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto('/');
    return page;
  }));
  const [a, b] = tabs;
  const [nameA, nameB] = [await guestName(a), await guestName(b)];
  expect(nameA).not.toBe(nameB);

  // both pick the lit ARENA (so each can see the other) and press Find match
  for (const p of tabs){
    await p.click('[data-act=mode][data-id=arena]');
    await expect(p.locator('[data-act=find]')).toHaveText('Find match: ARENA');
    await p.click('[data-act=find]');
    await expect(p.locator('#queue')).not.toHaveClass(/hidden/);
    await expect(p.locator('#queueTitle')).toBeInViewport();
    expect(await p.evaluate(() => { const r = document.getElementById('queueTitle')!.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.id; })).toBe('queueTitle');   // on top, not behind the menu
  }
  // 2 of 4 players: bots join after 15 s
  for (const p of tabs) await expect(p.locator('#queue')).toHaveClass(/hidden/, { timeout: 25_000 });
  await expect.poll(async () => (await match(a))?.state, { timeout: 10_000 }).toBe('play');
  await expect.poll(async () => (await match(b))?.state, { timeout: 10_000 }).toBe('play');
  const ma = (await match(a))!, mb = (await match(b))!;
  expect(ma.me.name).toBe(nameA); expect(mb.me.name).toBe(nameB);
  expect(ma.names).toContain(nameB); expect(mb.names).toContain(nameA);

  // A walks; B sees A move
  const seenByB = async () => (await match(b))!.others.find(o => o.name === nameA)!;
  const before = await seenByB();
  const startA = (await match(a))!.me;
  await a.keyboard.down(startA.x < 900 ? 'd' : 'a');
  await a.waitForTimeout(1200);
  await a.keyboard.up(startA.x < 900 ? 'd' : 'a');
  await a.waitForTimeout(400);
  const after = await seenByB(), endA = (await match(a))!.me;
  expect(Math.abs(endA.x - startA.x)).toBeGreaterThan(60);                       // A's own view moved
  expect(Math.abs(after.x - before.x)).toBeGreaterThan(60);                       // and B saw it
  expect(Math.hypot(after.x - endA.x, after.y - endA.y)).toBeLessThan(40);        // to (almost) the same place

  // both surrender through the Esc menu and get the end screen with server rewards
  for (const p of tabs){
    await p.keyboard.press('Escape');
    await expect(p.locator('#pause')).not.toHaveClass(/hidden/);
    await p.click('#ffBtn'); await p.click('#ffBtn');
    await expect(p.locator('#end')).not.toHaveClass(/hidden/, { timeout: 10_000 });
    await expect(p.locator('#endTitle')).toHaveText('Surrendered');
    await expect(p.locator('#endRewards')).toContainText('XP');
  }
  expect(errors).toEqual([]);
});

test('the upgrade cards stay up for the whole pick phase online', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await guestName(page);
  await page.click('[data-act=mode][data-id=blackout]');
  await page.click('[data-act=find]');
  await expect(page.locator('#queue')).toHaveClass(/hidden/, { timeout: 25_000 });      // a bot joins after 15 s
  await expect.poll(async () => (await match(page))?.state, { timeout: 10_000 }).toBe('play');
  await expect(page.locator('#pick')).not.toHaveClass(/hidden/, { timeout: 60_000 });   // the first loop ends
  await page.waitForTimeout(1500);
  await expect(page.locator('#pick')).not.toHaveClass(/hidden/);                         // still there: the server waits for us
  await page.keyboard.press('1');
  await expect(page.locator('#pick')).toHaveClass(/hidden/, { timeout: 10_000 });
  await expect.poll(async () => (await match(page))?.state, { timeout: 10_000 }).toBe('play');
});

test('Find match works even when pressed before the connection is ready', async ({ page }) => {
  await page.addInitScript(() => {                                   // the first game connection fails, so the socket has to retry
    const Real = window.WebSocket; let first = true;
    window.WebSocket = class extends Real { constructor(u: string | URL, p?: string | string[]){ if (String(u).endsWith('/play') && first){ first = false; super('ws://127.0.0.1:9/none'); } else super(u, p); } } as typeof WebSocket;
  });
  await page.goto('/');
  await guestName(page);
  await page.click('[data-act=find]');
  await expect(page.locator('#queueErr')).toHaveText('', { timeout: 8000 });
  await expect(page.locator('#queueTime')).not.toHaveText('0:00', { timeout: 5000 });
  await page.click('#queueCancel');
  await expect(page.locator('#queue')).toHaveClass(/hidden/);
});
