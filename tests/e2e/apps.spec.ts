import { expect, test } from '@playwright/test';

test('app screenshots open at the right image and return focus to the gallery', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/apps');
  const cards = page.locator('.af-apps article');
  await expect(cards).toHaveCount(5);
  await expect(page.locator('.app-store-link')).toHaveCount(3);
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

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });
  test('the app gallery still links directly to the original screenshots', async ({ page }) => {
    await page.goto('/apps#tidepost');
    const imageLink = page.locator('#tidepost [data-app-preview]');
    await imageLink.click();
    await expect(page).toHaveURL(/\/assets\/apps\/tidepost\.webp$/);
  });
});
