import { expect, test } from '@playwright/test';

test.beforeEach(async ({ context, baseURL }) => {
  await context.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL!).origin
    ? route.continue() : route.abort());
});

for (const [home, destination, heading, french] of [
  ['/', '/earn.html', 'Offers in Canada.', 'Offres au Canada.'],
  ['/us/', '/us/rewards.html', 'Offers in the U.S.', 'Offres aux États-Unis.'],
]) {
  test(`Offers follows About in both menus and opens the correct edition from ${home}`, async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.goto(home);
    const desktop = page.locator('.nav-links');
    const mobile = page.locator('#mobile-menu');
    for (const menu of [desktop, mobile]) {
      await expect(menu.locator('[data-region-rewards]')).toHaveCount(1);
      const offers = menu.locator('a[href*="about.html"] + a[data-region-rewards]');
      await expect(offers).toHaveText('Offers');
      expect(new URL(await offers.evaluate(el => (el as HTMLAnchorElement).href)).pathname).toBe(destination);
    }
    await desktop.getByText('About', { exact: true }).focus();
    await page.keyboard.press('Tab');
    await expect(desktop.getByRole('link', { name: 'Offers' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('h1')).toHaveText(heading);
    const active = desktop.locator('a[aria-current="page"]');
    await expect(active).toHaveText('Offers');
    await page.locator('.site-nav [data-language-button]').click();
    await page.locator('.site-nav [data-language-option="fr"]').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr-CA');
    await expect(active).toHaveText('Offres');
    await expect(page.locator('h1')).toHaveText(french);
    await page.evaluate(() => document.fonts.ready);
    const search = await page.locator('.site-nav .af-search-trigger').boundingBox();
    const link = await active.boundingBox();
    expect(Math.abs(search!.y - link!.y)).toBeLessThan(5);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.locator('#hamburger').click();
    await expect(mobile.locator('a[aria-current="page"]')).toHaveText('Offres');
    await expect(mobile.getByRole('link', { name: 'Offres' })).toBeInViewport();
  });
}

test('short desktop menus scroll internally and return focus to their triggers', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 260 });
  await page.goto('/');
  const tools = page.locator('.nav-links .nav-group').last();
  await tools.locator('summary').press('Enter');
  await tools.locator('a').last().focus();
  await expect(tools.locator('a').last()).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(tools.locator('summary')).toBeFocused();
  const language = page.locator('.site-nav [data-language-button]');
  await language.press('Enter');
  await page.keyboard.press('End');
  await expect(page.locator('.site-nav .language-option').last()).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(language).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('edition selection starts at the active edition and Tab exits the list', async ({ page }) => {
  await page.goto('/us/');
  const edition = page.locator('[data-region-trigger]');
  await edition.press('Enter');
  await expect(page.locator('[data-region-option="us"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(edition).toBeFocused();
  await edition.press('ArrowUp');
  await page.keyboard.press('Home');
  await expect(page.locator('[data-region-option="ca"]')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('.site-nav [data-language-button]')).toBeFocused();
  await expect(page.locator('.region-menu')).toBeHidden();
});

test('the drawer keeps its close button and expanded language choices reachable', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 600 });
  await page.goto('/');
  await page.locator('#hamburger').click();
  const drawer = page.locator('#mobile-menu');
  await drawer.locator('.nav-group summary').last().click();
  await drawer.locator('[data-language-button]').click();
  await expect(drawer.locator('.language-option').last()).toBeInViewport({ ratio: 1 });
  await expect(drawer.locator('.menu-close')).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(drawer.locator('[data-language-button]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#hamburger')).toBeFocused();
});

test('the French guide title and drawer close icon fit enlarged mobile text', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('accessibleFinanceLanguage', 'fr'));
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/articles');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr-CA');
  await page.evaluate(() => document.documentElement.style.fontSize = '200%');
  const title = page.locator('.library-masthead h1 em');
  await expect(title).toContainText('financière');
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 740 });
    expect(await title.evaluate(el => {
      const word = document.createRange();
      word.setStart(el.firstChild!, el.textContent!.indexOf('financière'));
      word.setEnd(el.firstChild!, el.textContent!.length);
      return word.getClientRects().length;
    }), String(width)).toBe(1);
    await page.locator('#hamburger').click();
    const close = page.locator('#mobile-menu .menu-close');
    await expect(close).toBeInViewport({ ratio: 1 });
    expect(await close.evaluate(el => {
      const button = el.getBoundingClientRect();
      const cross = document.createRange();
      cross.selectNodeContents(el);
      const glyph = cross.getBoundingClientRect();
      return button.width >= 44 && button.height >= 44 && glyph.top >= button.top && glyph.bottom <= button.bottom;
    })).toBe(true);
    await close.click();
  }
});

test('enlarged desktop text keeps the language list within the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 580 });
  await page.goto('/us/');
  await page.evaluate(() => document.documentElement.style.fontSize = '200%');
  await page.locator('.site-nav [data-language-button]').press('Enter');
  await expect(page.locator('.site-nav .language-menu')).toBeInViewport({ ratio: 1 });
});

for (const width of [320, 1440]) {
  test(`language choices are one keyboard stop at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 568 });
    await page.goto('/earn');
    const mobile = width === 320;
    const hamburger = page.locator('#hamburger');
    if (mobile) await hamburger.click();

    const menu = page.locator(mobile ? '#mobile-menu' : '.site-nav');
    const language = menu.locator('[data-language-button]');
    const choices = menu.getByRole('listbox', { name: 'Choose language' });
    const selected = choices.getByRole('option', { selected: true });
    await language.press('Enter');
    await expect(selected).toBeFocused();
    await page.keyboard.press('End');
    await expect(choices.locator('[data-language-option="zh-CN"]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(language).toBeFocused();
    await expect(choices).toBeHidden();

    await language.press('Space');
    await expect(selected).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(menu.getByRole('link', { name: 'Subscribe', exact: true })).toBeFocused();
    await expect(choices).toBeHidden();
    if (mobile) {
      await expect(hamburger).toHaveAttribute('aria-expanded', 'true');
      await page.keyboard.press('Escape');
      await expect(hamburger).toBeFocused();
    }
  });
}
