import type { FinancialPlan } from '../domain';
import {
  annualizeAmount, estimateFireTarget, hasModeledRetirementOutflow,
  projectFinances, projectionPassesFireScreen, type ProjectionYear,
} from '../finance-engine';
import { assertFiniteNumber, roundMoney } from '../finance-engine/math';
import { formatCadInput, formatPercent } from '../lib/formatters';
import { financialPlanSchema } from '../validation/planSchemas';

export type PlanTool = 'netWorth' | 'fire' | 'cashFlow' | 'income' | 'spending' | 'savingsRate' | 'debts' | 'retirement';

export type PlanAnswer = {
  title: string;
  summary: string;
  metrics?: { label: string; value: string }[];
  detail?: string;
  link?: { to: string; label: string };
};

const retirement = { to: '/retirement', label: 'Review retirement settings' };
const expenses = { to: '/expenses', label: 'Review expenses' };
const income = { to: '/income', label: 'Review income' };
const dashboard = { to: '/dashboard', label: 'Open dashboard' };

// The formatting helpers otherwise substitute zero for non-finite values.
function money(label: string, amount: number) {
  assertFiniteNumber(amount, 'Amount');
  return { label, value: formatCadInput(amount) };
}

function reviewSpending(): PlanAnswer {
  return {
    title: 'Add retirement spending',
    summary: 'There are no expenses or debt payments in the modeled retirement years. Enter the costs you expect before testing when you could retire.',
    link: retirement,
  };
}

function withBaseline(plan: FinancialPlan, calculate: (rows: ProjectionYear[]) => PlanAnswer): PlanAnswer {
  try {
    const validated = financialPlanSchema.parse(plan);
    return calculate(projectFinances(validated));
  } catch {
    // A validation or model error could contain a private record name.
    return {
      title: 'Check the plan inputs',
      summary: 'I couldn’t calculate a reliable result. Check the amounts, dates and assumptions in your plan.',
      link: dashboard,
    };
  }
}

function fireAnswer(plan: FinancialPlan): PlanAnswer {
  const estimate = estimateFireTarget(plan);
  if (estimate.status === 'needs_inputs') return reviewSpending();
  if (estimate.status !== 'estimated') {
    return {
      title: 'Financial independence',
      summary: `None of the retirement ages tested could fund the plan through ${estimate.horizonYear} with these assumptions.`,
      detail: 'Review spending, savings and the length of the projection. A different set of assumptions can change this result.',
      link: retirement,
    };
  }
  return {
    title: 'Financial independence',
    summary: `${estimate.year} is the earliest retirement year the model could fund through ${estimate.horizonYear}.`,
    metrics: [
      { label: 'Age that year', value: String(estimate.age) },
      money(`Opening assets in ${plan.baseYear} dollars`, estimate.realOpeningModeledWithdrawableAssets),
    ],
    detail: 'This estimate excludes property from spendable assets. It assumes steady returns and does not account for withdrawal taxes or access restrictions.',
    link: retirement,
  };
}

