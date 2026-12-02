import { expect, test } from '@playwright/test';

test.beforeEach(async ({ context, baseURL, page }) => {
  const origin = new URL(baseURL!).origin;
  await context.route('**/*', route => (
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort()
  ));
  await page.goto('/#flow-example');
});

test('the cash-flow chart identifies Canadian dollars for translation and keeps edited amounts', async ({ page }) => {
  const total = page.locator('#af-flow-income');
  const name = page.locator('#af-budget-other-name');
  const amount = page.locator('#af-budget-other');
  const other = page.locator('.af-flow-destination[data-category="other"]');
  await expect(total).toHaveText('$5,000');
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('af:languagechange', { detail: { language: 'zh-CN' } })));
  await expect(total).toHaveText('CAD 5,000');
  await name.fill('交通');
  await amount.fill('168.50');
  await other.click();
  await expect(page.locator('#af-flow-detail-amount')).toContainText('CAD 168.50 per month');
  await page.getByRole('radio', { name: 'Per CAD 100 of income' }).check();
  await expect(other).toContainText('CAD 3.37');
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('af:languagechange', { detail: { language: 'en' } })));
  await expect(other).toContainText('$3.37');
  await expect(name).toHaveValue('交通');
  await expect(amount).toHaveValue('168.50');
});

test('savings buttons announce the amount available to add or remove at a boundary', async ({ page }) => {
  const range = page.getByRole('slider', { name: 'Change the amount set aside' });
  await page.getByLabel('Income after tax', { exact: true }).fill('4812.34');
  const increase = page.getByRole('button', { name: 'Increase savings by $12.34', exact: true });
  await increase.press('Enter');
  await expect(range).toHaveValue('912.34');
  await expect(page.locator('#af-flow-up')).toBeDisabled();

  await range.press('Home');
  await range.press('ArrowRight');
  await expect(range).toHaveValue('0.01');
  await page.getByRole('button', { name: 'Decrease savings by $0.01', exact: true }).press('Enter');
  await expect(range).toHaveValue('0');
  await expect(page.locator('#af-flow-down')).toBeDisabled();
});

test('renaming an expense and adding or removing a zero-dollar row keep the chosen savings range', async ({ page }) => {
  const range = page.getByRole('slider', { name: 'Change the amount set aside' });
  await page.locator('#af-budget-income').fill('4000');
  await range.press('Home');
  await range.press('ArrowRight');
  await expect(range).toHaveValue('50');
  await expect(range).toHaveAttribute('max', '900');

  await page.locator('#af-budget-other-name').fill('Utilities');
  await expect(range).toHaveAttribute('max', '900');
  await page.getByRole('button', { name: 'Add expense category' }).press('Enter');
  await expect(range).toHaveAttribute('max', '900');
  await page.locator('[data-expense-row]').last().locator('[data-remove-expense]').press('Enter');
  await expect(range).toHaveAttribute('max', '900');
  await expect(range).toHaveValue('50');
});

test('expense validation rejects names that render like reserved or existing labels', async ({ page }) => {
  const name = page.locator('#af-budget-other-name');
  const results = page.locator('#af-flow-results');
  for (const reserved of ['Set   aside', 'LEFT  OVER']) {
    await name.fill(reserved);
    await expect(name).toHaveAttribute('aria-invalid', 'true');
    await expect(results).toBeHidden();
  }
  await page.locator('#af-budget-essentials-name').fill('Rent payment');
  await name.fill('Rent    payment');
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(results).toBeHidden();

  await name.fill('Utilities');
  await expect(results).toBeVisible();
  await expect(name).not.toHaveAttribute('aria-invalid', 'true');
});
