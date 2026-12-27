import type { FinancialPlan } from '../domain';
import { futureValueWithRecurringContributions } from '../finance-engine';
import { formatCadInput } from '../lib/formatters';
import { answerPlan, compareRetirement, compareSpending, type PlanAnswer, type PlanTool } from './planTools';

export type Comparison = { kind: 'age'; age: number } | { kind: 'spend'; change: number };
export type Reply = { answer: PlanAnswer; comparison?: Comparison; source: 'plan' | 'illustration' | 'ai' | 'help' };

function help(summary: string): Reply {
  return { source: 'help', answer: { title: 'Try a more specific question', summary } };
}

export function compare(plan: FinancialPlan, comparison: Comparison): Reply {
  const answer = comparison.kind === 'age'
    ? compareRetirement(plan, comparison.age)
    : compareSpending(plan, comparison.change);
  return { source: 'plan', comparison, answer };
}

// Only explicitly typed figures can change an illustration. No plan edits or model-generated numbers.
function readAmount(text: string): number | null {
  const match = /^(?:ca)?\$?(\d{1,7}|\d{1,3}(?:,\d{3}){1,2})(?:\.(\d{1,2}))?$/i.exec(text);
  if (!match) return null;
  const number = Number(match[1].replaceAll(',', '')) + Number((match[2] ?? '').padEnd(2, '0')) / 100;
  return number > 0 && number <= 1_000_000 ? Math.round(number * 100) / 100 : null;
}

function spendingChange(text: string): number | null {
  // The change must be monthly and have a direction. Reject ambiguous units and multiple amounts.
  const match = /^(?:(?:what if|how about|what happens if|suppose) )?(?:i |we )?(?:(?:spend|spent|spending) (\S+) (less|more)|(?:cut|reduce|increase|raise) (?:my |our )?(?:spending|expenses) by (\S+)) (?:each month|a month|per month|monthly|every month)$/.exec(text);
  if (!match) return null;
  const amount = readAmount(match[1] ?? match[3]);
  if (amount === null) return null;
  return match[2] === 'less' || /\b(cut|reduce)\b/.test(text) ? -amount : amount;
}

function growth(text: string): Reply | undefined {
  const match = /^(?:what if |how much (?:would|will) i have if )?(?:i )?(?:save|invest|invested|saved) (\S+) (?:a month|per month|each month|monthly) for (\d{1,2}) years?(?: at (\d{1,2}(?:\.\d{1,2})?)%(?: annually| per year)?)?$/.exec(text);
  if (!match) return;
  const monthly = readAmount(match[1]);
  const years = Number(match[2]);
  const rate = Number(match[3] ?? 0);
  if (!monthly || years < 1 || years > 60 || rate > 30) {
    return help('Use a positive monthly amount, a period of 1 to 60 years and an annual rate from 0% to 30%.');
  }
  const deposits = monthly * 12 * years;
  const balance = futureValueWithRecurringContributions({
    initialBalance: 0, annualRatePercent: rate, annualContribution: monthly * 12,
    contributionFrequency: 'monthly', years, contributionTiming: 'end',
  });
  return { source: 'illustration', answer: {
    title: 'Saving ' + formatCadInput(monthly) + ' a month',
    summary: 'Starting from zero, with month-end deposits for ' + years + (years === 1 ? ' year' : ' years') +
      ' and a steady ' + rate + '% annual return' + (match[3] ? '.' : ' because no rate was specified.'),
    metrics: [
      { label: 'Deposits', value: formatCadInput(deposits) },
      { label: 'Growth', value: formatCadInput(balance - deposits) },
      { label: 'Final balance', value: formatCadInput(balance) },
    ],
    detail: 'A separate CAD illustration, before taxes, fees and inflation. Returns can vary.',
    link: { to: '/scenarios', label: 'Explore scenarios' },
  } };
}

const topics: [PlanTool, RegExp][] = [
  ['netWorth', /\b(net worth|what am i worth|assets minus debts?)\b/],
  ['savingsRate', /\bsavings? rate\b|\b(percentage|percent|share) of (my )?income\b/],
  ['cashFlow', /\bcash ?flow\b|\b(left over|left after|left to save|surplus|shortfall|save each month|can i save|could i save|am i saving)\b/],
  ['fire', /\b(fire|financial independence|financially independent|(?:when|how soon|how early|what age) (?:can|could|will|might|would) (?:i|we) retire)\b/],
  ['retirement', /\b(retirement|retire|money last)\b/],
  ['debts', /\b(debts?|liabilities|i owe)\b/],
  ['income', /\b(income|paycheck|paycheque|take home|i earn|take-home)\b/],
  ['spending', /\b(spending|expenses|i spend)\b/],
];

const clean = (text: string) => text.trim().toLowerCase().replace(/[?.!]+$/, '').replace(/[’]/g, "'").replace(/\s+/g, ' ');
const narrowed = /\b(last|yesterday|today|week|next|tomorrow|ytd|this month|transactions?|groceries|rent|merchant|history)\b/;

