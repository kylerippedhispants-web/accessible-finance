import { expect, test, type Page } from '@playwright/test';

const googleLabel = 'Sign in with Google';
const fakeUserId = '11111111-1111-4111-8111-111111111111';
const tokenPart = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** All provider traffic is fulfilled locally: no real Google consent or cloud writes. */
async function fakeGoogleProvider(page: Page, baseURL: string, outcome: 'cancel' | 'success') {
  const origin = new URL(baseURL).origin;
  const requests: Array<{ path: string; method: string; bearer?: string }> = [];
  const authorizationRequests: URL[] = [];
  const now = Math.floor(Date.now() / 1000);
  const accessToken = `${tokenPart({ alg: 'HS256', typ: 'JWT' })}.${tokenPart({ sub: fakeUserId, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 3600 })}.fake-signature-for-browser-test`;
  const refreshToken = 'fake-google-refresh-token-for-browser-test';
  const fakeUser = {
    id: fakeUserId, aud: 'authenticated', role: 'authenticated',
    email: 'google-test@example.invalid', email_confirmed_at: '2026-01-01T00:00:00Z',
    created_at: '2026-01-01T00:00:00Z',
    app_metadata: { provider: 'google', providers: ['google'] },
    user_metadata: { given_name: 'Taylor', full_name: 'Taylor Example' },
    identities: [{ id: fakeUserId, user_id: fakeUserId, provider: 'google' }],
  };
  await page.context().route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin) return route.continue();
    if (!url.hostname.endsWith('.supabase.co')) return route.abort();
    requests.push({ path: url.pathname, method: request.method(), bearer: request.headers().authorization });
    if (url.pathname === '/auth/v1/authorize' && request.method() === 'GET') {
      authorizationRequests.push(url);
      const fragment = outcome === 'cancel'
        ? new URLSearchParams({ error: 'access_denied', error_description: 'private-provider-diagnostic' })
        : new URLSearchParams({ access_token: accessToken, refresh_token: refreshToken, token_type: 'bearer', expires_in: '3600', expires_at: String(now + 3600) });
      return route.fulfill({ status: 302, headers: { location: `${origin}/planner/dashboard#${fragment}` } });
    }
    if (url.pathname === '/auth/v1/user' && request.method() === 'GET') {
      return route.fulfill({ status: 200, json: fakeUser });
    }
    if (url.pathname === '/rest/v1/financial_plans' && request.method() === 'GET') {
      return route.fulfill({ status: 200, json: [] });
    }
    return route.fulfill({ status: 503, json: { message: 'Unexpected provider request blocked by the test.' } });
  });
  return { requests, authorizationRequests, accessToken, refreshToken };
}

async function openConfiguredPlanner(page: Page) {
  await page.goto('/planner/');
  await expect(page.locator('.auth-panel')).toBeVisible();
  const demoOnly = await page.getByRole('heading', { name: 'Cloud saving is unavailable here.', exact: true }).isVisible();
  test.skip(demoOnly, 'Google OAuth tests require the cloud-configured build; all Supabase traffic is mocked.');
  await expect(page.getByRole('button', { name: googleLabel, exact: true })).toBeVisible();
}

test('Google sign-in is absent when this deployment only supports Demo Mode', async ({ page, baseURL }) => {
  await fakeGoogleProvider(page, baseURL!, 'cancel');
  await page.goto('/planner/');
  await expect(page.locator('.auth-panel')).toBeVisible();
  const demoOnly = await page.getByRole('heading', { name: 'Cloud saving is unavailable here.', exact: true }).isVisible();
  test.skip(!demoOnly, 'This assertion covers the Demo-only build; configured behavior is tested below.');
  await expect(page.getByRole('button', { name: googleLabel, exact: true })).toHaveCount(0);
});

