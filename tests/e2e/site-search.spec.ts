import { expect, test } from '@playwright/test';

test.beforeEach(async ({ context, baseURL }) => {
  await context.route('**/*', route => (
    new URL(route.request().url()).origin === new URL(baseURL!).origin ? route.continue() : route.abort()
  ));
});

test('a reader can search from a guide, recover from an empty result and open a tool by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/guides/tfsa-explained');
  const trigger = page.getByRole('button', { name: 'Search Accessible Finance' });
  await trigger.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Search Accessible Finance' });
  const field = dialog.getByRole('searchbox', { name: 'Search guides, tools and definitions' });
  await expect(field).toBeFocused();
  await field.fill('nonsense-zzzzz');
  await expect(dialog.getByRole('status')).toContainText('No matches');
  await field.fill('cash flow');
  await field.press('Tab');
  const link = dialog.getByRole('link', { name: /Cash-flow planner.*Canada/ });
  await expect(link).toBeFocused();
  await link.press('Enter');
  await expect(page).toHaveURL(/cash-flow\.html\?edition=ca/);
});

for (const [path, destination] of [
  ['/', '/fire.html#fire-calculator'],
  ['/us/', '/us/fire.html#fire-planner'],
]) {
  test(`searching for the FIRE Calculator finds the same tool as the hero on ${path}`, async ({ page }) => {
    await page.goto(path);
    await page.getByRole('button', { name: 'Previous goal' }).click();
    const cta = page.locator('.af-home-hero').getByRole('link', { name: 'FIRE Calculator', exact: true });
    await expect(cta).toBeVisible();
    const target = new URL(destination, page.url()).href;
    await expect(cta).toHaveJSProperty('href', target);
    await page.getByRole('button', { name: 'Search Accessible Finance' }).click();
    const dialog = page.locator('#af-search');
    for (const term of ['FIRE planner', 'FIRE calculator']) {
      await dialog.getByRole('searchbox').fill(term);
      await expect(dialog.locator('ul a').first()).toHaveAttribute('href', target);
      await expect(dialog.locator('ul a[href$="/planner/"]')).toHaveCount(0);
    }
  });
}

test('homepage search takes a question directly to the matching definition', async ({ page }) => {
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Search Accessible Finance' });
  await trigger.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Search Accessible Finance' });
  await dialog.getByRole('searchbox').fill('What is market capitalization?');
  const definition = dialog.getByRole('link', { name: 'Market Capitalization Glossary definition' });
  await definition.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/glossary\.html#term-market-capitalization$/);
  await expect(page.locator('#term-market-capitalization')).toBeFocused();
});

test('search preserves edition and returns focus after Escape', async ({ page }) => {
  await page.goto('/us/');
  const trigger = page.getByRole('button', { name: 'Search Accessible Finance' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Search Accessible Finance' });
  await expect(dialog.getByRole('searchbox')).toHaveAttribute('placeholder', 'What is a Roth IRA?');
  await dialog.getByRole('searchbox').fill('income tax');
  await expect(dialog.getByRole('link', { name: /U.S. income tax estimate/ })).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Canadian income tax estimate', exact: false })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});

test('the French US search keeps the field and close control in reach on a zoomed phone', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('accessibleFinanceLanguage', 'fr'));
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/us/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr-CA');
  await page.evaluate(() => document.documentElement.style.fontSize = '200%');
  await page.locator('.af-search-trigger').click();
  const dialog = page.locator('#af-search');
  const input = dialog.getByRole('searchbox');
  await expect(input).toHaveAttribute('placeholder', 'Roth IRA');
  await expect(input).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole('button', { name: 'Fermer la recherche' })).toBeInViewport({ ratio: 1 });
  await input.fill('Roth IRA');
  await expect(dialog.locator('a[href*="us/accounts"]').first()).toBeVisible();
});

test('search opens an app on its showcase page in the current edition', async ({ page }) => {
  await page.goto('/us/accounts');
  await page.getByRole('button', { name: 'Search Accessible Finance' }).click();
  const dialog = page.getByRole('dialog', { name: 'Search Accessible Finance' });
  await dialog.getByRole('searchbox').fill('stock tracker');
  await dialog.getByRole('link', { name: 'Stock Tracker App', exact: true }).click();
  await expect(page).toHaveURL(/\/apps(?:\.html)?\?edition=us#stock-tracker$/);
  await expect(page.locator('#stock-tracker')).toBeInViewport();
});

test('search distinguishes Money Run on Google Play from the Rainy Day Run preview', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  for (const query of ['moneyrun', 'money run', 'rainy day run']) {
    const preview = query === 'rainy day run';
    await page.getByRole('button', { name: 'Search Accessible Finance' }).click();
    const dialog = page.locator('#af-search');
    await dialog.getByRole('searchbox').fill(query);
    const name = preview ? 'Rainy Day Run Game preview' : 'Money Run App';
    await dialog.getByRole('link', { name, exact: true }).click();
    await expect(page.locator(preview ? '#rainy-day-run' : '#moneyrun')).toBeInViewport();
  }
});

test('a direct definition link honors the destination with a saved US edition', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('accessibleFinanceRegion', 'us'));
  await page.goto('/index.html#term-portfolio');
  await expect(page).toHaveURL(/index\.html#term-portfolio$/);
  await expect(page.locator('#term-portfolio')).toBeInViewport();
});

test('opening search from the mobile header closes the menu and restores focus to search', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/about');
  const menu = page.locator('#hamburger');
  const trigger = page.getByRole('button', { name: 'Search Accessible Finance' });
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await trigger.click();
  await expect(page.getByRole('dialog', { name: 'Search Accessible Finance' })).toBeVisible();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});
