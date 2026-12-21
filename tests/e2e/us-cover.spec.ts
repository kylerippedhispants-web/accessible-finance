import { expect, test } from '@playwright/test';

test('U.S. ribbon and question paths connect to the U.S. budget, tax and retirement tools', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/us/');
  const ribbon = page.locator('.af-hero-art');
  const spending = ribbon.getByRole('link', { name: 'Spending Try the chart' });
  await spending.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#flow-example')).toBeFocused();
  await expect(page.locator('.af-flow-meta')).toHaveText('Monthly cash flow in U.S. dollars');
  await expect(page.locator('.af-flow-link')).toHaveAttribute('href', /cash-flow\.html\?edition=us/);
  await ribbon.getByRole('link', { name: 'Taxes Read a pay stub' }).press('Enter');
  await expect(page.locator('#taxes')).toBeFocused();
  await expect(page.locator('#taxes .us-action')).toHaveAttribute('href', 'tax-calculator.html');
  await expect(page.locator('.journey-steps a')).toHaveCount(4);
  await expect(page.locator('.us-accounts a')).toHaveCount(5);
  await expect(page.locator('.us-featured-grid a')).toHaveCount(3);
  await ribbon.getByRole('link', { name: 'Retirement FIRE Calculator' }).press('Enter');
  await expect(page).toHaveURL(/\/us\/fire.html#fire-planner$/);
  await expect(page.locator('#fire-planner')).toBeInViewport();
});

test('the U.S. FIRE link stays on the same row as search in the French desktop header', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('accessibleFinanceLanguage', 'fr'));
  await page.goto('/us/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr-CA');
  await page.evaluate(() => document.fonts.ready);
  const fire = page.locator('.nav-links [data-planner-link]');
  await expect(fire).toHaveText('Calculatrice FIRE');
  for (const width of [1024, 1101, 1248, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const search = await page.locator('.site-nav .af-search-trigger').boundingBox();
    const planner = await fire.boundingBox();
    expect(Math.abs(search!.y - planner!.y)).toBeLessThan(5);
  }
});

test('U.S. French cover stays in dollars américains and fits a phone', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('accessibleFinanceLanguage', 'fr'));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/us/index.html');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr-CA');
  await expect(page.locator('.af-flow-meta')).toContainText('dollars américains');
  await expect(page.locator('.af-budget-hint')).toContainText('dollars américains');
  await expect(page.locator('#af-flow-hundred')).toHaveAccessibleName(/100\sUSD/);
  await expect(page.locator('#guides')).toContainText('avantages sociaux');
  await expect(page.locator('#newsletter')).toContainText('Recevoir l’infolettre');
  await expect(page.locator('main')).not.toContainText(/\bCAD\b|dollars canadiens/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