export function answerPlan(plan: FinancialPlan, tool: PlanTool): PlanAnswer {
  return withBaseline(plan, rows => {
    const first = rows[0];
    const year = first.year;
    const atStart = (item: { enabled?: boolean; startYear?: number }) =>
      item.enabled !== false && (item.startYear ?? year) <= year;
    switch (tool) {
      case 'netWorth': {
        const assets = plan.assets.filter(atStart);
        const debts = plan.debts.filter(atStart);
        const link = { to: '/assets', label: 'Review assets' };
        if (!assets.length && !debts.length) {
          return { title: 'Opening net worth', summary: `No enabled asset or debt balances are included at the start of ${year}.`, link };
        }
        const own = assets.reduce((sum, asset) => sum + asset.currentValue, 0);
        const owe = debts.reduce((sum, debt) => sum + debt.balance, 0);
        return {
          title: 'Opening net worth',
          summary: `Your ${year} baseline starts with the assets you entered, including property, minus your debts.`,
          metrics: [money('Assets', own), money('Debts', owe), money('Net worth', own - owe)],
          detail: 'Disabled entries and future balances are excluded.',
          link,
        };
      }
      case 'income':
        if (!first.grossIncome) return { title: 'Income', summary: `No income is projected for ${year}. Check which sources and benefits are active.`, link: income };
        return {
          title: `Income in ${year}`,
          summary: `The baseline applies your ${formatPercent(plan.assumptions.effectiveTaxPercent, 2)} effective tax rate to taxable income.`,
          metrics: [money('Gross income', first.grossIncome), money('Estimated tax', first.taxes), money('After tax', first.netIncome)],
          detail: 'These are annual estimates using a single rate. Actual taxes can differ.',
          link: income,
        };
      case 'spending':
        if (!first.expenses) return { title: 'Spending', summary: `No expenses are projected for ${year}. Check the amounts and dates in your plan.`, link: expenses };
        return {
          title: `Spending in ${year}`,
          summary: 'The baseline includes one-time expenses in the year they occur. The monthly average spreads those costs across the year.',
          metrics: [money('Annual expenses', first.expenses), money('Monthly average', first.expenses / 12)],
          detail: 'Debt payments and investment contributions are separate.',
          link: expenses,
        };
      case 'debts': {
        const debts = plan.debts.filter(atStart);
        const link = { to: '/debts', label: 'Review debts' };
        if (!debts.length) return { title: 'Debt balances', summary: `No enabled debts are included at the start of ${year}.`, link };
        return {
          title: `Debts in ${year}`,
          summary: 'Interest is part of your payments. Only the principal portion reduces your balance.',
          metrics: [
            money('Opening debt', debts.reduce((sum, debt) => sum + debt.balance, 0)),
            money('Annual payments', first.debtPayments), money('Interest included', first.debtInterest),
          ],
          link,
        };
      }
      case 'cashFlow':
      case 'savingsRate': {
        if (tool === 'savingsRate' && first.grossIncome <= 0) {
          return { title: 'Savings rate unavailable', summary: `There is no projected income in ${year} to divide your savings by.`, link: income };
        }
        if (!first.grossIncome && !first.expenses && !first.debtPayments) {
          return { title: 'Cash flow', summary: `Enter income or spending for ${year} to see what remains after bills.`, link: income };
        }
        const rate = tool === 'savingsRate';
        const margin = first.availableSavings;
        assertFiniteNumber(first.savingsRatePercent, 'Savings rate');
        return {
          title: `${rate ? 'Savings rate' : 'Cash flow'} in ${year}`,
          summary: margin < 0
            ? 'Expenses and debt payments exceed after-tax income in this baseline year.'
            : 'This is what remains after estimated tax, expenses and debt payments, before investment contributions.',
          metrics: [
            money(rate ? 'Gross income' : 'After-tax income', rate ? first.grossIncome : first.netIncome),
            money('Annual cash flow', margin),
            rate ? { label: 'Savings rate', value: formatPercent(first.savingsRatePercent) } : money('Monthly average', margin / 12),
          ],
          detail: rate ? 'The planner divides annual cash flow by gross income.' : 'The monthly figure is an average. Actual payment dates can vary.',
          link: dashboard,
        };
      }
      case 'fire': return fireAnswer(plan);
      case 'retirement': {
        if (!hasModeledRetirementOutflow(rows)) return reviewSpending();
        const start = rows.find(row => row.retired)!;
        const end = rows.at(-1)!;
        return {
          title: `Retirement at age ${plan.retirement.targetRetirementAge}`,
          summary: projectionPassesFireScreen(rows)
            ? `The baseline covers modeled costs through ${end.year}, when you turn ${end.age}.`
            : `The baseline falls short of funding all modeled costs and ending ${end.year} with non-negative net worth.`,
          metrics: [money(`Net worth at the end of ${start.year}`, start.realNetWorth), money(`Net worth at the end of ${end.year}`, end.realNetWorth)],
          detail: `Estimates in ${year} dollars. Net worth includes property, which the model does not sell to cover spending.`,
          link: retirement,
        };
      }
    }
  });
}

