import { expect, test } from '@playwright/test';

test.beforeEach(async ({ context, baseURL }) => {
  const localOrigin = new URL(baseURL!).origin;
  await context.route('**/*', (route) => {
    if (new URL(route.request().url()).origin === localOrigin) return route.continue();
    return route.abort();
  });
});

test('a missing nested URL still loads the branded error page and its recovery links', async ({ page }) => {
  const failedAssets: string[] = [];
  page.on('response', response => {
    if (!response.request().isNavigationRequest() && response.status() >= 400) failedAssets.push(response.url());
  });
  const response = await page.goto('/guides/missing/example');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
  await expect(page.locator('.af-search-trigger')).toBeVisible();
  const link = page.getByRole('link', { name: /Browse all 42 financial guides/ });
  await link.focus();
  await link.press('Enter');
  await expect(page).toHaveURL(/\/articles(?:\.html)?$/);
  expect(failedAssets).toEqual([]);
});

for (const { path, edition } of [
  { path: '/guides/compound-interest.html', edition: 'Canada' },
  { path: '/us/accounts.html', edition: 'United States' },
  { path: '/cash-flow.html?edition=us', edition: 'United States' },
]) {
  test(`a first visit to ${path} uses its edition without blocking the page`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(path);
    await expect(page).toHaveURL(new URL(path, baseURL!).href);
    await expect(page.locator('main').getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: `Edition: ${edition}. Choose edition`, exact: true })).toBeVisible();
    await expect(page.locator('.region-overlay')).toHaveCount(0);
    await expect(page.locator('body')).not.toHaveClass(/region-dialog-open/);
    expect(await page.evaluate(() => localStorage.getItem('accessibleFinanceRegion'))).toBeNull();
  });
}

test('a remembered edition follows shared guides while Canadian account guides keep Canadian links', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/guides/tfsa-vs-rrsp.html');
  await page.getByRole('button', { name: 'Edition: Canada. Choose edition', exact: true }).click();
  await page.getByRole('option', { name: /United States/ }).click();
  await expect(page).toHaveURL(new URL('/us/index.html', baseURL!).href);
  expect(await page.evaluate(() => localStorage.getItem('accessibleFinanceRegion'))).toBe('us');

  await page.goto('/guides/compound-interest.html');
  await expect(page).toHaveURL(new URL('/guides/compound-interest.html', baseURL!).href);
  await expect(page.getByRole('button', { name: 'Edition: United States. Choose edition', exact: true })).toBeVisible();
  await expect(page.locator('.nav-links [data-planner-link]')).toHaveAttribute('href', /us\/fire\.html#fire-planner$/);
  await page.goto('/guides/tfsa-vs-rrsp.html');
  await expect(page.getByRole('button', { name: 'Edition: Canada. Choose edition', exact: true })).toBeVisible();
  await expect(page.locator('.nav-links [data-planner-link]')).toHaveAttribute('href', /\/planner\/$/);
  await page.goto('/');
  await expect(page).toHaveURL(new URL('/us/index.html', baseURL!).href);
  await page.getByRole('button', { name: 'Edition: United States. Choose edition', exact: true }).click();
  await page.getByRole('option', { name: /Canada/ }).click();
  await expect(page).toHaveURL(new URL('/index.html', baseURL!).href);
  expect(await page.evaluate(() => localStorage.getItem('accessibleFinanceRegion'))).toBe('ca');
});

