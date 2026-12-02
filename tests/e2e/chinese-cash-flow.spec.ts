import { expect, test } from '@playwright/test';

test.beforeEach(async ({ context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  // The explanations must update even if a third-party translation request is unavailable.
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await context.addInitScript(() => localStorage.setItem('accessibleFinanceLanguage', 'zh-CN'));
});

test('the homepage explains shortfalls, zero income and invalid amounts in Chinese after edits', async ({ page }) => {
  await page.goto('/#flow-example');
  const income = page.locator('#af-budget-income');
  const warning = page.locator('#af-flow-warning');
  await income.fill('4000');
  await expect(warning).toContainText('每月缺口为 CAD 800');
  await page.locator('#af-flow-view [value="hundred"]').check();
  await expect(page.locator('#af-flow-live')).toContainText('每 CAD 100 收入缺口为 CAD 20');
  await page.locator('[data-category="savings"].af-flow-destination').click();
  await expect(page.locator('#af-flow-detail-title')).toHaveText('计划储蓄');
  await expect(page.locator('#af-flow-detail-amount')).toContainText('每月 CAD 900，占收入的 22.5%');
  await expect(page.locator('#af-flow-detail-note')).toContainText('储蓄或投资');
  await income.fill('0');
  await expect(warning).toContainText('输入大于零的收入');
  await income.fill('-1');
  await expect(page.locator('#af-budget-income-error')).toHaveText('请输入零或正数，最多保留两位小数。');
  await expect(warning).toContainText('请修改标出的预算项目');
  await page.locator('#af-budget-reset').click();
  await expect(page.locator('#af-flow-live')).toContainText('已恢复示例预算，每月结余 CAD 200');
});

for (const [edition, currency] of [['ca', 'CAD'], ['us', 'USD']]) {
  test(`${edition} cash-flow explanations stay in Chinese across surplus, balance, shortfall and period changes`, async ({ page }) => {
    await page.goto('/cash-flow?edition=' + edition);
    const income = page.locator('#income-amount-0');
    const position = page.locator('#cashPositionNote');
    await income.fill('6000');
    await expect(position).toHaveText(`${currency} 1,700 尚未分配给支出项目或储蓄目标。`);
    await expect(page.locator('#savingsNote')).toContainText('已计入储蓄和投资');
    await page.locator('#expenses-name-0').fill('My rent');
    await expect(page.locator('#largestExpense')).toHaveText('My rent');
    await expect(page.locator('#largestExpenseNote')).toContainText('占总支出的 34%');
    await income.fill('4300');
    await expect(position).toHaveText('输入的收入与支出相等。');
    await income.fill('3000');
    await expect(position).toContainText(`${currency} 1,300 的缺口`);
    await page.locator('label').filter({ has: page.locator('input[name="period"][value="annual"]') }).click();
    await expect(position).toContainText(`${currency} 15,600 的缺口`);
    await expect(page.locator('#sankeyDescription')).toContainText('完整金额见现金流明细表');
    await expect(page.locator('#sankeyDescription')).toContainText('My rent');
    await expect(page.locator('#breakdownBasis')).toHaveText('占全年总支出的比例');
  });
}
