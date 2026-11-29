import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ context, baseURL, page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const origin = new URL(baseURL!).origin;
  await context.route('**/*', (route) => (
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort()
  ));
  // Record the actual animation start, including short entrances that finish before goto resolves.
  await page.addInitScript(() => {
    document.addEventListener('animationstart', (event) => {
      const hero = event.target instanceof Element && event.target.closest('.af-home-hero.af-hero-enter');
      if (hero) hero.setAttribute('data-observed-entrance', 'true');
    });
  });
});

test('the returning visitor sees the entrance and the ribbon follows and releases the pointer', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.af-home-hero')).toHaveAttribute('data-observed-entrance', 'true');
  const art = page.locator('.af-hero-art');
  const image = art.locator(':scope > img');
  await page.mouse.move(2, 2);
  const restingPosition = await image.evaluate((node) => getComputedStyle(node).translate);
  await art.locator('.af-ribbon-marker').last().hover();
  await expect(art).toHaveClass(/\baf-art-following\b/);
  const loupe = art.locator('.af-ribbon-loupe');
  await expect(loupe).toHaveCSS('pointer-events', 'none');
  await expect.poll(() => loupe.evaluate((node) => Number(getComputedStyle(node).opacity))).toBeGreaterThan(0);
  await expect.poll(() => image.evaluate((node) => getComputedStyle(node).translate)).not.toBe(restingPosition);
  await page.mouse.move(2, 2);
  await expect(art).not.toHaveClass(/\baf-art-following\b/);
  await expect.poll(() => image.evaluate((node) => getComputedStyle(node).translate)).toBe(restingPosition);

  await art.locator('.af-ribbon-marker').last().hover();
  await expect(art).toHaveClass(/\baf-art-following\b/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(art).not.toHaveClass(/\baf-art-following\b/);
  await expect.poll(() => image.evaluate((node) => node.getAnimations().length)).toBe(0);
});

test('reduced motion keeps keyboard navigation available with a stationary hero', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const hero = page.locator('.af-home-hero');
  const art = hero.locator('.af-hero-art');
  const image = art.locator(':scope > img');
  const restingPosition = await image.evaluate((node) => getComputedStyle(node).translate);
  await art.locator('.af-ribbon-marker').last().hover();
  await expect(art).not.toHaveClass(/\baf-art-following\b/);
  await expect(image).toHaveCSS('translate', restingPosition);
  await expect(hero).not.toHaveAttribute('data-observed-entrance', 'true');
  await hero.getByRole('link', { name: 'Browse the guides' }).focus();
  await page.keyboard.press('Tab');
  await expect(art.getByRole('link', { name: /Spending/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#af-flow-title')).toBeInViewport();
});

test.describe('touchscreen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('the first tap opens a ribbon topic without activating the lens', async ({ page }) => {
    await page.goto('/');
    const art = page.locator('.af-hero-art');
    await art.getByRole('link', { name: /Spending/ }).locator('strong').tap();
    await expect(page.locator('#af-flow-title')).toBeInViewport();
    await expect(art).not.toHaveClass(/\baf-art-following\b/);
    const activeLenses = await art.locator('.af-ribbon-loupe').evaluateAll((lenses) => lenses.filter((lens) => {
      const style = getComputedStyle(lens);
      return style.display !== 'none' && style.visibility === 'visible' && Number(style.opacity) > 0;
    }).length);
    expect(activeLenses).toBe(0);
  });
});

test.describe('first visit', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('the entrance waits until the visitor dismisses the referral', async ({ page }) => {
    await page.goto('/');
    const hero = page.locator('.af-home-hero');
    const offer = page.getByRole('dialog', { name: 'New to Wealthsimple?' });
    await expect(offer).toBeVisible();
    await expect(hero).not.toHaveClass(/\baf-hero-enter\b/);
    await expect(hero).not.toHaveAttribute('data-observed-entrance', 'true');
    await offer.getByRole('button', { name: 'Continue to Accessible Finance' }).click();
    await expect(offer).toBeHidden();
    await expect(hero).toHaveAttribute('data-observed-entrance', 'true');
    await expect(hero.getByRole('heading', { level: 1 })).toBeFocused();
  });
});
