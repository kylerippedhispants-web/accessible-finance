import { expect, test } from '@playwright/test';

test.beforeEach(async ({ context, baseURL }) => {
  await context.route('**/*', (route) => (
    new URL(route.request().url()).origin === new URL(baseURL!).origin ? route.continue() : route.abort()
  ));
});

test('the ribbon links open the chart and both beginner paths', async ({ page }) => {
  await page.goto('/');
  const ribbon = page.getByRole('navigation', { name: 'Explore spending, saving, and investing' });
  await page.setViewportSize({ width: 320, height: 720 });
  await ribbon.getByRole('link', { name: /Spending/ }).locator('strong').click();
  await expect(page).toHaveURL(/#flow-example$/);
  await expect(page.locator('#af-flow-title')).toBeInViewport();

  await page.goto('/');
  await page.setViewportSize({ width: 833, height: 800 });
  await page.getByRole('link', { name: 'Browse the guides', exact: true }).first().focus();
  await page.keyboard.press('Tab');
  await expect(ribbon.getByRole('link', { name: /Spending/ })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(ribbon.getByRole('link', { name: /Saving/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#unexpected-title')).toBeInViewport();
  await page.goBack();
  await ribbon.getByRole('link', { name: /Investing/ }).press('Enter');
  await expect(page.locator('#investing-title')).toBeInViewport();
});

test('the cash-flow example updates the accessible amounts with the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const primary = page.getByRole('link', { name: 'Find my starting point' });
  await expect(primary).toBeInViewport();
  const savings = page.getByRole('slider', { name: 'Change the amount set aside' });
  const remainder = page.locator('#af-flow-left');
  const ribbon = page.locator('[data-flow-ribbon]').last();
  const initialPath = await ribbon.getAttribute('d');
  await expect(remainder).toHaveText('$200');
  await savings.press('ArrowRight');
  await expect(savings).toHaveAttribute('aria-valuetext', '$950 set aside per month');
  await expect(remainder).toHaveText('$150');
  await expect(ribbon).not.toHaveAttribute('d', initialPath!);
  await page.getByRole('radio', { name: 'Per $100 of income' }).check();
  await expect(page.locator('#af-flow-savings')).toHaveText('$19');
  await expect(remainder).toHaveText('$3');
  await expect(page.locator('#af-flow-live')).toHaveText('$3 left over per $100 of income.');
  await savings.press('ArrowRight');
  await expect(page.locator('#af-flow-live')).toHaveText('$2 left over per $100 of income.');
  await savings.press('ArrowLeft');
  await expect(savings).toHaveValue('950');
  await page.getByRole('radio', { name: 'Per month' }).check();
  await expect(remainder).toHaveText('$150');
  await savings.press('End');
  await expect(remainder).toHaveText('$0');
  await savings.press('Home');
  await expect(remainder).toHaveText('$1,100');
  await page.getByRole('link', { name: 'Open the full cash-flow tool' }).press('Enter');
  await expect(page).toHaveURL(/cash-flow(?:\.html)?\?edition=ca/);
});

test('chart ribbons and keyboard controls select the same destination details', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#cash-flow-example');
  const chart = page.locator('#flow-example');
  const destinations = chart.locator('.af-flow-destination');
  const detail = chart.locator('#af-flow-detail');
  const savings = chart.locator('[data-category="savings"].af-flow-destination');
  const essentials = chart.locator('[data-category="essentials"].af-flow-destination');
  const left = chart.locator('[data-category="left"].af-flow-destination');
  await expect(destinations).toHaveCount(4);
  await expect(savings).toHaveAttribute('aria-pressed', 'true');
  await expect(detail).toContainText('Set aside');
  await expect(detail).toContainText('$900');
  await expect(detail).toContainText('18%');

  await chart.locator('[data-flow-ribbon]').first().click();
  await expect(essentials).toHaveAttribute('aria-pressed', 'true');
  await expect(detail).toContainText('Essentials');
  await expect(detail).toContainText('$2,900');
  await expect(detail).toContainText('58%');

  await left.press('Enter');
  await expect(left).toBeFocused();
  await expect(left).toHaveAttribute('aria-pressed', 'true');
  await expect(essentials).toHaveAttribute('aria-pressed', 'false');
  await expect(detail).toContainText('Left over');
  await chart.getByRole('radio', { name: 'Per $100 of income' }).check();
  await chart.getByRole('button', { name: 'Increase savings by $50', exact: true }).click();
  await expect(left).toHaveAttribute('aria-pressed', 'true');
  await expect(chart.locator('#af-flow-left')).toHaveText('$3');
  await expect(detail).toContainText('$150');
  await expect(detail).toContainText('3%');
  await expect(chart.locator('.af-flow-destination[aria-pressed="true"]')).toHaveCount(1);
});

test('phone savings controls stop at both limits and zero-value categories stay selectable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/#cash-flow-example');
  const chart = page.locator('#flow-example');
  const range = chart.getByRole('slider', { name: 'Change the amount set aside' });
  const increase = chart.getByRole('button', { name: 'Increase savings by $50', exact: true });
  const decrease = chart.getByRole('button', { name: 'Decrease savings by $50', exact: true });
  const reset = chart.getByRole('button', { name: 'Reset savings', exact: true });
  const detail = chart.locator('#af-flow-detail');

  await range.press('End');
  await decrease.click();
  await expect(range).toHaveValue('1050');
  await increase.click();
  await expect(range).toHaveValue('1100');
  await expect(increase).toBeDisabled();
  const left = chart.locator('.af-flow-destination[data-category="left"]');
  await left.click();
  await expect(left).toHaveAttribute('aria-pressed', 'true');
  await expect(detail).toContainText('0%');
  await expect(detail).toContainText('$0');

  await range.press('Home');
  await expect(decrease).toBeDisabled();
  await expect(increase).toBeEnabled();
  const savings = chart.locator('.af-flow-destination[data-category="savings"]');
  await savings.press('Space');
  await expect(savings).toHaveAttribute('aria-pressed', 'true');
  await expect(detail).toContainText('0%');
  await expect(detail).toContainText('$0');
  await reset.click();
  await expect(range).toHaveValue('900');
  await expect(chart.locator('#af-flow-left')).toHaveText('$200');
  await expect(increase).toBeEnabled();
  await expect(decrease).toBeEnabled();
  await expect(reset).toBeDisabled();
});

test('income and expense edits update monthly amounts, shares and the selected ribbon', async ({ page }) => {
  await page.goto('/#flow-example');
  const chart = page.locator('#flow-example');
  const income = chart.locator('#af-budget-income');
  const essentials = chart.locator('#af-budget-essentials');
  const other = chart.locator('#af-budget-other');
  const ribbon = chart.locator('[data-flow-ribbon="essentials"]');
  const originalPath = await ribbon.getAttribute('d');
  await income.fill('6000');
  await essentials.fill('3000');
  await other.fill('1500');
  await expect(chart.locator('#af-flow-income')).toHaveText('$6,000');
  await expect(chart.locator('#af-flow-left')).toHaveText('$600');
  await expect(ribbon).not.toHaveAttribute('d', originalPath!);
  await chart.locator('button[data-category="left"]').press('Enter');
  await expect(chart.locator('#af-flow-detail')).toContainText('10%');
  await chart.getByRole('radio', { name: 'Per $100 of income' }).check();
  await expect(chart.locator('#af-flow-left')).toHaveText('$10');
  await expect(chart.locator('#af-flow-essentials')).toHaveText('$50');
  await expect(chart.locator('#af-flow-other')).toHaveText('$25');
  await expect(chart.locator('#af-flow-savings')).toHaveText('$15');
  await chart.getByRole('radio', { name: 'Per month' }).check();
  await income.fill('6000.55');
  await essentials.fill('3000.25');
  await other.fill('1500.15');
  await expect(chart.locator('#af-flow-left')).toHaveText('$600.15');
  await expect(chart.locator('#af-budget-balance')).toHaveText('$600.15');
});

test('a deficit keeps chosen savings and zero income disables the per-$100 view', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/#flow-example');
  const chart = page.locator('#flow-example');
  const savings = chart.getByRole('slider', { name: 'Change the amount set aside' });
  const warning = chart.locator('#af-flow-warning');
  const perHundred = chart.getByRole('radio', { name: 'Per $100 of income' });
  await savings.press('ArrowRight');
  await chart.locator('#af-budget-other').fill('3000');
  await expect(savings).toHaveValue('950');
  await expect(chart.locator('#af-flow-left')).toHaveText('$0');
  await expect(warning).toContainText(/shortfall/i);
  await expect(warning).toContainText('$1,850');
  await expect(chart.locator('#af-budget-summary')).toContainText('Monthly shortfall $1,850');
  await perHundred.check();
  await chart.locator('#af-budget-income').fill('0');
  await expect(perHundred).toBeDisabled();
  await expect(chart.getByRole('radio', { name: 'Per month' })).toBeChecked();
  await expect(chart.locator('#af-flow-income')).toHaveText('$0');
  await expect(savings).toHaveValue('950');
  await chart.locator('#af-budget-essentials').fill('0');
  await chart.locator('#af-budget-other').fill('0');
  await savings.press('Home');
  await expect(chart.locator('#af-flow-left')).toHaveText('$0');
  await expect(chart.locator('#af-flow-detail')).not.toContainText(/NaN|Infinity/);
  for (const band of await chart.locator('[data-flow-ribbon]').all()) {
    await expect(band).not.toHaveAttribute('d', /NaN|Infinity/);
  }
  await chart.locator('#af-budget-reset').click();
  await expect(chart.locator('#af-budget-income')).toHaveValue('5000');
  await expect(chart.locator('#af-budget-essentials')).toHaveValue('2900');
  await expect(chart.locator('#af-budget-other')).toHaveValue('1000');
  await expect(savings).toHaveValue('900');
  await expect(chart.locator('#af-flow-left')).toHaveText('$200');
  await expect(perHundred).toBeEnabled();
  await expect(warning).toBeHidden();
});

