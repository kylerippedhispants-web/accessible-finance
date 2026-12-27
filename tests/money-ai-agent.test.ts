import { afterEach, describe, expect, it, vi } from 'vitest';
import { interpretReply, localReply } from '../planner-app/src/assistant/agent';
import { askOnline } from '../planner-app/src/assistant/askOnline';
import { createDemoSnapshot } from '../planner-app/src/data/demoPlan';

const { plan } = createDemoSnapshot();
const call = vi.fn<typeof fetch>();
afterEach(() => {
  vi.unstubAllGlobals();
  call.mockReset();
});

describe('Money AI conversation', () => {
  it.each([
    ['How much can I save each month?', 'Cash flow'],
    ['When could I retire?', 'Financial independence'],
    ['How much do I earn?', 'Income'],
    ['What is my savings rate?', 'Savings rate'],
    ['What is my net worth?', 'Opening net worth'],
    ['How much debt do I have?', 'Debts'],
    ['What is my annual spending?', 'Spending'],
    ['How does my retirement look?', 'Retirement'],
  ])('looks up %s without a network', (question, title) => {
    expect(localReply(plan, question).answer.title).toContain(title);
  });

  it('supports explicit monthly comparisons and immediate follow-ups, without changes', () => {
    const copy = structuredClone(plan);
    const edit = localReply(plan, 'What if I cut my spending by $1,000.50 each month?');
    expect(edit.answer.summary).toContain('$12,006');
    expect(localReply(plan, 'How about $200?', edit.comparison).answer.title).toContain('$200 less');
    expect(localReply(plan, 'How about $200?').source).toBe('help');
    const age = localReply(plan, 'What if I retire two years earlier?');
    expect(age.answer.title).toContain('58');
    expect(localReply(plan, 'What about 62?', age.comparison).answer.title).toContain('62');
    expect(plan).toEqual(copy);
  });

  it('distinguishes a savings illustration from the plan', () => {
    const answer = localReply(plan, 'Invest $200 monthly for 10 years at 5%');
    expect(answer.source).toBe('illustration');
    expect(answer.answer.metrics?.[0].value).toBe('$24,000');
    expect(localReply(plan, 'Save $300 per month for 2 years').answer.metrics?.[2].value).toBe('$7,200');
  });

  it.each(['Spend $300 more every week', 'What if I earned $50 less per month?', 'What was my spending last year?',
    'I spent $250 less each month for 2 years', 'What if I spend $80 less and $10 more?', 'Should I sell my investments?',
    'Retire at 64 and spend $500 less', 'Spend -$10 more each month', 'Save USD 50 monthly for 10 years'])(
    'does not guess when asked: %s', question => {
      expect(localReply(plan, question).source).toBe('help');
    },
  );
});

describe('Online planner assistant', () => {
  it('stops when the guest browser cannot retain its quota cookie', async () => {
    vi.stubGlobal('fetch', call);
    call.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(askOnline(plan, 'What is a bond?', null, new AbortController().signal)).rejects.toThrow(/first-party cookies/);
    expect(call).toHaveBeenCalledTimes(2);
    expect(call.mock.calls[0][1]).toMatchObject({
      credentials: 'same-origin', headers: { 'X-Planner-Guest': '1' },
    });
  });

  it('never switches a missing cloud session or rejected account over to the guest quota', async () => {
    vi.stubGlobal('fetch', call);
    await expect(askOnline(plan, 'What is a bond?', undefined, new AbortController().signal)).rejects.toThrow();
    expect(call).not.toHaveBeenCalled();
    call.mockResolvedValue(new Response(null, { status: 401 }));
    await expect(askOnline(plan, 'What is a bond?', 'fictional', new AbortController().signal)).rejects.toThrow();
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('only releases the current question, and gets calculated amounts from the planner', async () => {
    vi.stubGlobal('fetch', call);
    call.mockResolvedValue(Response.json({ intent: 'netWorth', period: 'thisMonth', subject: null, amount: 12345 }));
    const question = 'How do my assets stack up against what I owe?';
    const result = await askOnline(plan, question, 'fictional', new AbortController().signal);
    expect(call).toHaveBeenCalledExactlyOnceWith('/.netlify/functions/planner-ai', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ question }), credentials: 'omit', redirect: 'error', cache: 'no-store',
      headers: { Authorization: 'Bearer fictional', 'Content-Type': 'application/json' },
    }));
    expect(result.answer.metrics?.[2].value).toBe('$350,000');
    expect(result.source).toBe('plan');
  });

  it('does not silently drop a period or a category, or use a model-supplied spending amount', () => {
    const q = 'What if I spend $300 less a month?';
    const data = { version: 2, intent: 'scenario', kind: 'spendLess', subject: null, inputs: [{ field: 'monthly', value: '350' }] };
    expect(interpretReply(plan, q, data).source).toBe('help');
    data.inputs[0].value = '300';
    expect(interpretReply(plan, q, data).answer.title).toBe('Spending $300 less per month');
    expect(interpretReply(plan, q, { ...data, kind: 'spendMore' }).source).toBe('help');
    for (const item of [{ period: 'lastMonth', subject: null }, { period: 'thisMonth', subject: 'books' }]) {
      expect(interpretReply(plan, 'How much did I spend?', { intent: 'spending', ...item }).source).toBe('help');
    }
  });

  it('accepts only plain bounded explanations and no returned actions', () => {
    const response = { intent: 'explain', version: 2, explanation: 'A sample answer.', url: 'https://example.invalid' };
    expect(interpretReply(plan, 'What is a bond?', response).answer).toEqual({ title: 'AI explanation', summary: 'A sample answer.' });
    for (const explanation of ['<script>', 'https://example.invalid', 'bank@example.test', 'abc'.repeat(600)]) {
      expect(() => interpretReply(plan, 'question', { ...response, explanation })).toThrow();
    }
    expect(interpretReply(plan, 'question', { intent: 'savePlan' }).source).toBe('help');
  });

  it('rejects common identifiers locally without making a request', async () => {
    vi.stubGlobal('fetch', call);
    for (const input of ['PIN 1234', 'test@example.invalid', '123 456 789', 'x'.repeat(401)]) {
      await expect(askOnline(plan, input, 'fictional', new AbortController().signal)).rejects.toThrow();
    }
    expect(call).not.toHaveBeenCalled();
  });

  it.each([401, 429, 500, 504])('does not echo or retry service error %s', async status => {
    vi.stubGlobal('fetch', call);
    call.mockResolvedValue(new Response('internal diagnostic', { status }));
    await expect(askOnline(plan, 'What is a bond?', 'fictional', new AbortController().signal)).rejects.not.toThrow(/internal diagnostic/);
    expect(call).toHaveBeenCalledTimes(1);
  });
});
