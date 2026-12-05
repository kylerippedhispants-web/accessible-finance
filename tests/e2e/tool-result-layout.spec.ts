import { expect, test } from '@playwright/test';

test('tax, FIRE and cash-flow results keep large figures readable as their panels reflow', async ({ page, baseURL }) => {
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL!).origin
    ? route.continue() : route.abort());
  const cases = [
    ['/tax-calculator', '#incomeInput', '#totalTax, #breakdownRows td:last-child'],
    ['/us/tax-calculator', '#grossIncome', '#totalTax, #federalTax, #afterIncomeTax'],
    ['/fire', '#annualSpending', '#fireNumber, #fireGap'],
    ['/us/fire', '#annualSpending', '#fireNumber, #targetGap'],
    ['/cash-flow?edition=ca', '#income-amount-0', '#summaryIncome, #summaryBalance, #cashFlowDataRows td'],
  ];
  for (const [path, field, selector] of cases) {
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    await page.locator(field).fill('99999999999');
    for (const width of [320, 897, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const broken = await page.locator(selector).evaluateAll(elements => elements.filter(element => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const lines = [...range.getClientRects()].filter(rect => rect.width > 0).map(rect => Math.round(rect.top));
        return new Set(lines).size > 1 || element.scrollWidth > element.clientWidth + 1;
      }).map(element => element.textContent));
      expect(broken, `${path} at ${width}px`).toEqual([]);
    }
  }
});
