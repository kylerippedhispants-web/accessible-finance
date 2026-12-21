import { expect, test, type Page } from '@playwright/test';

const languageKey = 'accessibleFinanceLanguage';
const chinese = 'zh-CN';

async function selectHeaderLanguage(page: Page, language: string) {
  const menu = page.locator('.site-nav [data-language-custom]');
  await menu.locator('[data-language-button]').click();
  await menu.locator(`[data-language-option="${language}"]`).click();
}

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

test('switching goals after the widget rewrites the heading preserves the selected language and restores English', async ({ page }) => {
  await page.goto('/');
  await selectHeaderLanguage(page, chinese);
  const title = page.locator('#home-title');
  await expect(title).toHaveText('简体中文');
  await page.locator('[data-step="1"]').click();
  await expect(page.locator('.af-cover-index')).toHaveAttribute('data-frame', '1');
  await expect(title).toHaveText('简体中文');
  await selectHeaderLanguage(page, 'en');
  await expect(title).toHaveText('Make room for a break.');
  await page.locator('[data-step="-1"]').click();
  await expect(title).toHaveText('Make room for living.');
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

for (const [path, caption, currency] of [
  ['/fire', '#fireCaption', 'CAD'],
  ['/us/fire', '#fireSummary', 'USD'],
]) {
  test(`${currency} FIRE explanations update in Chinese, including input errors`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(path);
    await selectHeaderLanguage(page, chinese);
    const spending = page.locator('#annualSpending');
    await spending.fill('61234');
    await page.locator('#withdrawalRate').fill('3.5');
    const summary = page.locator(caption);
    await expect(summary).toContainText('每年支出');
    await expect(summary).toContainText(`${currency} 61,234`);
    await expect(summary).toContainText('3.5%');

    await page.locator('#targetAge').fill('19');
    await expect(page.locator('#targetAge-error')).toContainText('目标年龄');
    await expect(page.locator('#projectionRows')).toContainText('修改');
    await page.locator('#targetAge').fill('65');
    await expect(summary).toContainText('提取率');
    await selectHeaderLanguage(page, 'en');
    await expect(summary).toContainText('withdrawal rate');
    await expect(spending).toHaveValue('61234');
  });
}

test('Canadian tax explains edited capital gains in Chinese', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/tax-calculator');
  await selectHeaderLanguage(page, chinese);
  await page.locator('#capitalGainInput').fill('8000');
  const summary = page.locator('#summaryText');
  await expect(summary).toContainText('应税资本收益');
  await expect(summary).toContainText('CAD 4,000');
  await selectHeaderLanguage(page, 'en');
  await expect(summary).toContainText('from the entered capital gain');
  await expect(page.locator('#capitalGainInput')).toHaveValue('8000');
});

test('US tax explains state coverage in Chinese after changing state and income', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/us/tax-calculator');
  await selectHeaderLanguage(page, chinese);
  await page.locator('#state').selectOption('OH');
  await page.locator('#grossIncome').fill('91000');
  await expect(page.locator('#taxSummary')).toContainText('联邦');
  await expect(page.locator('#stateMethodNote')).toContainText('俄亥俄');
  await page.locator('#state').selectOption('WA');
  await page.locator('#longTermGains').fill('10000');
  await expect(page.locator('#taxSummary')).toContainText('未计入');
  await expect(page.locator('#stateBracketRows')).toContainText('仍可能需要缴税');
});

test('Wealth Rank explains positive and negative net worth in Chinese and restores English', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/wealth-rank');
  await page.locator('[data-mode="total"]').click();
  await selectHeaderLanguage(page, chinese);
  const input = page.locator('#wealthDirectTotal');
  await input.fill('1080000');
  await expect(page.locator('#wealthRankCaption')).toContainText('参考数据');
  await input.fill('-5000');
  await expect(page.locator('#wealthRankCaption')).toContainText('示例假设');
  await expect(page.locator('#contextSummary')).toContainText('中位数');
  await expect(page.locator('#contextSummary')).toContainText('-CAD 5,000');
  await selectHeaderLanguage(page, 'en');
  await expect(page.locator('#wealthRankCaption')).toContainText('Low-end anchors');
  await expect(input).toHaveValue('-5000');
});
