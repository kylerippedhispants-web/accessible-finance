import { expect, test } from '@playwright/test';

test.beforeEach(async ({ context, baseURL, page }) => {
  await context.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL!).origin
    ? route.continue() : route.abort());
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

for (const width of [320, 375, 768, 1280]) {
  test('interior page text has room to reflow at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    for (const path of ['/topic', '/journal', '/start-here', '/glossary', '/contact', '/privacy', '/editorial-policy', '/disclaimer', '/404']) {
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      const issues = await page.evaluate(() => {
        const problems: string[] = [];
        if (document.documentElement.scrollWidth > innerWidth) problems.push('page overflow');
        for (const node of document.querySelectorAll<HTMLElement>('main .guide-body, main .path-intro, .term-item:not([hidden]), main .alpha-nav, main .legal-body')) {
          if (node.clientWidth < 150 || node.scrollWidth > node.clientWidth + 1) problems.push(node.className);
        }
        for (const link of document.querySelectorAll('main .page-actions a')) {
          if (link.getBoundingClientRect().height > 90) problems.push('oversized action');
        }
        return problems;
      });
      expect(issues, path).toEqual([]);
    }
  });
}

test('the French FIRE cards keep long words intact across desktop widths', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('accessibleFinanceLanguage', 'fr'));
  await page.goto('/us/fire');
  const title = page.locator('.pillar-card h3').filter({ hasText: 'Revenus complémentaires' });
  await expect(title).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [900, 1100, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const lines = await title.evaluate(el => {
      const text = el.firstChild!;
      const word = document.createRange();
      word.setStart(text, text.textContent!.indexOf('complémentaires'));
      word.setEnd(text, text.textContent!.length);
      return word.getClientRects().length;
    });
    expect(lines, String(width)).toBe(1);
  }
});

test('the French U.S. account limits keep the original amounts and identify the currency', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/us/accounts');
  const limits = page.locator('.limit-card strong');
  const original = await limits.allTextContents();
  expect(original).toHaveLength(4);
  await page.evaluate(() => localStorage.setItem('accessibleFinanceLanguage', 'fr'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr-CA');
  const format = new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  await expect(limits).toHaveText(original.map(text => format.format(Number(text.replace(/[$,]/g, '')))));
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 812 });
    expect(await limits.evaluateAll(elements => elements.every(el =>
      el.scrollWidth <= el.clientWidth + 1 && el.clientHeight < 1.5 * parseFloat(getComputedStyle(el).lineHeight)
    )), String(width)).toBe(true);
    if (width >= 1024) {
      const tops = await limits.evaluateAll(elements => elements.map(el => el.getBoundingClientRect().top));
      expect(tops[0]).toBe(tops[1]);
    }
  }
  await page.evaluate(() => localStorage.setItem('accessibleFinanceLanguage', 'en'));
  await page.reload();
  await expect(limits).toHaveText(original);
});

test('definition permalinks work from the keyboard and keep the translated term', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/glossary.html');
  const search = page.locator('#glossSearch');
  await search.fill('no matching text here');
  await expect(page.locator('#glossEmpty')).toBeVisible();
  await search.fill('compound interest');
  await expect(page.locator('#glossEmpty')).toBeHidden();
  const definition = page.locator('#term-compound-interest');
  await definition.getByRole('link', { name: /Link to the definition of Compound Interest/ }).press('Enter');
  await expect(page).toHaveURL(/#term-compound-interest$/);
  await expect(definition).toBeFocused();
  await page.evaluate(() => localStorage.setItem('accessibleFinanceLanguage', 'fr'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr-CA');
  await expect(definition.getByRole('link')).toHaveAccessibleName(/^Lien vers la définition de /);
  await expect(definition).toBeInViewport();
});

test('the new document index follows the existing headings and moves focus to the requested section', async ({ page }) => {
  for (const path of ['/privacy', '/editorial-policy', '/disclaimer']) {
    await page.goto(path);
    const index = page.getByRole('navigation', { name: 'On this page', exact: true });
    const headings = page.locator('.legal-body section > h2');
    await expect(index.locator('a')).toHaveText(await headings.allTextContents());
    await index.locator('a').last().press('Enter');
    await expect(headings.last()).toBeFocused();
    await expect(headings.last()).toBeInViewport();
  }
});

test('standalone app policy pages have no advertising or site JS', async ({ page }) => {
  for (const path of ['/accessible-money-privacy', '/stock-tracker-privacy', '/finance-dashboard-privacy',
    '/moneyrun-privacy', '/tidepost-privacy', '/tidepost-ads-privacy', '/tidepost-ads-privacy-1-27-1']) {
    await page.goto(path);
    await expect(page.locator('main h1')).toHaveCSS('font-family', /Instrument Serif/);
    await expect(page.locator('script[src], iframe')).toHaveCount(0);
  }
});
