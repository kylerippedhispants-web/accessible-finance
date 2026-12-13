import { readdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
});

test('a reader on the U.S. cover keeps the right tools throughout the shared site', async ({ page }) => {
  await page.goto('/us/index.html');
  await page.locator('.nav-links').getByRole('link', { name: 'About', exact: true }).click();
  await expect(page).toHaveURL(/about\.html\?edition=us$/);
  for (const label of ['Editorial standards', 'Contact & corrections', 'Privacy', 'Glossary']) {
    await expect(page.locator('.region-trigger')).toHaveText('US');
    await expect(page.locator('.nav-logo')).toHaveAttribute('href', /\/us\/index.html$/);
    await expect(page.locator('footer [data-planner-link]')).toHaveAttribute('href', /us\/fire.html#fire-planner$/);
    await page.locator('footer').getByRole('link', { name: label, exact: true }).click();
    await expect(page).toHaveURL(/edition=us$/);
  }
  await page.locator('.region-trigger').click();
  await page.locator('[data-region-option="ca"]').click();
  await expect(page).toHaveURL(/glossary\.html\?edition=ca$/);
  await expect(page.locator('.nav-links [data-planner-link]')).toHaveAttribute('href', /\/planner\/$/);
});

test('six featured definitions lead to the full searchable glossary and old bookmarks still work', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/#glossary');
  const terms = page.locator('.term-item:visible');
  await expect(terms).toHaveCount(6);
  await expect(page.locator('[data-alpha="featured"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#glossSearch').fill('liquidity');
  await expect(page.locator('#term-liquidity')).toBeVisible();
  await page.locator('[data-alpha="featured"]').click();
  await expect(terms).toHaveCount(6);
  await page.locator('.glossary-all').click();
  await expect(page).toHaveURL(/glossary\.html$/);
  await expect(terms).toHaveCount(22);
  await page.locator('#glossSearch').fill('compound interest');
  await page.locator('#glossSearch').press('Enter');
  await expect(page.locator('#term-compound-interest')).toBeFocused();
  await page.goto('/#term-yield');
  await expect(page.locator('#term-yield')).toBeInViewport();
});

test('both FIRE calculators update French estimates and validation without changing inputs', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('accessibleFinanceLanguage', 'fr'));
  for (const [url, summary, currency] of [['/fire', '#fireCaption', 'CAD'], ['/us/fire', '#fireSummary', 'USD']]) {
    await page.goto(url);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr-CA');
    await page.locator('#annualSpending').fill('47500');
    await page.locator('#withdrawalRate').fill('3.5');
    await expect(page.locator(summary)).toContainText('47 500 ' + currency);
    await expect(page.locator(summary)).toContainText('3,5 %');
    await page.locator('#targetAge').fill('19');
    await expect(page.locator('#targetAge-error')).toContainText('âge actuel');
    await expect(page.locator('#projectionRows')).toContainText('correction');
    // With these inputs the goal is already met by age 65, so that row
    // displays the success label instead of the target-age label.
    await page.locator('#targetAge').fill('40');
    await expect(page.locator('#annualSpending')).toHaveValue('47500');
    await expect(page.locator('#projectionRows')).toContainText('Âge visé');
    await page.locator('#targetAge').fill('65');
    await expect(page.locator('#projectionRows')).toContainText(/Cible (de base )?atteinte/);
  }
});

test('every guide and learning path renders French without a translation service', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => localStorage.setItem('accessibleFinanceLanguage', 'fr'));
  const failures: string[] = [];
  page.on('pageerror', error => failures.push(error.message));
  page.on('request', request => { if (request.url().includes('translate.google.com')) failures.push(page.url()); });
  const files = readdirSync('guides').filter(name => name.endsWith('.html')).map(name => '/guides/' + name);
  for (const path of ['/start-here', '/glossary', '/us/accounts', ...files]) {
    await page.goto(path);
    await expect(page.locator('html'), path).toHaveAttribute('lang', 'fr-CA');
    await expect(page.locator('.wordmark')).toHaveText('Accessible Finance');
    await expect(page.locator('main'), path).not.toContainText(/\b(FHSA|TFSA|RRSP|CAF|devis)\b|Finance accessible|Affaires provinciales/);
    if (path.startsWith('/guides/')) {
      await expect(page.locator('.guide-visual dl')).toBeVisible();
      await expect(page.locator('.reader-toggle')).toContainText('Options de lecture');
    }
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path).toBe(true);
  }
  expect(failures).toEqual([]);
});
