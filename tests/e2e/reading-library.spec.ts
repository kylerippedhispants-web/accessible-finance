import { expect, test } from '@playwright/test';

const key = 'accessibleFinanceLearningV1';

test.beforeEach(async ({ context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
});

test('bookmarks are explicit and history resumes the last section without storing financial details', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/guides/tfsa-vs-rrsp?unwanted=1234');
  expect(await page.evaluate(k => localStorage.getItem(k), key)).toBeNull();
  const save = page.locator('.af-save-guide');
  await save.press('Enter');
  await expect(save).toHaveAttribute('aria-pressed', 'true');
  const summary = page.locator('.af-learning summary');
  await summary.press('Enter');
  const remember = page.getByLabel('Remember my place and recent calculators');
  await expect(remember).not.toBeChecked();
  await remember.check();
  await page.keyboard.press('Escape');
  await expect(summary).toBeFocused();
  await page.locator('#worked-example').evaluate(node => node.scrollIntoView({ behavior: 'instant', block: 'start' }));
  await expect.poll(() => page.evaluate(k => localStorage.getItem(k), key)).toContain('"section":"worked-example"');
  await page.goto('/cash-flow?edition=us&other=1234');
  await page.locator('#income-amount-0').fill('19283');
  const data = await page.evaluate(k => localStorage.getItem(k), key);
  expect(data).not.toMatch(/1234|19283|unwanted|other/);
  await page.goto('/');
  await page.getByRole('link', { name: /Continue reading/ }).click();
  await expect(page).toHaveURL(/tfsa-vs-rrsp\.html#worked-example$/);
  await expect(page.locator('#worked-example')).toBeInViewport();
  await page.goto('/articles.html');
  await summary.click();
  await expect(page.locator('.af-learning a[href*="edition=us"]')).toHaveText('Cash flow (US)');
  await remember.uncheck();
  await expect(page.locator('.af-learning a')).toHaveCount(1);
  await page.locator('.af-learning a').click();
  await expect(save).toHaveAttribute('aria-pressed', 'true');
  await save.press('Space');
  await expect(save).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(k => localStorage.getItem(k), key)).toBeNull();
});

test('optional learning path progress is private, bilingual, persistent and erasable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 812 });
  await page.goto('/start-here.html');
  await expect(page.locator('.af-path-check:visible')).toHaveCount(0);
  await page.getByLabel('Track steps on this device').check();
  await page.locator('#spending .af-path-check input').first().check();
  await expect(page.locator('#spending .af-path-count')).toHaveText('1 of 3 complete');
  await page.evaluate(() => localStorage.setItem('accessibleFinanceLanguage', 'fr'));
  await page.reload();
  await expect(page.locator('#spending .af-path-count')).toHaveText('1 sur 3 terminées');
  await expect(page.locator('#spending .af-path-check input').first()).toBeChecked();
  await page.locator('.af-learning summary').click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Effacer mes données d’apprentissage' }).click();
  await expect(page.locator('.af-path-check:visible')).toHaveCount(0);
  expect(await page.evaluate(k => localStorage.getItem(k), key)).toBeNull();
});

test('weekly concepts point to the selected edition even with bad storage', async ({ page }) => {
  await page.addInitScript(k => localStorage.setItem(k, '{broken'), key);
  await page.goto('/');
  await expect(page.locator('.af-weekly a')).toHaveAttribute('href', /^\/guides\/[a-z-]+\.html$/);
  await page.goto('/us/');
  await expect(page.locator('.af-weekly a')).toHaveAttribute('href', /^\/us\/accounts\.html#/);
  await page.locator('.af-weekly a').click();
  await expect(page.locator('.account-detail-section:target')).toBeInViewport();
});