test('incomplete or negative budget amounts hide stale results until corrected', async ({ page }) => {
  await page.goto('/#flow-example');
  const chart = page.locator('#flow-example');
  const income = chart.locator('#af-budget-income');
  const other = chart.locator('#af-budget-other');
  const results = chart.locator('#af-flow-results');
  const warning = chart.locator('#af-flow-warning');
  await income.fill('');
  await expect(income).toHaveAttribute('aria-invalid', 'true');
  await expect(warning).toBeVisible();
  await expect(results).toBeHidden();
  await expect(chart.locator('#af-budget-summary')).toBeHidden();
  await other.fill('-2');
  await income.fill('5000');
  await expect(other).toHaveAttribute('aria-invalid', 'true');
  await expect(results).toBeHidden();
  await other.fill('1100');
  await expect(other).not.toHaveAttribute('aria-invalid', 'true');
  await expect(results).toBeVisible();
  await expect(warning).toBeHidden();
  await expect(chart.locator('#af-flow-left')).toHaveText('$100');
});

test('each named expense has a ribbon, amount and selectable detail in both views', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/#flow-example');
  const chart = page.locator('#flow-example');
  const rows = chart.locator('#af-expense-rows [data-expense-row]');
  const destinations = chart.locator('.af-flow-destination');
  const detail = chart.locator('#af-flow-detail');
  await rows.first().locator('[data-expense-name]').fill('Rent');
  await expect(destinations.filter({ hasText: 'Rent' })).toContainText('$2,900');

  await chart.locator('#af-add-expense').press('Enter');
  const added = rows.last();
  const name = added.locator('[data-expense-name]');
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('Expense 3');
  expect(await name.evaluate(element => {
    const input = element as HTMLInputElement;
    return input.selectionStart === 0 && input.selectionEnd === input.value.length;
  })).toBe(true);
  const key = await added.getAttribute('data-expense-row');
  const ribbon = chart.locator(`[data-flow-ribbon="${key}"]`);
  const zeroPath = await ribbon.getAttribute('d');
  await name.fill('Groceries');
  await added.locator('[data-expense-amount]').fill('125.50');
  await expect(rows).toHaveCount(3);
  await expect(destinations).toHaveCount(5);
  await expect(chart.locator('[data-flow-ribbon]')).toHaveCount(5);
  await expect(ribbon).not.toHaveAttribute('d', zeroPath!);
  await expect(chart.locator('#af-budget-balance')).toHaveText('$74.50');

  const groceries = destinations.filter({ hasText: 'Groceries' });
  await groceries.press('Enter');
  await expect(groceries).toHaveAttribute('aria-pressed', 'true');
  await expect(groceries).toContainText('$125.50');
  await expect(detail).toContainText('Groceries');
  await expect(detail).toContainText('2.51%');
  await chart.getByRole('radio', { name: 'Per $100 of income' }).check();
  await expect(groceries).toContainText('$2.51');
  await expect(chart.locator('#af-flow-left')).toHaveText('$1.49');
  await expect(detail).toContainText('$125.50');

  await added.locator('[data-remove-expense]').press('Enter');
  await expect(rows).toHaveCount(2);
  await expect(groceries).toHaveCount(0);
  await expect(ribbon).toHaveCount(0);
  await expect(chart.locator('.af-flow-destination[aria-pressed="true"]')).toHaveCount(1);
  await expect(detail).not.toContainText('Groceries');
  await expect(chart.locator('#af-flow-left')).toHaveText('$4');
});

