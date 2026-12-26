import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
});

for (const language of ['en', 'fr']) {
  test(`Cash Flow example fields fit phone and tablet columns in ${language}`, async ({ page }) => {
    await page.addInitScript(lang => localStorage.setItem('accessibleFinanceLanguage', lang), language);
    for (const edition of ['ca', 'us']) {
      await page.goto('/cash-flow?edition=' + edition);
      await expect(page.locator('html')).toHaveAttribute('lang', new RegExp('^' + language));
      await expect(page.locator('.flow-kind').first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      for (const width of [320, 375, 414, 673, 768, 1024, 1280]) {
        await page.setViewportSize({ width, height: 812 });
        const clipped = await page.locator('.flow-name, .flow-kind').evaluateAll(fields => {
          const context = document.createElement('canvas').getContext('2d')!;
          return fields.flatMap(field => {
            const menu = field instanceof HTMLSelectElement;
            const label = menu ? field.selectedOptions[0].text : (field as HTMLInputElement).value;
            const style = getComputedStyle(field);
            context.font = style.font;
            // A native select needs space for its arrow as well as the text.
            const room = field.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - (menu ? 16 : 0);
            return context.measureText(label).width > room + 1 ? [field.id] : [];
          });
        });
        expect(clipped, `${edition} at ${width}px`).toEqual([]);
      }
    }
  });
}

test('long selections stay inside the form at double text size', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('accessibleFinanceLanguage', 'fr'));
  for (const [path, selector] of [['/planner/', '.demo-preset-picker'], ['/cash-flow', '.flow-kind-label']]) {
    await page.goto(path);
    await expect(page.locator(selector).first()).toBeVisible();
    await page.evaluate(() => document.documentElement.style.fontSize = '200%');
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 740 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await page.locator(selector).evaluateAll(nodes =>
        nodes.every(node => node.scrollWidth <= node.clientWidth + 1)
      ), path + ' at ' + width).toBe(true);
    }
  }
});

test('U.S. state override instructions stay visible with and without an amount', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 812 });
  await page.goto('/us/tax-calculator');
  await page.locator('#state').selectOption('IL');
  const field = page.getByRole('spinbutton', { name: 'Known state taxable income (optional override)' });
  const hint = page.locator('#stateOverrideHelp');
  await expect(field).toHaveAccessibleDescription(/^Leave blank to use the estimate\./);
  await field.fill('75000');
  await expect(hint).toBeVisible();
  await expect(hint).toContainText('Leave blank to use the estimate.');
  expect(await hint.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});
