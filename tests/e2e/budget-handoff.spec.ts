import { expect, test } from '@playwright/test';

test.beforeEach(async ({ context, baseURL, page }) => {
  const origin = new URL(baseURL!).origin;
  await context.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  await page.setViewportSize({ width: 375, height: 812 });
});

for (const [edition, currency, home] of [['ca', 'CAD', '/'], ['us', 'USD', '/us/']]) {
  test('transfer keeps real monthly values and savings in ' + currency, async ({ page }) => {
    await page.goto(home);
    await page.locator('#af-budget-income').fill('6421.25');
    await page.locator('#af-budget-essentials-name').fill('Rent & utilities');
    await page.locator('#af-budget-essentials').fill('2510.50');
    await page.locator('#af-flow-hundred').check();
    await page.locator('#af-continue-budget').press('Enter');
    await expect(page).toHaveURL(new RegExp('/cash-flow(?:\\.html)?\\?edition=' + edition + '#cash-flow-planner$'));
    await expect(page.locator('#review-budget')).toBeFocused();
    await expect(page.locator('#review-income')).toHaveText(currency + ' 6,421.25');
    expect(await page.evaluate(() => sessionStorage.getItem('afCashFlowTransferV1'))).toBeNull();
    await page.getByRole('button', { name: 'Use these numbers' }).click();
    await expect(page.locator('#income-amount-0')).toHaveValue('6421.25');
    await expect(page.locator('#expenses-name-0')).toHaveValue('Rent & utilities');
    await expect(page.locator('#expenses-amount-0')).toHaveValue('2510.5');
    await expect(page.locator('#expenses-kind-2')).toHaveValue('saving');
    await expect(page.locator('#expenses-amount-2')).toHaveValue('900');
    await expect(page.locator('#savingsRate')).toHaveText('14%');
    await expect(page.locator('#summaryBalance')).toHaveText('$2,010.75');
    await page.reload();
    await expect(page.locator('#review-budget')).toBeHidden();
    await expect(page.locator('#income-amount-0')).toHaveValue('6421.25');
    await page.goto('/cash-flow.html?edition=' + (edition === 'ca' ? 'us' : 'ca'));
    await expect(page.locator('#income-amount-0')).toHaveValue('4500');
  });
}

test('an older budget stays readable without replacing either edition after edits and a reset', async ({ page }) => {
  await page.goto('/cash-flow?edition=ca');
  const original = JSON.stringify({
    currency: 'USD', period: 'annual', income: [{ name: 'Example wages', amount: 60789.45 }],
    expenses: [{ name: 'Example rent', amount: 16321.05 }],
  });
  await page.evaluate(plan => localStorage.setItem('accessibleFinanceCashFlowV1', plan), original);
  await page.reload();
  const first = page.locator('#income-amount-0');
  const view = page.getByText('View older budget', { exact: false });
  const snapshot = () => page.evaluate(() => Object.fromEntries(
    Object.entries(localStorage).filter(([key]) => key.startsWith('accessibleFinanceCashFlow')),
  ));
  await expect(first).toHaveValue('4500');
  await first.fill('5021.25');
  await expect(view).toBeVisible();
  await page.goto('/cash-flow?edition=us');
  await expect(first).toHaveValue('4500');
  await page.locator('#resetPlan').click();
  await expect(view).toBeVisible();
  const before = await snapshot();
  expect(before.accessibleFinanceCashFlowV1).toBe(original);
  for (const [edition, value] of [['ca', '5021.25'], ['us', '4500']]) {
    await page.goto('/cash-flow?edition=' + edition);
    await view.press('Enter');
    await expect(page.locator('#cashFlowRecovery')).toContainText('Annual');
    await expect(page.getByText('60,789.45', { exact: true })).toBeVisible();
    await expect(page.getByText('16,321.05', { exact: true })).toBeVisible();
    await expect(page.locator('#cashFlowRecover')).toBeHidden();
    await expect(first).toHaveValue(value);
    expect(await snapshot()).toEqual(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test('review leaves an existing budget unchanged until explicit replacement', async ({ page }) => {
  await page.goto('/cash-flow.html?edition=ca');
  await page.locator('#income-amount-0').fill('5656');
  await page.goto('/');
  await page.locator('#af-continue-budget').click();
  await expect(page.getByRole('button', { name: 'Replace saved budget' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#income-amount-0')).toHaveValue('5656');
  await page.reload();
  await expect(page.locator('#income-amount-0')).toHaveValue('5656');
  await page.goto('/');
  await page.locator('#af-budget-income').fill('2500');
  await page.locator('#af-continue-budget').click();
  await page.getByRole('button', { name: 'Replace saved budget' }).press('Enter');
  await expect(page.locator('#flowStatus')).toHaveText('Shortfall');
  await page.reload();
  await expect(page.locator('#income-amount-0')).toHaveValue('2500');
});

test('invalid or unavailable transfers never replace the saved plan', async ({ page }) => {
  await page.goto('/cash-flow.html?edition=ca');
  await page.locator('#income-amount-0').fill('6001');
  await page.evaluate(() => sessionStorage.setItem('afCashFlowTransferV1', JSON.stringify({
    currency: 'CAD', income: 550000, savings: 30000, expenses: [], createdAt: Date.now() - 600000,
  })));
  await page.goto('/cash-flow?edition=ca#review-budget');
  await expect(page.locator('#budget-transfer-result')).toContainText('no longer available');
  await expect(page.locator('#income-amount-0')).toHaveValue('6001');
  await page.goto('/');
  await page.locator('#af-budget-income').fill('-5');
  await expect(page.locator('#af-continue-budget')).toBeDisabled();
  await page.locator('#af-budget-income').fill('1111');
  await page.evaluate(() => Object.defineProperty(window, 'sessionStorage', {
    get: () => { throw new Error('Storage disabled'); },
  }));
  await page.locator('#af-continue-budget').click();
  await expect(page.locator('#af-transfer-status')).toContainText('could not transfer');
  await expect(page.locator('#af-budget-income')).toHaveValue('1111');
});

test('French transfer preserves custom labels, live amounts and classifications', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('accessibleFinanceLanguage', 'fr'));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr-CA');
  await page.locator('#af-budget-essentials-name').fill('TFSA <test>');
  await page.locator('#af-continue-budget').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr-CA');
  await expect(page.locator('#review-income')).toHaveText('5 000 CAD');
  await page.getByRole('button', { name: 'Utiliser ces montants' }).click();
  await expect(page.locator('#expenses-name-0')).toHaveValue('TFSA <test>');
  await expect(page.locator('#cashFlowDataRows')).toContainText('TFSA <test>');
  await expect(page.locator('#savingsRate')).toHaveText('18 %');
  await page.locator('#income-amount-0').fill('4250');
  await expect(page.locator('#cashPosition')).toHaveText('Déficit à combler');
  await page.locator('.period-switch label').filter({ hasText: 'Par année' }).click();
  await expect(page.locator('#chartPeriod')).toHaveText('Budget annuel');
  await expect(page.locator('#summaryBalance')).toHaveText('6 600 CAD');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
