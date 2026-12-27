import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
});

async function openDemoAssistant(page: Page) {
  await page.goto('/planner/');
  await page.getByLabel('Choose a fictional example').selectOption('alex');
  await page.getByRole('button', { name: 'Try the fictional demo' }).click();
  await expect(page).toHaveURL(/\/planner\/dashboard$/);
  await page.getByRole('link', { name: 'Ask Money AI', exact: true }).click();
  await expect(page).toHaveURL(/\/planner\/money-ai$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Money AI' })).toBeVisible();
}

const storedData = (page: Page) => page.evaluate(() => ({
  session: { ...sessionStorage },
  local: { ...localStorage },
}));

test('demo suggestions answer offline without sending requests, editing the plan or storing chat', async ({ page, context }) => {
  const requests: string[] = [];
  page.on('request', request => {
    if (request.method() !== 'GET' || ['xhr', 'fetch', 'ping'].includes(request.resourceType())) {
      requests.push(request.url());
    }
  });
  await openDemoAssistant(page);
  const before = await storedData(page);
  await expect(page.getByRole('button', { name: 'Online AI' })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: 'On this device' })).toHaveAttribute('aria-pressed', 'true');
  const input = page.getByRole('textbox', { name: 'Your question' });
  await expect(input).toHaveAccessibleDescription(/Nothing is sent to AI/);
  await context.setOffline(true);
  await page.getByRole('button', { name: /What’s my net worth/ }).press('Enter');
  const latest = page.getByRole('region', { name: 'Latest answer' });
  await expect(latest).toBeFocused();
  await expect(latest).toContainText('$350,000');
  await input.fill('What if I retire at 57?');
  await input.press('Enter');
  await expect(latest.getByRole('heading')).toContainText('age 57');
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeDisabled();
  expect(await storedData(page)).toEqual(before);
  expect(requests).toEqual([]);
});

test('a visitor can use Money AI without a Planner account or any automatic submissions', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const calls: string[] = [];
  await page.route('**/.netlify/functions/planner-ai', async route => {
    const request = route.request();
    expect(request.headers().authorization).toBeUndefined();
    expect(request.headers()['x-planner-guest']).toBe('1');
    calls.push(request.postData()!);
    if (calls.length === 1) return route.fulfill({
      status: 204, headers: { 'set-cookie': 'af_money_guest=' + 'a'.repeat(64) + '; Path=/.netlify/functions/planner-ai; HttpOnly; SameSite=Strict' },
    });
    expect((await request.allHeaders()).cookie).toContain('af_money_guest=');
    if (calls.length === 2) return route.fulfill({ json: { version: 2, intent: 'explain', explanation: 'An example explanation.' } });
    return route.fulfill({ status: 429 });
  });
  await page.goto('/planner/');
  await page.getByRole('button', { name: 'Try Money AI', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Online AI' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#money-disclosure')).toContainText('OpenAI');
  await page.getByRole('button', { name: /Explain compound growth/ }).click();
  const input = page.getByRole('textbox', { name: 'Your question' });
  const question = await input.inputValue();
  expect(calls).toHaveLength(0);
  await page.getByRole('button', { name: 'Send to AI' }).click();
  await expect(page.locator('.money-latest')).toContainText('An example explanation.');
  expect(calls.map(body => JSON.parse(body))).toEqual([{ question }, { question }]);
  await input.fill('What is inflation?');
  await input.press('Enter');
  await expect(page.getByText(/question limit was reached/)).toBeVisible();
  expect(calls).toHaveLength(3);
  expect(JSON.parse(calls[2])).toEqual({ question: 'What is inflation?' });
  await page.getByRole('button', { name: 'On this device' }).click();
  await input.fill('What’s my net worth?');
  await input.press('Enter');
  await expect(page.locator('.money-latest')).toContainText('Opening net worth');
  expect(calls).toHaveLength(3);
});

test('retirement follow-ups use the baseline and clearing or leaving the chat forgets the comparison', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openDemoAssistant(page);
  const input = page.getByRole('textbox', { name: 'Your question' });
  const latest = page.getByRole('region', { name: 'Latest answer' });
  await input.fill('What if I retire two years earlier?');
  await input.press('Enter');
  await expect(latest.getByRole('heading')).toHaveText('Retiring at age 58 in 2052');
  await input.fill('What about 64?');
  await input.press('Enter');
  await expect(latest.getByRole('heading')).toHaveText('Retiring at age 64 in 2058');
  await expect(latest).toContainText('Baseline age 60');
  await page.getByText('Earlier questions (1)').click();
  await expect(page.getByRole('heading', { name: 'Retiring at age 58 in 2052' })).toBeVisible();
  await page.getByRole('button', { name: 'New chat' }).click();
  await expect(input).toBeFocused();
  await expect(latest).toHaveCount(0);
  await expect(page.getByText(/Earlier questions/)).toHaveCount(0);
  await input.fill('What about 64?');
  await input.press('Enter');
  await expect(latest.getByRole('heading')).toHaveText('Try a more specific question');
  await input.fill('Unsent fictional draft');
  await page.getByRole('navigation', { name: 'Planner sections' }).getByRole('link', { name: 'Dashboard' }).click();
  await page.getByRole('link', { name: 'Ask Money AI', exact: true }).click();
  await expect(input).toHaveValue('');
  await expect(latest).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New chat' })).toHaveCount(0);
});

test('spending suggestions preserve direction and keep the answer readable across screen sizes', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openDemoAssistant(page);
  const latest = page.getByRole('region', { name: 'Latest answer' });
  await page.getByRole('button', { name: /spent \$200 less a month/ }).click();
  await expect(latest).toContainText('$30,300');
  await page.getByRole('button', { name: /What about \$100/ }).click();
  await expect(latest.getByRole('heading')).toHaveText('Spending $100 less per month');
  await expect(latest).toContainText('$29,100');
  const input = page.getByRole('textbox', { name: 'Your question' });
  await input.fill('Spend $125 more per month');
  await page.getByRole('button', { name: 'Ask my plan' }).click();
  await expect(latest).toContainText('$26,400');
  await input.fill('What about $150?');
  await input.press('Enter');
  await expect(latest.getByRole('heading')).toHaveText('Spending $150 more per month');
  await expect(latest).toContainText('$26,100');
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 812 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(width)).toBe(true);
    expect(await latest.evaluate(el => el.scrollWidth <= el.clientWidth + 1), String(width)).toBe(true);
  }
  const audit = await new AxeBuilder({ page }).analyze();
  expect(audit.violations).toEqual([]);
});
