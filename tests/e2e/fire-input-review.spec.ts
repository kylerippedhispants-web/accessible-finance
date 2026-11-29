import { expect, test } from '@playwright/test';

for (const route of ['/fire', '/us/fire']) {
  test(`${route} withholds invalid estimates and includes the selected final age`, async ({ page, context, baseURL }) => {
    await context.route('**/*', request => (
      new URL(request.request().url()).origin === new URL(baseURL!).origin ? request.continue() : request.abort()
    ));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(route);
    const amount = page.locator('#fireNumber');
    const initialAmount = await amount.innerText();
    const rate = page.locator('#withdrawalRate');
    for (const invalid of ['0', '', '9']) {
      await rate.fill(invalid);
      await expect(rate).toHaveAttribute('aria-invalid', 'true');
      await expect(rate).toHaveAccessibleDescription(/Enter/);
      await expect(amount).toBeHidden();
      await expect(page.locator('.fire-input-status')).toBeVisible();
      await expect(page.locator('#projectionRows')).toContainText('The projection will appear');
    }
    await rate.fill('4');
    await expect(amount).toBeVisible();
    await expect(amount).toHaveText(initialAmount);
    const current = page.locator('#currentAge');
    const target = page.locator('#targetAge');
    await current.fill('60');
    await expect(target).toHaveAccessibleDescription(/at least your current age/);
    await expect(amount).toBeHidden();
    await current.fill('20');
    await target.fill('90');
    await expect(page.locator('#projectionRows tr:last-child td').first()).toHaveText('90');
    await expect(amount).toHaveText(initialAmount);
  });
}
