import { expect, test } from '@playwright/test';

const languageKey = 'accessibleFinanceLanguage';
const chinese = 'zh-CN';

test.beforeEach(async ({ context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (url.origin === 'https://translate.google.com' && url.pathname === '/translate_a/element.js') {
      return route.fulfill({
        contentType: 'application/javascript',
        body: `
          window.google = { translate: { TranslateElement: function (options, id) {
            const combo = document.createElement('select');
            combo.className = 'goog-te-combo';
            for (const code of options.includedLanguages.split(',')) combo.add(new Option(code, code));
            combo.addEventListener('change', () => {
              document.documentElement.classList.add('translated-ltr');
              combo.dataset.applied = combo.value;
            });
            document.getElementById(id).append(combo);
          } } };
          window.googleTranslateElementInit();
        `,
      });
    }
    return route.abort();
  });
});

test('Chinese selected from the desktop header is applied by the widget and follows the reader to a guide', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const menu = page.locator('.site-nav [data-language-custom]');
  await menu.locator('[data-language-button]').press('ArrowDown');
  await menu.locator('[data-language-option="zh-CN"]').press('Enter');

  await expect(page.locator('.goog-te-combo')).toHaveAttribute('data-applied', chinese);
  await expect(page.locator('html')).toHaveAttribute('lang', chinese);
  expect(await page.evaluate(key => localStorage.getItem(key), languageKey)).toBe(chinese);

  await page.goto('/guides/tfsa-explained');
  await expect(page.locator('.goog-te-combo')).toHaveAttribute('data-applied', chinese);
  for (const select of await page.locator('[data-language-select]').all()) {
    await expect(select).toHaveValue(chinese);
  }
  await expect(menu.locator('[data-language-option="zh-CN"]')).toHaveAttribute('aria-selected', 'true');
});

test('the mobile menu restores Chinese from the translation cookie and switches between Chinese and English', async ({ context, page, baseURL }) => {
  await context.addCookies([{ name: 'googtrans', value: '/en/zh-CN', url: baseURL! }]);
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('/us/');
  await expect(page.locator('.goog-te-combo')).toHaveAttribute('data-applied', chinese);
  const hamburger = page.locator('#hamburger');
  const menu = page.locator('#mobile-menu [data-language-custom]');
  await hamburger.click();
  await menu.locator('[data-language-button]').click();
  await menu.locator('[data-language-option="en"]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.goog-te-combo')).toHaveCount(0);
  expect((await context.cookies()).filter(cookie => cookie.name === 'googtrans')).toEqual([]);

  await hamburger.click();
  await menu.locator('[data-language-button]').click();
  await menu.locator('[data-language-option="zh-CN"]').click();
  await expect(page.locator('.goog-te-combo')).toHaveAttribute('data-applied', chinese);
  await expect(page.locator('#mobile-menu [data-language-select]')).toHaveValue(chinese);
  expect((await context.cookies()).some(cookie => cookie.name === 'googtrans' && cookie.value === '/en/zh-CN')).toBe(true);
});