test('phone readers can move between the edited expense and its chart destination', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/#flow-example');
  const chart = page.locator('#flow-example');
  await chart.getByRole('button', { name: 'Add expense category' }).click();
  const row = chart.locator('[data-expense-row]').last();
  const name = row.locator('[data-expense-name]');
  const amount = row.locator('[data-expense-amount]');
  await name.fill('Transit');
  await name.press('Enter');
  await expect(amount).toBeFocused();
  await amount.fill('75');
  await chart.getByRole('button', { name: 'View chart', exact: true }).click();
  const destination = chart.locator('.af-flow-destination').filter({ hasText: 'Transit' });
  await expect(destination).toBeFocused();
  await expect(destination).toBeInViewport();
  await expect(destination).toHaveAttribute('aria-pressed', 'true');
  await chart.getByRole('button', { name: 'Edit monthly amount' }).press('Enter');
  await expect(amount).toBeFocused();
  await expect(amount).toBeInViewport();
  await amount.fill('85');
  await amount.press('Enter');
  await expect(destination).toBeFocused();
  await expect(destination).toContainText('$85');
});

test('all expense rows can be removed and restoring the sample recreates its categories', async ({ page }) => {
  await page.goto('/#flow-example');
  const chart = page.locator('#flow-example');
  const rows = chart.locator('#af-expense-rows [data-expense-row]');
  await rows.last().locator('[data-remove-expense]').click();
  await rows.first().locator('[data-remove-expense]').click();
  await expect(rows).toHaveCount(0);
  await expect(chart.locator('[data-flow-ribbon]')).toHaveCount(2);
  await expect(chart.locator('#af-budget-balance')).toHaveText('$4,100');
  await chart.locator('#af-add-expense').press('Enter');
  await rows.first().locator('[data-expense-name]').fill('Transit');
  await rows.first().locator('[data-expense-amount]').fill('110');
  await expect(chart.locator('#af-flow-left')).toHaveText('$3,990');

  await chart.locator('#af-budget-reset').click();
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveAttribute('data-expense-row', 'essentials');
  await expect(rows.nth(1)).toHaveAttribute('data-expense-row', 'other');
  await expect(rows.nth(0).locator('[data-expense-name]')).toHaveValue('Essentials');
  await expect(rows.nth(1).locator('[data-expense-name]')).toHaveValue('Other costs');
  await expect(chart.locator('#af-budget-essentials')).toHaveValue('2900');
  await expect(chart.locator('#af-budget-other')).toHaveValue('1000');
  await expect(chart.locator('.af-flow-destination')).toHaveCount(4);
  await expect(chart.locator('.af-flow-destination').filter({ hasText: 'Transit' })).toHaveCount(0);
  await expect(chart.locator('#af-flow-left')).toHaveText('$200');
});