test('Google is offered for sign-in and signup, not email password recovery', async ({ page, baseURL }) => {
  await fakeGoogleProvider(page, baseURL!, 'cancel');
  await page.setViewportSize({ width: 320, height: 900 });
  await openConfiguredPlanner(page);
  await page.locator('.auth-tabs').getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('button', { name: googleLabel, exact: true })).toBeVisible();
  await page.locator('.auth-tabs').getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Forgot your password?', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Reset your password.', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: googleLabel, exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('keyboard Google sign-in needs no password and a cancelled callback gives a safe retry', async ({ page, baseURL }) => {
  const provider = await fakeGoogleProvider(page, baseURL!, 'cancel');
  await page.setViewportSize({ width: 320, height: 900 });
  await openConfiguredPlanner(page);
  const google = page.getByRole('button', { name: googleLabel, exact: true });
  await google.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText(/cancelled|declined/i);
  await expect(google).toBeEnabled();
  expect(provider.authorizationRequests).toHaveLength(1);
  expect(provider.authorizationRequests[0].searchParams.get('provider')).toBe('google');
  expect(provider.authorizationRequests[0].searchParams.get('redirect_to')).toBe(`${new URL(baseURL!).origin}/planner/dashboard`);
  expect(provider.authorizationRequests[0].searchParams.has('access_type')).toBe(false);
  expect(provider.requests.every((request) => request.method === 'GET')).toBe(true);
  expect(page.url()).not.toMatch(/access_denied|error_description|private-provider-diagnostic/);
  await expect(page.locator('body')).not.toContainText('private-provider-diagnostic');
  await expect(page.locator('body')).not.toContainText('Enter a valid email address.');
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
});

test('successful Google callback opens onboarding without persisting tokens or writing a plan', async ({ page, baseURL }) => {
  const provider = await fakeGoogleProvider(page, baseURL!, 'success');
  await openConfiguredPlanner(page);
  await page.getByRole('button', { name: googleLabel, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Build your first financial independence estimate.', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/planner\/onboarding$/);
  expect(provider.requests.filter((request) => request.path === '/auth/v1/user')).toHaveLength(1);
  expect(provider.requests.some((request) => request.path === '/rest/v1/financial_plans' && request.bearer === `Bearer ${provider.accessToken}`)).toBe(true);
  expect(provider.requests.every((request) => request.method === 'GET')).toBe(true);
  const storedValues = await page.evaluate(() => [
    ...Object.values(localStorage), ...Object.values(sessionStorage),
  ].join('\n'));
  expect(storedValues).not.toContain(provider.accessToken);
  expect(storedValues).not.toContain(provider.refreshToken);
  expect(storedValues).not.toContain('google-test@example.invalid');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Welcome back.', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: googleLabel, exact: true })).toBeVisible();
});

test('Money AI sends only the signed-in question and discards a cancelled response', async ({ page, baseURL }) => {
  const provider = await fakeGoogleProvider(page, baseURL!, 'success');
  const calls: string[] = [];
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  let savedPlanId: string | undefined;
  await page.route('**/rest/v1/rpc/save_planner_snapshot', route => {
    savedPlanId = route.request().postDataJSON().p_payload.plan.id;
    return route.fulfill({ json: 1 });
  });
  await page.route('**/.netlify/functions/planner-ai', async route => {
    const request = route.request();
    calls.push(request.postData()!);
    expect(request.method()).toBe('POST');
    expect(request.headers().authorization).toBe('Bearer ' + provider.accessToken);
    expect(request.headers().origin).toBe(new URL(baseURL!).origin);
    if (calls.length === 1) return route.fulfill({ json: { intent: 'income', period: 'thisYear', subject: null } });
    if (calls.length === 2 || calls.length === 4) return route.fulfill({ json: { version: 2, intent: 'explain', explanation: 'An example explanation.' } });
    await pending;
    return route.fulfill({ json: { version: 2, intent: 'explain', explanation: 'Late answer.' } });
  });
  await openConfiguredPlanner(page);
  await page.getByRole('button', { name: googleLabel, exact: true }).click();
  await page.locator('#onboarding-firstName').fill('PrivateTaylor');
  await page.locator('#onboarding-income').fill('81234');
  await page.locator('#onboarding-expenses').fill('34567');
  await page.getByRole('button', { name: 'See my FIRE estimate' }).click();
  const check = page.getByRole('button', { name: 'Check for updates', exact: true });
  await expect(check).toBeVisible();
  const checks: string[] = [];
  await page.route('**/rest/v1/financial_plans?*', route => {
    const query = new URL(route.request().url()).searchParams;
    checks.push(query.get('select')!);
    expect(query.get('user_id')).toBe('eq.' + fakeUserId);
    expect(query.get('id')).toBe('eq.' + savedPlanId);
    return route.fulfill({ json: [{ id: savedPlanId, user_id: fakeUserId, revision: 1 }] });
  });
  await check.click();
  await expect(page.locator('.plan-sync.synced')).toContainText('Saved to your account');
  expect(checks).toContain('id,user_id,revision');
  await page.getByRole('link', { name: 'Ask Money AI', exact: true }).click();
  const field = page.getByRole('textbox', { name: 'Your question' });
  await field.fill('What is my net worth?');
  await field.press('Enter');
  await expect(page.locator('.money-latest')).toBeVisible();
  await page.getByRole('button', { name: 'Online AI', exact: true }).click();
  await page.getByRole('button', { name: /Explain compound growth/ }).click();
  await expect(field).toHaveValue('Explain compound growth with a simple example.');
  await field.fill('Email me at test@example.invalid');
  await field.press('Enter');
  await expect(page.getByText(/Remove email addresses/)).toBeVisible();
  expect(calls).toEqual([]);
  await field.fill('What do I earn?');
  await field.press('Enter');
  await expect(page.locator('.money-latest')).toContainText('$81,234');
  await field.fill('What is the difference between cash flow and net worth?');
  await page.getByRole('button', { name: 'Send to AI' }).click();
  await expect(page.locator('.money-latest')).toContainText('An example explanation.');
  expect(calls.map(body => JSON.parse(body))).toEqual([
    { question: 'What do I earn?' },
    { question: 'What is the difference between cash flow and net worth?' },
  ]);
  try {
    await field.fill('What is a bond?');
    await field.press('Enter');
    await expect.poll(() => calls.length).toBe(3);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Stopped waiting' })).toBeVisible();
  } finally {
    finish();
  }
  await page.getByRole('button', { name: 'New chat' }).click();
  await expect(page.locator('.money-turn')).toHaveCount(0);
  expect(calls).toHaveLength(3);
  expect(await page.evaluate(() => [...Object.values(sessionStorage), ...Object.values(localStorage)].join(' ')))
    .not.toMatch(/What do I earn|An example explanation|What is a bond/);

  await page.getByRole('link', { name: 'Income', exact: true }).click();
  const trigger = page.getByRole('button', { name: /Explain income/ });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: /Money AI/ });
  await expect(dialog).toContainText('$81,234');
  await dialog.getByRole('button', { name: 'Online AI', exact: true }).click();
  await dialog.getByRole('button', { name: /effective tax rate/ }).click();
  const question = await dialog.getByRole('textbox').inputValue();
  expect(question).not.toMatch(/PrivateTaylor|81,?234/);
  expect(calls).toHaveLength(3);
  await dialog.getByRole('button', { name: 'Send to AI' }).click();
  await expect(dialog).toContainText('An example explanation.');
  expect(JSON.parse(calls[3])).toEqual({ question });
  await dialog.getByRole('button', { name: 'Close Money AI' }).click();
  await trigger.click();
  await expect(dialog).toContainText('$81,234');
  await expect(dialog).not.toContainText('An example explanation.');
  await expect(dialog.getByRole('button', { name: 'On this device' })).toHaveAttribute('aria-pressed', 'true');
});