function fundingStatus(rows: ProjectionYear[]) {
  return projectionPassesFireScreen(rows) ? 'funded' : 'underfunded';
}

export function compareRetirement(plan: FinancialPlan, age: number): PlanAnswer {
  return withBaseline(plan, baseline => {
    const minimum = baseline[0].age;
    const maximum = Math.min(100, plan.retirement.planningEndAge - 1);
    if (!Number.isInteger(age) || age < minimum || age > maximum) {
      return { title: 'Check the retirement age', summary: minimum > maximum
        ? 'The projection has no future retirement ages to compare. Review your planning end age.'
        : `Choose a whole age from ${minimum} to ${maximum} for this plan.`, link: retirement };
    }
    const alternative = projectFinances(plan, { retirement: { targetRetirementAge: age } });
    if (!hasModeledRetirementOutflow(baseline) || !hasModeledRetirementOutflow(alternative)) {
      return { title: 'Check retirement expenses', summary: 'Both projections need retirement expenses or debt payments to compare funding.', link: retirement };
    }
    const end = baseline.at(-1)!;
    const other = alternative.at(-1)!;
    return {
      title: `Retiring at age ${age} in ${alternative.find(row => row.retired)!.year}`,
      summary: age === plan.retirement.targetRetirementAge
        ? `That is already your planned retirement age. Try another age to see the difference through ${end.year}.`
        : fundingStatus(baseline) === fundingStatus(alternative)
          ? `The model shows both retirement dates as ${fundingStatus(baseline)} through ${end.year}.`
          : `Through ${end.year}, the baseline is ${fundingStatus(baseline)} and the comparison is ${fundingStatus(alternative)}.`,
      metrics: [
        money(`Baseline age ${plan.retirement.targetRetirementAge}`, end.realNetWorth),
        money(`Comparison age ${age}`, other.realNetWorth),
        money('Difference', other.realNetWorth - end.realNetWorth),
      ],
      detail: `These are end-of-${end.year} net worth estimates in ${plan.baseYear} dollars. Only the retirement age changes. Your plan stays unchanged.`,
      link: { to: '/scenarios', label: 'Explore scenarios' },
    };
  });
}

export function compareSpending(plan: FinancialPlan, changePerMonth: number): PlanAnswer {
  return withBaseline(plan, ([first]) => {
    if (!Number.isFinite(changePerMonth) || !changePerMonth || Math.abs(changePerMonth) > 1e12 || roundMoney(changePerMonth) !== changePerMonth) {
      return { title: 'Check the amount', summary: 'Enter a non-zero monthly change in Canadian dollars, with up to two decimal places.', link: expenses };
    }
    const change = roundMoney(annualizeAmount(changePerMonth, 'monthly'));
    if (!first.expenses) {
      return { title: 'Check your baseline', summary: `There are no expenses in ${first.year} to compare. Review spending for the first year.`, link: expenses };
    }
    if (first.expenses + change < 0) {
      return { title: 'Check the spending cut', summary: `That would cut more than the ${formatCadInput(first.expenses)} of expenses in the ${first.year} baseline.`, link: expenses };
    }
    return {
      title: `Spending ${formatCadInput(Math.abs(changePerMonth))} ${change < 0 ? 'less' : 'more'} per month`,
      summary: `For ${first.year} alone, annual cash flow would ${change < 0 ? 'rise' : 'fall'} by ${formatCadInput(Math.abs(change))}.`,
      metrics: [
        money('Baseline cash flow', first.availableSavings),
        money('New cash flow', first.availableSavings - change),
        money('New annual expenses', first.expenses + change),
      ],
      detail: 'Income, tax and debt payments stay fixed. This comparison does not change your plan or project investment growth.',
      link: expenses,
    };
  });
}
