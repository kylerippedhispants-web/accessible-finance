import type { FinancialPlan, PlanScenario, ScenarioOverrides } from '../domain';
import {
  hasModeledRetirementOutflow, projectFinances, projectionPassesFireScreen, type ProjectionYear,
} from '../finance-engine';
import { formatCad } from '../lib/formatters';
import { plannerSnapshotSchema } from '../validation/planSchemas';
import type { PlanAnswer } from './planTools';

function funding(rows: ProjectionYear[]): string {
  if (projectionPassesFireScreen(rows)) return 'covers retirement spending';
  const gap = rows.find(row => row.unfundedCashFlow > 0.01);
  return gap ? `has its first cash shortfall in ${gap.year}` : 'ends with more debt than assets';
}

export function explainScenario(
  plan: FinancialPlan,
  scenario: PlanScenario | ScenarioOverrides,
  dollarView: 'nominal' | 'real' = 'real',
): PlanAnswer {
  try {
    // Validate live slider changes against the same rules as saved scenarios.
    const selected = 'overrides' in scenario ? scenario : {
      id: 'preview', name: 'Preview', planId: plan.id, overrides: scenario,
    };
    const snapshot = plannerSnapshotSchema.parse({ plan, scenarios: [selected] });
    const baseline = projectFinances(snapshot.plan);
    const comparison = projectFinances(snapshot.plan, snapshot.scenarios[0]);
    const original = baseline.at(-1)!;
    const changed = comparison.at(-1)!;
    if (original.year !== changed.year) {
      return {
        title: 'Match the planning years',
        summary: `The baseline ends in ${original.year} and the comparison ends in ${changed.year}. Choose the same end age to compare net worth.`,
      };
    }
    if (!hasModeledRetirementOutflow(baseline) || !hasModeledRetirementOutflow(comparison)) {
      return {
        title: 'Check retirement spending',
        summary: 'For a useful comparison, include expected expenses or debt payments during retirement in both projections.',
      };
    }

    const field = dollarView === 'real' ? 'realNetWorth' : 'netWorth';
    const units = dollarView === 'real' ? `${plan.baseYear} dollars` : 'nominal dollars';
    const difference = changed[field] - original[field];
    const amount = formatCad(Math.abs(difference));
    const baselineAge = plan.retirement.targetRetirementAge;
    const previewAge = selected.overrides.retirement?.targetRetirementAge ?? baselineAge;
    const transition = baselineAge === previewAge ? '' : `The retirement age changes from ${baselineAge} to ${previewAge}. `;
    const baselineFunding = funding(baseline);
    const comparisonFunding = funding(comparison);
    return {
      title: `Projected net worth at the end of ${original.year}`,
      summary: transition + (difference === 0
        ? `Both projections show the same net worth in ${units}.`
        : Math.abs(difference) < 0.5
          ? `The projections differ by less than a dollar in ${units}.`
          : `The preview projects ${amount} ${difference > 0 ? 'more' : 'less'} than the baseline in ${units}.`),
      metrics: [
        { label: 'Baseline', value: formatCad(original[field]) },
        { label: 'Comparison', value: formatCad(changed[field]) },
      ],
      detail: baselineFunding === comparisonFunding
        ? `Under these assumptions, each projection ${baselineFunding}.`
        : `Under these assumptions, the baseline ${baselineFunding} and the comparison ${comparisonFunding}.`,
    };
  } catch {
    // Validation and projection errors can include private record names or IDs.
    return {
      title: 'Check the comparison',
      summary: 'Review the amounts, dates and records in the plan and scenario before comparing them.',
    };
  }
}
