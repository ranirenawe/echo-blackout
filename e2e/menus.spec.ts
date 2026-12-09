import { expect, test } from '@playwright/test';

test('menu -> match -> pause -> surrender -> results -> menu', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/');
  await expect(page.locator('#hubInner')).toContainText('Loadout');

  await page.click('[data-act=play]');
  await expect(page.locator('#hub')).toHaveClass(/hidden/);
  await page.waitForTimeout(300);

  await page.keyboard.press('Escape');
  await expect(page.locator('#pause')).not.toHaveClass(/hidden/);
  // Esc still works after touching a volume slider
  await page.locator('#pauseSettings input[type=range]').first().focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('#pause')).toHaveClass(/hidden/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#pause')).not.toHaveClass(/hidden/);

  await page.click('#ffBtn');
  await expect(page.locator('#ffBtn')).toHaveText('Click again to surrender');
  await page.click('#ffBtn');

  await expect(page.locator('#end')).not.toHaveClass(/hidden/);
  await expect(page.locator('#endTitle')).toHaveText('Surrendered');
  await page.click('#menuBtn');
  await expect(page.locator('#hub')).not.toHaveClass(/hidden/);
  expect(errors).toEqual([]);
});

test('shop items cannot be bought without coins', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => { localStorage.clear(); });
  await page.reload();
  await page.click('[data-act=tab][data-id=shop]');
  const buyable = await page.$$eval('[data-act=buy],[data-act=buyskill]', bs => bs.filter(b => !(b as HTMLButtonElement).disabled).length);
  expect(buyable).toBe(0);
});

test('pick screen appears after a loop, and picking starts the next loop', async ({ page }) => {
  await page.goto('/');
  await page.click('[data-act=play]');
  await page.waitForTimeout(300);
  await page.evaluate(() => { (window.__game!() as { tick: number }).tick = 1799; });
  await expect(page.locator('#pick')).toBeVisible({ timeout: 3000 });
  await expect(page.locator('#cards button')).toHaveCount(3);
  await page.keyboard.press('1');
  await expect(page.locator('#pick')).toBeHidden();
  await expect.poll(() => page.evaluate(() => (window.__game!() as { loop: number }).loop), { timeout: 3000 }).toBe(2);
});