test('expense names recover from blank, duplicate and reserved chart labels', async ({ page }) => {
  await page.goto('/#flow-example');
  const chart = page.locator('#flow-example');
  await chart.locator('#af-add-expense').click();
  const row = chart.locator('#af-expense-rows [data-expense-row]').last();
  const name = row.locator('[data-expense-name]');
  const results = chart.locator('#af-flow-results');
  for (const invalid of ['', 'essentials', 'SET ASIDE', 'Left Over']) {
    await name.fill(invalid);
    await expect(name).toHaveAttribute('aria-invalid', 'true');
    await expect(results).toBeHidden();
  }
  await name.fill('Utilities');
  await expect(name).not.toHaveAttribute('aria-invalid', 'true');
  await expect(results).toBeVisible();
  await expect(chart.locator('.af-flow-destination').filter({ hasText: 'Utilities' })).toContainText('$0');
});

test('glossary search keeps its letter filter and provides a no-results state', async ({ page }) => {
  await page.goto('/#glossary');
  const search = page.getByRole('searchbox', { name: 'Search glossary terms' });
  await search.fill('compound interest');
  await expect(page.locator('#glossStatus')).toHaveText('1 term');
  await page.getByRole('button', { name: 'A', exact: true }).press('Enter');
  await expect(page.locator('#glossStatus')).toHaveText(/No terms match/);
  await expect(search).toHaveValue('compound interest');
  await page.getByRole('button', { name: 'All', exact: true }).press('Enter');
  await expect(page.locator('#glossStatus')).toHaveText('1 term');
  await expect(page.locator('.term-item:visible')).toContainText('Compound Interest');
  await search.press('Enter');
  await expect(page.locator('.term-item:visible')).toBeFocused();
  await search.fill('unmatched phrase');
  await expect(page.getByRole('button', { name: 'Show results', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Clear filters', exact: true }).press('Enter');
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await expect(page.locator('.term-item:visible')).toHaveCount(22);
});

test('a glossary fragment reveals its term while preserving compatible filters', async ({ page }) => {
  await page.goto('/#glossary');
  const search = page.getByRole('searchbox', { name: 'Search glossary terms' });
  await search.fill('diversification');
  await page.getByRole('button', { name: 'A', exact: true }).click();
  const term = page.locator('#term-diversification');
  await expect(term).toBeHidden();
  await page.goto('/#term-diversification');
  await expect(term).toBeVisible();
  await expect(term).toBeInViewport();
  await expect(search).toHaveValue('diversification');
  await expect(page.locator('#glossStatus')).toHaveText('1 term');
});
