import { expect, test } from '@playwright/test';

test.beforeEach(async ({ context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
});

test('keyboard reading preferences carry across Canadian and U.S. guides until reset', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/guides/tfsa-vs-rrsp');
  const settings = page.getByRole('button', { name: 'Reading settings' });
  const copy = page.locator('.article-body p').first();
  await expect(settings).toHaveAttribute('aria-expanded', 'false');
  await expect(copy).toHaveCSS('font-size', '17px');
  await settings.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Standard', { exact: true })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByLabel('Extra large')).toBeChecked();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(page.getByLabel('More line spacing')).toBeChecked();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(page.getByLabel('High contrast')).toBeChecked();
  await expect(copy).toHaveCSS('font-size', '24px');
  await expect(copy).toHaveCSS('line-height', '48px');
  await expect(copy).toHaveCSS('color', 'rgb(0, 0, 0)');
  await page.keyboard.press('Escape');
  await expect(settings).toBeFocused();
  await expect(settings).toHaveAttribute('aria-expanded', 'false');

  await page.goto('/us/accounts.html');
  const account = page.locator('.detail-copy p').first();
  await expect(account).toHaveCSS('font-size', '24px');
  await expect(account).toHaveCSS('line-height', '48px');
  await expect(account).toHaveCSS('color', 'rgb(0, 0, 0)');
  await settings.click();
  await expect(page.getByLabel('Extra large')).toBeChecked();
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(account).toHaveCSS('font-size', '16px');
  await page.goto('/guides/tfsa-vs-rrsp');
  await expect(copy).toHaveCSS('font-size', '17px');
  await expect(copy).not.toHaveCSS('color', 'rgb(0, 0, 0)');
});

test('French reading controls fit at large text sizes and tolerate corrupt saved preferences', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 812 });
  await page.addInitScript(() => {
    localStorage.setItem('accessibleFinanceLanguage', 'fr');
    localStorage.setItem('accessibleFinanceReading', '{invalid');
  });
  await page.goto('/guides/tfsa-vs-rrsp');
  await page.getByRole('button', { name: 'Options de lecture' }).click();
  await expect(page.getByLabel('Normale', { exact: true })).toBeChecked();
  await page.getByLabel('Très grande').check();
  await page.getByLabel('Interligne élargi').check();
  await page.getByLabel('Contraste élevé').check();
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expect(page.locator('.article-body p').first()).toHaveCSS('font-size', '48px');
  expect(await page.locator('.guide-tools').evaluate(row => row.scrollWidth <= row.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
