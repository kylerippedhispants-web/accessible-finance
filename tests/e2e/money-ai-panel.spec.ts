import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  await page.goto('/planner/');
  await page.getByLabel('Choose a fictional example').selectOption('alex');
  await page.getByRole('button', { name: 'Try the fictional demo' }).click();
  await expect(page.getByRole('heading', { name: 'Your FIRE outlook' })).toBeVisible();
});

function storage(page: Page) {
  return page.evaluate(() => ({ session: { ...sessionStorage }, local: { ...localStorage } }));
}

test('opening an explanation keeps unsubmitted fields private, preserves drafts and restores focus', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => { if (request.method() !== 'GET') requests.push(request.url()); });
  await page.getByRole('link', { name: 'Income', exact: true }).click();
  await page.getByRole('button', { name: 'Add income', exact: true }).click();
  const name = page.getByLabel('Income name');
  await name.fill('Fictional summer job');
  await page.getByLabel('Amount').fill('5000');
  const before = await storage(page);
  const trigger = page.getByRole('button', { name: /Explain income/ });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const panel = page.getByRole('dialog', { name: /Money AI · Income/ });
  await expect(panel).toHaveAttribute('aria-modal', 'true');
  await expect(panel.getByRole('button', { name: 'Close Money AI' })).toBeFocused();
  await expect(panel).toContainText('$125,000');
  await expect(panel).not.toContainText('Fictional summer job');
  await page.keyboard.press('Tab');
  await expect(panel.getByRole('button', { name: /How much can I save/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(panel.getByRole('region', { name: 'Latest answer' })).toContainText('$27,900');
  await expect(panel.getByRole('link', { name: 'Open dashboard' })).toHaveCount(0);
  await panel.getByRole('textbox').fill('Fictional chat draft');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page).toHaveURL(/\/planner\/income$/);
  await expect(name).toHaveValue('Fictional summer job');
  expect(await storage(page)).toEqual(before);
  await page.getByRole('button', { name: 'Add to plan' }).click();
  await trigger.click();
  await expect(panel.locator('.money-metrics')).not.toContainText('$125,000');
  await expect(panel.locator('.money-metrics')).toContainText('Gross income');
  await expect(panel.getByRole('textbox')).toHaveValue('');
  await panel.getByRole('button', { name: 'Close Money AI' }).click();
  await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeEnabled();
  expect(requests).toEqual([]);
});

test('the dashboard can preview a follow-up age offline without saving or resetting other sliders', async ({ page, context }) => {
  await context.setOffline(true);
  const age = page.getByRole('slider', { name: /Retirement age/i });
  const inflation = page.getByRole('slider', { name: /Inflation/i });
  const trigger = page.getByRole('button', { name: /Explain this what-if/ });
  const before = await storage(page);
  await age.fill('59');
  await inflation.fill('2.5');
  await page.getByLabel('Scenario name').fill('Fictional preview');
  await trigger.click();
  const panel = page.getByRole('dialog', { name: /Money AI/ });
  await expect(panel).toContainText('60 to 59');
  const comparison = await panel.locator('.money-metrics dd').last().innerText();
  await panel.getByRole('button', { name: /retire two years earlier/ }).click();
  const latest = panel.getByRole('region', { name: 'Latest answer' });
  await expect(latest).toContainText('Retiring at age 57');
  await expect(latest).toContainText('Baseline age 59');
  expect(Math.round(Number((await latest.locator('dd').first().innerText()).replace(/[$,]/g, ''))))
    .toBe(Number(comparison.replace(/[$,]/g, '')));
  await expect(age).toHaveValue('59');
  await panel.getByRole('button', { name: /Preview age 57/ }).click();
  await expect(age).toHaveValue('57');
  await expect(age).toBeFocused();
  await expect(inflation).toHaveValue('2.5');
  await expect(page.getByLabel('Scenario name')).toHaveValue('Fictional preview');
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeDisabled();
  expect(await storage(page)).toEqual(before);
});

test('scenario explanations match on-screen balances in both dollar views and use the preview for follow-ups', async ({ page }) => {
  await page.getByRole('link', { name: 'Scenarios', exact: true }).click();
  await page.getByRole('button', { name: /Test retirement at 55/ }).click();
  const panel = page.getByRole('dialog', { name: /Money AI/ });
  for (const view of ['Nominal', 'Today’s dollars']) {
    await page.getByRole('button', { name: view, exact: true }).click();
    const values = await page.locator('.comparison-stats strong').allTextContents();
    await page.getByRole('button', { name: /Explain this comparison/ }).click();
    await expect(panel.locator('dd')).toHaveText(values.slice(0, 2));
    await expect(panel).toContainText(view === 'Nominal' ? 'nominal dollars' : '2026 dollars');
    await panel.getByRole('button', { name: /How does my retirement look/ }).click();
    await expect(panel.locator('.money-latest')).toContainText('Retirement at age 55');
    await page.keyboard.press('Escape');
    await expect(page.getByText('Unsaved preview', { exact: true })).toBeVisible();
  }
});

test('guest handoff requires review and sends only the edited question, even in a preview', async ({ page }) => {
  const sent: string[] = [];
  await page.route('**/.netlify/functions/planner-ai', route => {
    const request = route.request();
    expect(request.headers()['x-planner-guest']).toBe('1');
    expect(request.headers().authorization).toBeUndefined();
    sent.push(request.postData()!);
    return route.fulfill({ json: { version: 2, intent: 'explain', explanation: 'A fictional explanation.' } });
  });
  await page.getByRole('slider', { name: /Retirement age/i }).fill('54');
  await page.getByRole('button', { name: /Explain this what-if/ }).click();
  const panel = page.getByRole('dialog', { name: /Money AI/ });
  const field = panel.getByRole('textbox');
  await field.fill('Why does inflation matter?');
  await field.press('Enter');
  await panel.getByRole('button', { name: 'Edit for Online AI' }).click();
  await expect(field).toHaveValue('Why does inflation matter?');
  await expect(field).toBeFocused();
  await expect(field).toHaveAccessibleDescription(/OpenAI/);
  expect(sent).toEqual([]);
  await field.fill('Explain inflation.');
  await panel.getByRole('button', { name: 'Send to AI' }).click();
  await expect(panel).toContainText('A fictional explanation.');
  expect(sent.map(body => JSON.parse(body))).toEqual([{ question: 'Explain inflation.' }]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('slider', { name: /Retirement age/i })).toHaveValue('54');
});

test('mobile panel keyboard controls, accessibility and enlarged text', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const trigger = page.getByRole('button', { name: /Explain my FIRE estimate/ });
  await trigger.click();
  const panel = page.getByRole('dialog', { name: /Money AI/ });
  await expect(panel).toContainText('2050');
  await expect(panel.getByRole('button', { name: 'Close Money AI' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(panel.getByRole('button', { name: 'Close Money AI' })).toBeFocused();
  expect((await new AxeBuilder({ page }).include('.money-panel').analyze()).violations).toEqual([]);
  await page.setViewportSize({ width: 320, height: 700 });
  for (const size of ['100%', '200%']) {
    await page.evaluate(value => { document.documentElement.style.fontSize = value; }, size);
    for (const selector of ['.money-panel', '.money-panel-frame', '.money-panel-bar', '.money-page']) {
      expect(await page.locator(selector).evaluate(el => el.scrollWidth <= el.clientWidth + 1), selector + size).toBe(true);
    }
  }
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});