export function localReply(plan: FinancialPlan, question: string, previous?: Comparison): Reply {
  const text = clean(question);
  const age = /^(?:(?:what if|could|can|if|what happens if|what happens when|suppose) )?(?:(?:i|we) )?(?:retire|retired|retiring|retirement) (?:at|by) (?:age )?(\d{1,3})$/.exec(text);
  if (age) return compare(plan, { kind: 'age', age: Number(age[1]) });
  const offset = /^(?:what if )?(?:i )?retire (a|one|two|three|four|five|\d{1,2}) years? (earlier|later)$/.exec(text);
  if (offset) {
    const count = /^\d+$/.test(offset[1]) ? Number(offset[1]) : Math.max(1, ['a', 'one', 'two', 'three', 'four', 'five'].indexOf(offset[1]));
    const delta = count * (offset[2] === 'earlier' ? -1 : 1);
    return compare(plan, { kind: 'age', age: plan.retirement.targetRetirementAge + delta });
  }
  const change = spendingChange(text);
  if (change !== null) return compare(plan, { kind: 'spend', change });
  const follow = /^(?:what about |how about |try |and )?(\S+)(?: instead)?$/.exec(text);
  if (previous && follow) {
    if (previous.kind === 'age' && /^\d{1,3}$/.test(follow[1])) {
      return compare(plan, { kind: 'age', age: Number(follow[1]) });
    }
    const amount = readAmount(follow[1]);
    if (previous.kind === 'spend' && amount) {
      return compare(plan, { kind: 'spend', change: Math.sign(previous.change) * amount });
    }
  }
  const savings = growth(text);
  if (savings) return savings;
  if (/^what (?:is|does) (?:fire|financial independence)(?: mean| stand for)?$/.test(text)) {
    return { source: 'help', answer: { title: 'Financial independence, retire early', summary: 'FIRE is the idea of building enough resources to cover living costs without relying on work income. Ask “When could I retire?” to check your own projection.', link: { to: '/guide', label: 'Read the planning guide' } } };
  }
  if (narrowed.test(text)) return help('The Planner models full years. It cannot look up individual transactions or historical periods. Try “What is my annual spending?”');
  if (!/[\d$%]|\b(should|recommend|buy|sell|transfer|delete|change|update|increase|reduce|what if|how do i|how to|explain|why)\b/.test(text)) {
    const match = topics.find(([, pattern]) => pattern.test(text));
    if (match) return { source: 'plan', answer: answerPlan(plan, match[0]) };
  }
  return help('Ask about net worth, cash flow, debt, savings rate or retirement. To test a change, try “Retire at 60” or “Spend $100 less per month”.');
}

// The existing Money AI service may explain a concept or select one of the
// read-only tools. Never render provider HTML, follow links, or trust supplied totals.
const lookupTools: PlanTool[] = ['netWorth', 'fire', 'cashFlow', 'income', 'spending', 'savingsRate'];
export function interpretReply(plan: FinancialPlan, question: string, payload: unknown): Reply {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Invalid answer');
  const data = payload as Record<string, unknown>;
  const intent = data.intent;
  if (data.version === 2 && (intent === 'explain' || intent === 'clarify')) {
    const text = data.explanation;
    if (typeof text !== 'string' || !text.trim() || text.length > 1600 ||
      Array.from(text).some(char => char < ' ' && !'\t\n\r'.includes(char)) ||
      /[@<>]|https?:|www\.|\w+\.(?:com|net|org|ca)\b|(?:\d[\s-]*){8}|\bsk-[a-z0-9_-]{10,}/i.test(text)) {
      throw new Error('Invalid explanation');
    }
    return { source: 'ai', answer: { title: intent === 'explain' ? 'AI explanation' : 'A little more context', summary: text.trim() } };
  }
  if (intent === 'unsupported') return help('Ask a general question about personal finance. I can’t recommend a trade, move money or change your plan.');
  const text = clean(question);
  const tool = lookupTools.find(name => name === intent);
  if (tool && data.subject === null && (data.period === 'thisMonth' || data.period === 'thisYear') && !narrowed.test(text) && !/[\d$%]/.test(text)) {
    return { source: 'plan', answer: answerPlan(plan, tool) };
  }
  if (data.version === 2 && intent === 'scenario' && data.subject === null && Array.isArray(data.inputs)) {
    const change = spendingChange(text);
    const [input] = data.inputs;
    if (change !== null && data.kind === (change < 0 ? 'spendLess' : 'spendMore') && data.inputs.length === 1 &&
      input?.field === 'monthly' && typeof input.value === 'string' && readAmount(input.value) === Math.abs(change)) {
      return compare(plan, { kind: 'spend', change });
    }
    if (data.kind === 'growth') {
      const illustration = growth(text);
      if (illustration) return illustration;
    }
  }
  return help('That request needs information this Planner does not model. Try asking about your overall yearly cash flow, or use the scenario tools to test one change.');
}
