import { describe, expect, it } from 'vitest';
import {
  answerPlan, compareRetirement, compareSpending, type PlanAnswer, type PlanTool,
} from '../planner-app/src/assistant/planTools';
import { createBlankPlan, createDemoSnapshot, DEMO_PRESETS } from '../planner-app/src/data/demoPlan';
import { estimateFireTarget, projectFinances } from '../planner-app/src/finance-engine';
import { formatCadInput } from '../planner-app/src/lib/formatters';

const tools: PlanTool[] = ['netWorth', 'income', 'spending', 'debts', 'savingsRate', 'cashFlow', 'fire', 'retirement'];

function values(answer: PlanAnswer) {
  return answer.metrics?.map(metric => metric.value);
}

describe('read-only planner tools', () => {
  it.each(DEMO_PRESETS)('keeps $name private and unchanged', ({ id }) => {
    const { plan } = createDemoSnapshot(id);
    plan.name = 'Private plan';
    plan.profile.firstName = 'Private person';
    plan.incomeSources[0].name = 'Private employer';
    plan.assets[0].name = 'Private institution';
    const original = structuredClone(plan);
    const answers = [...tools.map(tool => answerPlan(plan, tool)), compareRetirement(plan, 67), compareSpending(plan, -50)];
    for (const answer of answers) {
      expect(answer.metrics?.length ?? 0).toBeLessThanOrEqual(3);
      expect(JSON.stringify(answer)).not.toMatch(/Private|NaN|Infinity|undefined|demo-plan/);
      expect(JSON.stringify(answer)).not.toContain(plan.profile.dateOfBirth);
    }
    expect(plan).toEqual(original);
  });

  it('matches opening balances on the dashboard and excludes future or disabled entries', () => {
    const { plan } = createDemoSnapshot();
    expect(values(answerPlan(plan, 'netWorth'))).toEqual(['$800,000', '$450,000', '$350,000']);
    plan.assets[0].enabled = false;
    plan.assets[1].startYear = plan.baseYear + 1;
    plan.debts[0].startYear = plan.baseYear + 1;
    expect(values(answerPlan(plan, 'netWorth'))).toEqual(['$700,000', '$0', '$700,000']);
    expect(answerPlan(plan, 'debts').metrics).toBeUndefined();
  });

  it('uses after-tax cash flow before investment contributions, and gross income for the rate', () => {
    const { plan } = createDemoSnapshot();
    const [year] = projectFinances(plan);
    expect(values(answerPlan(plan, 'income'))).toEqual(['$125,000', '$27,500', '$97,500']);
    expect(values(answerPlan(plan, 'spending'))).toEqual(['$36,000', '$3,000']);
    expect(values(answerPlan(plan, 'debts'))).toEqual(['$450,000', '$33,600', formatCadInput(year.debtInterest)]);
    expect(values(answerPlan(plan, 'cashFlow'))).toEqual(['$97,500', '$27,900', '$2,325']);
    expect(values(answerPlan(plan, 'savingsRate'))).toEqual(['$125,000', '$27,900', '22.3%']);
    plan.incomeSources[0].enabled = false;
    expect(answerPlan(plan, 'savingsRate').metrics).toBeUndefined();
    expect(values(answerPlan(plan, 'cashFlow'))).toEqual(['$0', '-$69,600', '-$5,800']);
  });

  it('uses the model’s opening non-property assets for FIRE and closing real net worth for retirement', () => {
    const { plan } = createDemoSnapshot();
    const fire = estimateFireTarget(plan);
    const answer = answerPlan(plan, 'fire');
    if (fire.status !== 'estimated') throw new Error('Fictional example should produce an estimate.');
    expect(answer.summary).toContain(String(fire.year));
    expect(values(answer)).toEqual([String(fire.age), formatCadInput(fire.realOpeningModeledWithdrawableAssets)]);
    const baseline = projectFinances(plan);
    expect(values(answerPlan(plan, 'retirement'))).toEqual([
      formatCadInput(baseline.find(row => row.retired)!.realNetWorth), formatCadInput(baseline.at(-1)!.realNetWorth),
    ]);
  });

  it('distinguishes missing information, unfunded retirement and invalid plans without inventing values', () => {
    const plan = createBlankPlan({ firstName: 'Fictional' });
    plan.baseYear = 2026;
    for (const tool of tools) expect(answerPlan(plan, tool).metrics).toBeUndefined();
    expect(compareSpending(plan, 50).metrics).toBeUndefined();
    expect(compareRetirement(plan, 50).metrics).toBeUndefined();
    expect(answerPlan(plan, 'fire').title).toMatch(/spending/);
    plan.retirement.estimatedAnnualSpending = 25_000;
    expect(answerPlan(plan, 'fire').summary).toContain('None of the retirement ages');
    expect(answerPlan(plan, 'fire').metrics).toBeUndefined();
    plan.assumptions.effectiveTaxPercent = Number.NaN;
    for (const tool of tools) expect(answerPlan(plan, tool).metrics).toBeUndefined();
    expect(compareSpending(plan, -50).metrics).toBeUndefined();
    expect(compareRetirement(plan, 50).metrics).toBeUndefined();
  });

  it('compares the same horizon for both retirement ages and rejects invalid dates', () => {
    const { plan } = createDemoSnapshot();
    const base = projectFinances(plan).at(-1)!;
    const later = projectFinances(plan, { retirement: { targetRetirementAge: 67 } }).at(-1)!;
    const answer = compareRetirement(plan, 67);
    expect(answer.title).toContain('2061');
    expect(answer.detail).toContain(String(base.year));
    expect(values(answer)).toEqual([
      formatCadInput(base.realNetWorth), formatCadInput(later.realNetWorth), formatCadInput(later.realNetWorth - base.realNetWorth),
    ]);
    for (const age of [31, 95, 120, 61.5, Number.NaN, Infinity]) expect(compareRetirement(plan, age).metrics).toBeUndefined();
  });

  it('applies monthly spending changes for the first year alone, preserving cents and sign', () => {
    const { plan } = createDemoSnapshot();
    const lower = compareSpending(plan, -100.01);
    expect(lower.summary).toContain('2026');
    expect(lower.summary).toContain('rise by $1,200.12');
    expect(values(lower)).toEqual(['$27,900', '$29,100.12', '$34,799.88']);
    expect(values(compareSpending(plan, 2_500))).toEqual(['$27,900', '-$2,100', '$66,000']);
    expect(values(compareSpending(plan, -3_000))).toEqual(['$27,900', '$63,900', '$0']);
    for (const change of [0, 0.001, NaN, Infinity, -3_000.01, Number.MAX_VALUE]) {
      expect(compareSpending(plan, change).metrics).toBeUndefined();
    }
  });
});
