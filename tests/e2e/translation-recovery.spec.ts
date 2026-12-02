import { expect, test, type Page } from '@playwright/test';

const widgetUrl = 'https://translate.google.com/translate_a/element.js*';
const translatedHeading = '复利';
const originalLanguage = /^en(?:-CA|-US)?$/;
const widget = (deferText = false) => `
  window.google = { translate: { TranslateElement: function (options, container) {
    const combo = document.createElement('select');
    combo.className = 'goog-te-combo';
    for (const code of options.includedLanguages.split(',')) combo.add(new Option(code, code));
    combo.addEventListener('change', () => {
      if (combo.value === 'zh-CN') {
        const render = () => { document.querySelector('h1').textContent = '${translatedHeading}'; };
        if (${deferText}) document.addEventListener('test-text-response', render, { once: true });
        else render();
        document.documentElement.classList.add('translated-ltr');
      }
    });
    document.getElementById(container).append(combo);
  } } };
  window.googleTranslateElementInit();
`;

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ context, baseURL }) => {
  await context.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL!).origin
    ? route.continue() : route.abort());
});

async function selectLanguage(page: Page, value: string) {
  const switcher = page.locator('.site-nav [data-language-custom]');
  await switcher.locator('[data-language-button]').click();
  await switcher.locator(`[data-language-option="${value}"]`).click();
}

test('a blocked translator reports the failure and the same language can be retried', async ({ page }) => {
  let requests = 0;
  await page.route(widgetUrl, route => {
    requests += 1;
    if (requests === 1) return route.abort();
    return route.fulfill({ contentType: 'application/javascript', body: widget() });
  });
  await page.goto('/guides/compound-interest');
  const heading = page.getByRole('heading', { level: 1 });
  const english = await heading.innerText();
  await selectLanguage(page, 'zh-CN');

  const status = page.locator('#af-translation-status');
  await expect(status).toBeVisible();
  await expect(status).toHaveText(/translation|翻译/i);
  await expect(page.locator('html')).toHaveAttribute('lang', originalLanguage);
  await expect(heading).toHaveText(english);
  await selectLanguage(page, 'zh-CN');
  await expect(heading).toHaveText(translatedHeading);
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  expect(requests).toBe(2);
});

test('choosing English during loading keeps the original language when the widget becomes ready', async ({ page }) => {
  await page.route(widgetUrl, route => route.fulfill({
    contentType: 'application/javascript',
    body: `
      document.addEventListener('test-translation-ready', () => { ${widget()} }, { once: true });
      document.documentElement.dataset.widgetDownloaded = 'true';
    `,
  }));
  await page.goto('/guides/compound-interest');
  const html = page.locator('html');
  const heading = page.getByRole('heading', { level: 1 });
  const english = await heading.innerText();
  await selectLanguage(page, 'zh-CN');
  await expect(html).toHaveAttribute('data-widget-downloaded', 'true');
  await expect(html).toHaveAttribute('lang', originalLanguage);
  await selectLanguage(page, 'en');
  await page.evaluate(() => document.dispatchEvent(new Event('test-translation-ready')));
  await expect(heading).toHaveText(english);
  await expect(html).toHaveAttribute('lang', originalLanguage);
  await expect(page.locator('.site-nav [data-language-select]')).toHaveValue('en');
  expect(await page.evaluate(() => document.cookie)).not.toContain('/en/zh-CN');
});

test('a late text response clears the failure notice when the actual page is translated', async ({ page }) => {
  await page.clock.install();
  await page.route(widgetUrl, route => route.fulfill({
    contentType: 'application/javascript',
    body: widget(true),
  }));
  await page.goto('/guides/compound-interest');
  await selectLanguage(page, 'zh-CN');
  await expect(page.locator('html')).toHaveClass(/translated-ltr/);
  await page.clock.fastForward(16000);
  await expect(page.locator('#af-translation-status')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', originalLanguage);
  await page.evaluate(() => document.dispatchEvent(new Event('test-text-response')));
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(page.locator('#af-translation-status')).toBeEmpty();
});

test('returning to English while the widget is building its menu keeps the edited amount', async ({ page }) => {
  await page.route(widgetUrl, route => route.fulfill({
    contentType: 'application/javascript',
    body: `
      window.google = { translate: { TranslateElement: function (_options, id) {
        document.documentElement.dataset.testWidgetInitialized = 'true';
        document.addEventListener('test-options-ready', () => {
          const combo = document.createElement('select');
          combo.className = 'goog-te-combo';
          combo.add(new Option('Chinese', 'zh-CN'));
          combo.add(new Option('English', 'en'));
          document.getElementById(id).append(combo);
        }, { once: true });
      } } };
      window.googleTranslateElementInit();
    `,
  }));
  await page.goto('/#flow-example');
  const income = page.locator('#af-budget-income');
  await income.fill('4321');
  await selectLanguage(page, 'zh-CN');
  await expect(page.locator('html')).toHaveAttribute('data-test-widget-initialized', 'true');
  await selectLanguage(page, 'en');
  await expect(income).toHaveValue('4321');
  await page.evaluate(() => document.dispatchEvent(new Event('test-options-ready')));
  await expect(page.locator('.goog-te-combo')).toHaveValue('en');
  await expect(income).toHaveValue('4321');
});
