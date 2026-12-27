import { describe, expect, it } from 'vitest';
import { explainScenario } from '../planner-app/src/assistant/explainScenario';
import { createBlankPlan, createDemoSnapshot } from '../planner-app/src/data/demoPlan';
import { projectFinances } from '../planner-app/src/finance-engine';
import { formatCad } from '../planner-app/src/lib/formatters';

function retirementExample() {
  const plan = createBlankPlan({ firstName: 'Private name', dateOfBirth: '1961-04-02' });
  plan.name = 'Private plan';
  plan.baseYear = 2026;
  plan.retirement.planningEndAge = 67;
  plan.retirement.estimatedAnnualSpending = 10_404;
  plan.retirement.spendingInflationPercent = 0;
  plan.assets = [{ id: 'cash', type: 'cash', name: 'Private account', currentValue: 62_424 }];
  return plan;
}

describe('scenario explanations', () => {
  it('compares live changes and a saved scenario in base-year dollars without exposing or editing records', () => {
    const plan = retirementExample();
    const overrides = { retirement: { estimatedAnnualSpending: 5_202 } };
    const scenario = { id: 'private-id', name: 'Private scenario', planId: plan.id, overrides };
    const original = structuredClone({ plan, scenario });
    const answer = explainScenario(plan, scenario);
    expect(answer).toEqual(explainScenario(plan, overrides));
    expect({ plan, scenario }).toEqual(original);
    expect(JSON.stringify(answer)).not.toMatch(/private|1961-04-02/i);
    expect(answer.link).toBeUndefined();
    expect(answer.title).toContain('2028');
    // Three annual withdrawals, discounted by two years of 2% inflation.
    expect(answer.summary).toContain('$15,000 more');
    expect(answer.summary).toContain('2026 dollars');
    expect(answer.metrics).toEqual([
      { label: 'Baseline', value: '$30,000' },
      { label: 'Comparison', value: '$45,000' },
    ]);
    expect(answer.detail).toContain('each projection covers retirement spending');
  });

  it('switches the difference and both balances to nominal dollars without changing the funding result', () => {
    const plan = retirementExample();
    const overrides = { retirement: { estimatedAnnualSpending: 5_202 } };
    const real = explainScenario(plan, overrides, 'real');
    const nominal = explainScenario(plan, overrides, 'nominal');
    expect(real).toEqual(explainScenario(plan, overrides));
    expect(nominal.summary).toContain('$15,606 more');
    expect(nominal.summary).toContain('nominal dollars');
    expect(nominal.metrics?.map(metric => metric.value)).toEqual(['$31,212', '$46,818']);
    expect(nominal.detail).toEqual(real.detail);
    expect(explainScenario(plan, {}, 'nominal').summary).toContain('same net worth in nominal dollars');
  });

  it('accepts the Alex dashboard retirement slider with other overrides undefined', () => {
    const { plan } = createDemoSnapshot('alex');
    const overrides = { assumptions: undefined, retirement: { targetRetirementAge: 58 }, expenses: undefined };
    const answer = explainScenario(plan, overrides);
    expect(answer.summary).toContain('60 to 58');
    expect(answer.metrics?.map(metric => metric.value)).toEqual([
      formatCad(projectFinances(plan).at(-1)!.realNetWorth),
      formatCad(projectFinances(plan, overrides).at(-1)!.realNetWorth),
    ]);
  });

  it('identifies the first cash shortfall even if property keeps net worth positive', () => {
    const plan = retirementExample();
    plan.assets.push({ id: 'home', name: 'Home', type: 'primary_residence', currentValue: 150_000 });
    const answer = explainScenario(plan, { retirement: { estimatedAnnualSpending: 31_212 } });
    expect(answer.summary).toContain('$60,000 less');
    expect(answer.detail).toContain('baseline covers retirement spending');
    expect(answer.detail).toContain('comparison has its first cash shortfall in 2028');
  });

  it('can report a shortfall resolved by the comparison and an unchanged result', () => {
    const plan = retirementExample();
    plan.retirement.estimatedAnnualSpending = 31_212;
    const changed = explainScenario(plan, { retirement: { estimatedAnnualSpending: 10_404 } });
    expect(changed.detail).toContain('baseline has its first cash shortfall in 2028');
    expect(changed.detail).toContain('comparison covers retirement spending');
    const same = explainScenario(plan, {});
    expect(same.summary).toContain('same net worth');
    expect(same.detail).toContain('each projection has its first cash shortfall in 2028');
  });

  it('does not compare different end years or treat missing spending as funded', () => {
    const plan = retirementExample();
    const longer = explainScenario(plan, { retirement: { planningEndAge: 70 } });
    expect(longer.metrics).toBeUndefined();
    expect(longer.summary).toMatch(/2028.*2031/);
    const missing = explainScenario(plan, { retirement: { estimatedAnnualSpending: 0 } });
    expect(missing.metrics).toBeUndefined();
    expect(missing.title).toMatch(/spending/i);
  });

  it('withholds invalid results without exposing private error text', () => {
    const plan = retirementExample();
    const invalid = [
      explainScenario(plan, { assets: { update: [{ entityId: 'private-id', changes: { currentValue: 1 } }] } }),
      explainScenario(plan, { retirement: { estimatedAnnualSpending: Infinity } }),
      explainScenario(plan, { id: 'private-id', name: 'Private scenario', planId: 'other', overrides: {} }),
    ];
    for (const answer of invalid) {
      expect(answer.title).toContain('Check the comparison');
      expect(answer.metrics).toBeUndefined();
      expect(JSON.stringify(answer)).not.toMatch(/private|Infinity|NaN/i);
    }
  });
});