test('guide search combines with the selected topic and recovers from an empty result', async ({ page }) => {
  await page.goto('/articles.html?cat=canadian');
  const search = page.getByRole('searchbox', { name: 'Search guides', exact: true });
  const results = page.getByRole('status');
  const visibleCards = page.locator('#articlesGrid .card:visible');
  await expect(page.getByRole('button', { name: 'Canadian', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(results).toHaveText('Showing 7 of 7 guides.');

  await search.fill('  TfSa  ');
  await expect(results).toHaveText('Showing 3 of 3 guides.');
  await expect(visibleCards).toHaveCount(3);
  await expect(page.locator('.featured-wrap')).toBeHidden();
  expect(await visibleCards.evaluateAll((cards) => cards.every((card) => (card as HTMLElement).dataset.cat === 'canadian'))).toBe(true);

  await page.getByRole('button', { name: 'Money Systems', exact: true }).click();
  await expect(search).toHaveValue('  TfSa  ');
  await expect(results).toHaveText('No guides match. Try another search or clear the filters.');
  await expect(page.locator('#emptyState')).toBeVisible();
  await expect(visibleCards).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Load More Guides', exact: true })).toBeHidden();

  await page.getByRole('button', { name: 'Clear search and filters', exact: true }).click();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await expect(results).toHaveText('Showing 10 of 42 guides.');
  await expect(page.getByRole('button', { name: 'All Topics', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#emptyState')).toBeHidden();
  await page.getByRole('button', { name: 'Money Systems', exact: true }).click();
  await expect(results).toHaveText('Showing 1 of 1 guide.');
  await expect(page.locator('#emptyState')).toBeHidden();
  await expect(visibleCards).toHaveCount(1);
  await expect(visibleCards.first()).toContainText('Budgeting for People Who Hate Budgeting');
  await page.getByRole('button', { name: 'All Topics', exact: true }).click();
  await search.fill('compound interest');
  await expect(results).toHaveText('Showing 1 of 1 guide.');
  await expect(visibleCards).toHaveCount(1);
  await expect(visibleCards.first()).toContainText('Compound Interest');
  await search.fill('investment fees');
  await expect(visibleCards.filter({ hasText: 'Investment Fees: Their Long-Term Cost' })).toHaveCount(1);
});

test('loading more guides preserves keyboard reading order through the final page', async ({ page }) => {
  await page.goto('/articles.html?cat=unknown-topic');
  const results = page.getByRole('status');
  const visibleCards = page.locator('#articlesGrid .card:visible');
  await expect(results).toHaveText('Showing 10 of 42 guides.');
  await expect(visibleCards).toHaveCount(9);
  await expect(page.locator('.featured-wrap')).toBeVisible();
  await page.getByRole('button', { name: 'Load More Guides', exact: true }).click();
  await expect(results).toHaveText('Showing 19 of 42 guides.');
  await expect(visibleCards).toHaveCount(18);
  await expect(visibleCards.nth(9)).toBeFocused();
  await expect(visibleCards.nth(9)).toBeInViewport();
  await visibleCards.nth(9).press('Enter');
  await expect(page).toHaveURL(/\/guides\//);
  await page.goBack();
  await expect(results).toHaveText('Showing 19 of 42 guides.');
  const loadMore = page.getByRole('button', { name: 'Load More Guides', exact: true });
  for (const firstNewIndex of [18, 27, 36]) {
    await loadMore.focus();
    await page.keyboard.press('Enter');
    await expect(visibleCards.nth(firstNewIndex)).toBeFocused();
    await expect(visibleCards.nth(firstNewIndex)).toBeInViewport();
    expect(await visibleCards.nth(firstNewIndex).evaluate((card) =>
      card.getBoundingClientRect().top >= document.querySelector('.site-nav')!.getBoundingClientRect().bottom,
    )).toBe(true);
  }
  await expect(results).toHaveText('Showing 42 of 42 guides.');
  await expect(loadMore).toBeHidden();
  await page.getByRole('searchbox', { name: 'Search guides', exact: true }).fill('speculating');
  await expect(results).toHaveText('Showing 1 of 1 guide.');
  await expect(visibleCards).toHaveCount(0);
  await expect(page.locator('.featured-wrap')).toBeVisible();
  await expect(page.locator('#emptyState')).toBeHidden();
});

test('mobile navigation keeps focus on its first disclosure and preserves nested Escape behavior', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/articles.html');
  const menuButton = page.getByRole('button', { name: 'Open menu', exact: true });
  await menuButton.click();
  const menu = page.getByRole('dialog', { name: 'Mobile navigation', exact: true });
  const learn = menu.locator('summary').filter({ hasText: /^Learn$/ });
  // The modal keeps focus on the close button even if the page requests focus.
  await page.locator('main').focus();
  await expect(menu.getByRole('button', { name: 'Close menu' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(learn).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(menu.getByRole('link', { name: 'Start with the basics', exact: true })).toBeFocused();
  await expect(menu.getByRole('link', { name: 'All guides', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.keyboard.press('Escape');
  await expect(learn).toBeFocused();
  await expect(menu.getByRole('link', { name: 'Start with the basics', exact: true })).toBeHidden();
  await expect(menu).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(menu.locator('summary').filter({ hasText: /^Tools$/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(menuButton).toBeFocused();
});

test('topic, reading level and search combine and survive a return from a guide', async ({ page }) => {
  await page.goto('/articles?cat=beginner');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const search = page.getByRole('searchbox', { name: 'Search guides' });
  const cards = page.locator('#articlesGrid .card:visible');
  await button('Canadian').click();
  await expect(button('Beginner')).toHaveAttribute('aria-pressed', 'true');
  await expect(button('Canadian')).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(3);
  await expect(page).toHaveURL(/cat=canadian&level=beginner/);
  await search.fill('tfsa');
  await expect(cards).toHaveCount(1);
  await cards.first().press('Enter');
  await expect(page).toHaveURL(/tfsa-explained(?:\.html)?$/);
  await page.goBack();
  await expect(search).toHaveValue('tfsa');
  await expect(cards).toHaveCount(1);
  await button('All levels').click();
  await expect(button('Canadian')).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(3);
  await page.reload();
  await expect(search).toHaveValue('tfsa');
  await expect(cards).toHaveCount(3);
});

test('the tablet menu can scroll to its last action without scrolling the page', async ({ page }) => {
  await page.setViewportSize({ width: 1023, height: 500 });
  await page.goto('/articles.html');
  await page.getByRole('button', { name: 'Open menu', exact: true }).click();
  const menu = page.getByRole('dialog', { name: 'Mobile navigation', exact: true });
  await expect(menu).toBeVisible();
  await menu.getByText('Tools', { exact: true }).click();
  expect(await menu.evaluate((element) => getComputedStyle(element).overflowY)).toBe('auto');
  expect(await menu.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
  const lastAction = menu.getByRole('link', { name: 'Subscribe', exact: true });
  await lastAction.scrollIntoViewIfNeeded();
  await expect(lastAction).toBeInViewport();
  expect(await menu.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await lastAction.click();
  await expect(page.getByRole('button', { name: 'Close newsletter signup', exact: true })).toBeVisible();
  await expect(page.locator('#hamburger')).toHaveAttribute('aria-expanded', 'false');
});

test('phone readers see the topic scroll hint and can reach the final filter', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/articles.html');
  await expect(page.getByText('Scroll for more topics and reading levels', { exact: false })).toBeVisible();
  const filters = page.getByRole('group', { name: 'Filter guides', exact: true });
  expect(await filters.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  await filters.getByRole('button', { name: 'Intermediate', exact: true }).click();
  await expect(filters.getByRole('button', { name: 'Intermediate', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
