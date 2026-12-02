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
            const heading = document.querySelector('h1');
            const original = heading.textContent;
            for (const code of options.includedLanguages.split(',')) combo.add(new Option(code, code));
            combo.addEventListener('change', () => {
              heading.textContent = combo.value === 'en' ? original : '简体中文';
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
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
  await expect(page.locator('.goog-te-combo')).toHaveAttribute('data-applied', 'en');
  expect((await context.cookies()).filter(cookie => cookie.name === 'googtrans')).toEqual([]);

  await menu.locator('[data-language-button]').click();
  await menu.locator('[data-language-option="zh-CN"]').click();
  await expect(page.locator('.goog-te-combo')).toHaveAttribute('data-applied', chinese);
  await expect(page.locator('#mobile-menu [data-language-select]')).toHaveValue(chinese);
  expect((await context.cookies()).some(cookie => cookie.name === 'googtrans' && cookie.value === '/en/zh-CN')).toBe(true);
});

test('returning to English preserves edits to the homepage cash-flow example', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#flow-example');
  const amount = page.locator('#af-flow-budget input[type="number"]').first();
  await amount.fill('6123');
  const menu = page.locator('.site-nav [data-language-custom]');
  for (const language of [chinese, 'en']) {
    await menu.locator('[data-language-button]').click();
    await menu.locator(`[data-language-option="${language}"]`).click();
    await expect(page.locator('.goog-te-combo')).toHaveAttribute('data-applied', language);
  }
  await expect(amount).toHaveValue('6123');
});

for (const [edition, currency] of [['ca', 'CAD'], ['us', 'USD']]) {
  test(`translated cash-flow amounts keep their ${currency} denomination after an edit`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/cash-flow?edition=${edition}`);
    const menu = page.locator('.site-nav [data-language-custom]');
    await menu.locator('[data-language-button]').click();
    await menu.locator('[data-language-option="zh-CN"]').click();

    await expect(page.locator('#summaryIncome')).toHaveText(`${currency} 5,000`);
    await expect(page.locator('.cash-flow-example dd').first()).toHaveText(`${currency} 5,000`);
    await page.locator('#income-amount-0').fill('6000');
    await expect(page.locator('#summaryIncome')).toHaveText(`${currency} 6,500`);
    await expect(page.locator('#cashFlowDataRows td').first()).toHaveText(`${currency} 6,000`);
    await expect(page.locator('#cashPositionNote [translate="no"]')).toHaveText(`${currency} 1,700`);
  });
}
