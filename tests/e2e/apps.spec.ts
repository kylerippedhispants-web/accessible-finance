import { expect, test } from '@playwright/test';

const storeApps = [
  ['accessible-money', 'Accessible Money', 'ca.accessiblefinance.mobile'],
  ['moneyrun', 'Money Run', 'com.accessiblefinance.moneyrun'],
  ['tidepost', 'Tidepost', 'com.materialstudies.harborjelly'],
  ['stock-tracker', 'Stock Tracker', 'com.accessiblefinance.stocktracker'],
  ['finance-dashboard', 'Finance Dashboard', 'com.accessiblefinance.stocktracker.watchface'],
];

test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
});

test('app screenshots open at the right image and return focus to the gallery', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/apps');
  const cards = page.locator('.af-apps article');
  await expect(cards).toHaveCount(storeApps.length + 1);
  await expect(page.locator('.app-store-link')).toHaveCount(storeApps.length);
  for (const [id, app, packageName] of storeApps) {
    const card = page.locator('#' + id);
    await expect(card.locator('h3')).toHaveText(app);
    await expect(card.locator('.app-store-link')).toHaveAttribute('href', 'https://play.google.com/store/apps/details?id=' + packageName);
    await expect(card.getByRole('link', { name: /Privacy policy/ })).toHaveCount(1);
  }
  await expect(page.locator('#rainy-day-run .app-store-link')).toHaveCount(0);
  for (const card of await cards.all()) {
    const name = await card.getByRole('heading', { level: 3 }).innerText();
    const thumbnail = card.locator('[data-app-preview]');
    await thumbnail.focus();
    await page.keyboard.press('Enter');
    const viewer = page.getByRole('dialog', { name, exact: true });
    await expect(viewer).toBeVisible();
    await expect(viewer.getByRole('button', { name: /Close/ })).toBeFocused();
    await expect(viewer.getByRole('link', { name: 'Open full-size image' })).toHaveAttribute('href',
      await thumbnail.evaluate(link => (link as HTMLAnchorElement).href));
    await expect.poll(() => viewer.locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await expect(thumbnail).toBeFocused();
  }
});

test.describe('mobile apps', () => {
  test.use({ hasTouch: true, isMobile: true });

  for (const language of ['en', 'fr']) {
    test('published apps and the city preview fit phones and tablets in ' + language, async ({ page }) => {
      const french = language === 'fr';
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('request', request => { if (request.url().includes('translate.google.com')) errors.push(request.url()); });
      await page.addInitScript(lang => localStorage.setItem('accessibleFinanceLanguage', lang), language);
      await page.goto('/apps?edition=' + (french ? 'us' : 'ca'));
      await expect(page.locator('html')).toHaveAttribute('lang', french ? 'fr-CA' : /^en/);
      await expect(page.locator('h1')).toHaveText(french ? 'Nos applis.' : 'Our apps.');
      await page.evaluate(() => document.fonts.ready);
      for (const [width, height, zoom] of [[320, 740, 100], [360, 780, 200], [375, 812, 100], [430, 932, 100], [768, 1024, 100], [812, 375, 100]]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(size => document.documentElement.style.fontSize = size + '%', zoom);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        const invalid = await page.locator('main article, .app-links a, .app-cities button').evaluateAll(items =>
          items.filter(item => item.scrollWidth > item.clientWidth + 1 || item.getBoundingClientRect().height < 44)
            .map(item => item.id || item.textContent?.trim()));
        expect(invalid, width + 'px').toEqual([]);
      }
      await page.setViewportSize({ width: 375, height: 812 });
      const game = page.locator('#rainy-day-run');
      await page.locator('.apps-intro a[href="#rainy-day-run"]').tap();
      await expect(game).toBeFocused();
      await expect(game.locator('.app-platform')).toHaveText(french ? 'Aperçu du jeu' : 'Game preview');
      const viewer = page.getByRole('dialog', { name: 'Rainy Day Run' });
      for (const [city, code] of [['Montréal', 'montreal'], ['Vancouver', 'vancouver'], ['New York', 'nyc'], ['Toronto', 'toronto']]) {
        const choose = game.getByRole('button', { name: city });
        await choose.tap();
        await expect(choose).toHaveAttribute('aria-pressed', 'true');
        await expect(game.locator('button[aria-pressed=true]')).toHaveCount(1);
        const screen = game.locator('.app-art img:visible');
        await expect(screen).toHaveCount(1);
        await expect(screen).toHaveAttribute('id', 'run-' + code);
        const preview = game.locator('[data-app-preview]');
        const imageUrl = new URL('/assets/apps/rainy-day-' + code + '.png', page.url()).href;
        await expect(preview).toHaveJSProperty('href', imageUrl);
        await preview.tap();
        await expect(viewer).toBeVisible();
        await expect(viewer.locator('img')).toHaveJSProperty('src', imageUrl);
        await expect(viewer.locator('.app-original-link')).toHaveJSProperty('href', imageUrl);
        await viewer.locator('img').evaluate(el => (el as HTMLImageElement).decode());
        await expect(viewer.locator('img')).toHaveAttribute('alt', (await screen.getAttribute('alt'))!);
        await viewer.getByRole('button', { name: french ? 'Fermer' : 'Close' }).tap();
        await expect(viewer).toBeHidden();
      }
      expect(errors).toEqual([]);
    });
  }
});

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });
  test('the app gallery still links directly to the original screenshots', async ({ page }) => {
    await page.goto('/apps#tidepost');
    const imageLink = page.locator('#tidepost [data-app-preview]');
    await imageLink.click();
    await expect(page).toHaveURL(/\/assets\/apps\/tidepost\.webp$/);
  });
  test('Rainy Day Run has a usable still preview without interactive controls', async ({ page }) => {
    await page.goto('/apps#rainy-day-run');
    await expect(page.locator('.app-cities')).toBeHidden();
    await expect(page.locator('#rainy-day-run img:visible')).toHaveCount(1);
    await page.locator('#rainy-day-run [data-app-preview]').click();
    await expect(page).toHaveURL(/\/assets\/apps\/rainy-day-toronto\.png$/);
  });
});
