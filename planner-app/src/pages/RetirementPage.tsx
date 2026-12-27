import { useDeferredValue, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MoneyInsight } from '../components/MoneyInsight';
import { FieldValidationScope, MoneyField, NumberField, PercentField, SelectField, ToggleField } from '../components/FormFields';
import type { FinancialPlan, ManualRetirementBenefit, RetirementSettings } from '../domain';
import { estimateFireTarget } from '../finance-engine';
import { formatCad, formatCadMetric } from '../lib/formatters';
import { usePlanner } from '../state/PlannerContext';

function bounded(value: number | undefined, fallback: number, minimum: number, maximum: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return value < minimum || value > maximum ? fallback : value;
}

export function RetirementPage() {
  const planner = usePlanner();
  const plan = planner.snapshot!.plan;
  const baseAge = plan.baseYear - Number(plan.profile.dateOfBirth.slice(0, 4));
  const minimumRetirementAge = Math.max(18, baseAge);
  const maximumRetirementAge = Math.min(100, plan.retirement.planningEndAge - 1);
  const [timelineError, setTimelineError] = useState<string>();
  const [inputsValid, setInputsValid] = useState(true);
  const deferredPlan = useDeferredValue(plan);
  const fireEstimate = useMemo(() => estimateFireTarget(deferredPlan), [deferredPlan]);
  const fireEstimatePending = deferredPlan !== plan;

  const patchPlan = (changes: Partial<FinancialPlan>) => {
    planner.updatePlan((current) => ({ ...current, ...changes }));
  };
  const patchRetirement = (changes: Partial<RetirementSettings>) => {
    planner.updatePlan((current) => ({
      ...current,
      retirement: { ...current.retirement, ...changes },
    }));
  };
  const patchBenefit = (key: 'cpp' | 'oas', changes: Partial<ManualRetirementBenefit>) => {
    planner.updatePlan((current) => ({
      ...current,
      retirement: {
        ...current.retirement,
        [key]: { ...current.retirement[key], ...changes },
      },
    }));
  };

  const updateRetirementAge = (value: number | undefined) => {
    if (value === undefined || !Number.isFinite(value)) return;
    const next = Math.round(value);
    if (next < minimumRetirementAge || next > maximumRetirementAge) {
      setTimelineError(`Planned retirement age must be from ${minimumRetirementAge} through ${maximumRetirementAge}. Use ${minimumRetirementAge} if already retired.`);
      return;
    }
    setTimelineError(undefined);
    patchRetirement({ targetRetirementAge: next });
  };

  const updatePlanningEndAge = (value: number | undefined) => {
    if (value === undefined || !Number.isFinite(value)) return;
    const minimum = Math.max(19, baseAge, plan.retirement.targetRetirementAge + 1);
    const next = Math.round(value);
    if (next < minimum || next > 120) {
      setTimelineError(`Plan-through age must be from ${minimum} through 120.`);
      return;
    }
    setTimelineError(undefined);
    patchRetirement({ planningEndAge: next });
  };

  return (
    <FieldValidationScope onValidityChange={setInputsValid}>
    <div className="page retirement-page">
      <header className="page-header">
        <div><span className="eyebrow">Goal &amp; assumptions</span><h1>Retirement</h1><p>These inputs drive your modeled FIRE amount and year. Changes update the estimate, but nothing here is a promise or entitlement calculation.</p></div>
        {inputsValid && <MoneyInsight topic="Retirement" />}
      </header>

      {!inputsValid && <p className="form-status error" role="alert">Correct the highlighted number to update the estimate. Your unfinished edit has not been applied or saved.</p>}
      {inputsValid && <section
        className="retirement-fire-preview"
        aria-labelledby="retirement-fire-title"
        aria-busy={fireEstimatePending ? true : undefined}
      >
        <div>
          <span className="eyebrow">Live baseline estimate</span>
          <h2 id="retirement-fire-title">{fireEstimatePending
            ? 'Updating your FIRE estimate…'
            : fireEstimate.status === 'estimated'
              ? `FIRE in ${fireEstimate.year}`
              : 'Your FIRE estimate needs attention'}</h2>
          <p>{fireEstimatePending
            ? 'Your latest input is applied. The annual funding screen is updating in the background.'
            : fireEstimate.status === 'estimated'
              ? `Age ${fireEstimate.age}, using the first annual retirement boundary that funds modeled cash flow through age ${fireEstimate.horizonAge}.`
              : fireEstimate.status === 'needs_inputs'
                ? 'Add annual spending after work income stops before the planner presents a FIRE amount.'
                : `No tested retirement year currently funds the full plan through age ${fireEstimate.horizonAge}.`}</p>
        </div>
        <div className="retirement-fire-result">
          <span>Modeled FIRE amount · today’s dollars</span>
          {!fireEstimatePending && fireEstimate.status === 'estimated' ? (() => {
            const amount = formatCadMetric(fireEstimate.realOpeningModeledWithdrawableAssets);
            return <><strong><span aria-hidden="true">{amount.display}</span><span className="sr-only">{amount.precise}</span></strong><small>{formatCad(fireEstimate.openingModeledWithdrawableAssets)} nominal at the opening of {fireEstimate.year}</small></>;
          })() : fireEstimatePending
            ? <><strong>Updating…</strong><small>Using your latest inputs.</small></>
            : <><strong>Not available</strong><small>Review the inputs below.</small></>}
        </div>
        <Link className="text-button" to="/dashboard">See the full FIRE outlook</Link>
      </section>}

      <section className="panel form-panel" aria-labelledby="timeline-title">
        <div className="panel-heading"><div><span className="step-number">01</span><h2 id="timeline-title">Timeline and spending</h2><p>The planned age tests when work income stops. It is separate from the earliest age the FIRE screen finds.</p></div></div>
        <div className="form-grid three">
          <NumberField label="Planned retirement age" required min={minimumRetirementAge} max={maximumRetirementAge} step={1} value={plan.retirement.targetRetirementAge} onChange={updateRetirementAge} error={timelineError?.startsWith('Planned retirement') ? timelineError : undefined} hint={`Your chosen baseline retirement age. You are age ${baseAge} in ${plan.baseYear}; the FIRE estimate may differ.`} />
          <NumberField label="Plan through age" required min={Math.max(19, baseAge, plan.retirement.targetRetirementAge + 1)} max={120} step={1} value={plan.retirement.planningEndAge} onChange={updatePlanningEndAge} error={timelineError?.startsWith('Plan-through') ? timelineError : undefined} hint="The end of the model, not a life-expectancy estimate." />
          <MoneyField label="Annual spending after work income stops" required min={0} max={1_000_000_000_000} step={1000} value={plan.retirement.estimatedAnnualSpending} onChange={(value) => patchRetirement({ estimatedAnnualSpending: bounded(value, plan.retirement.estimatedAnnualSpending, 0, 1_000_000_000_000) })} hint="Base-year dollars. Exclude payments modeled under Debts." />
          <PercentField label="Retirement spending inflation" required min={-10} max={20} step={0.1} value={plan.retirement.spendingInflationPercent} onChange={(value) => patchRetirement({ spendingInflationPercent: bounded(value, plan.retirement.spendingInflationPercent, -10, 20) })} />
          <SelectField
            label="Retirement expense treatment"
            value={plan.retirement.expenseMode}
            options={[
              { value: 'replace_recurring', label: 'Replace recurring expenses' },
              { value: 'add_to_recurring', label: 'Add to recurring expenses' },
            ]}
            onChange={(value) => patchRetirement({ expenseMode: value as RetirementSettings['expenseMode'] })}
            hint="One-time expenses remain in either mode."
          />
        </div>
      </section>

      <section className="panel form-panel" aria-labelledby="assumptions-title">
        <div className="panel-heading"><div><span className="step-number">02</span><h2 id="assumptions-title">Projection assumptions</h2><p>Rates are percentage points: enter 5 for 5%.</p></div></div>
        <div className="form-grid two">
          <PercentField label="Effective tax assumption" required min={0} max={100} step={0.1} value={plan.assumptions.effectiveTaxPercent} onChange={(value) => patchPlan({ assumptions: { ...plan.assumptions, effectiveTaxPercent: bounded(value, plan.assumptions.effectiveTaxPercent, 0, 100) } })} hint="Your flat estimate on taxable income. This is not a tax calculation." />
          <PercentField label="General inflation" required min={-10} max={20} step={0.1} value={plan.assumptions.generalInflationPercent} onChange={(value) => patchPlan({ assumptions: { ...plan.assumptions, generalInflationPercent: bounded(value, plan.assumptions.generalInflationPercent, -10, 20) } })} hint="Used to show values in today’s dollars." />
          <PercentField label="Investment return before retirement" required min={-100} max={100} step={0.1} value={plan.retirement.investmentReturnBeforeRetirementPercent} onChange={(value) => patchRetirement({ investmentReturnBeforeRetirementPercent: bounded(value, plan.retirement.investmentReturnBeforeRetirementPercent, -100, 100) })} hint="Annual nominal return, before inflation. Enter 5 for 5%; inflation is applied separately." />
          <PercentField label="Investment return after retirement" required min={-100} max={100} step={0.1} value={plan.retirement.investmentReturnAfterRetirementPercent} onChange={(value) => patchRetirement({ investmentReturnAfterRetirementPercent: bounded(value, plan.retirement.investmentReturnAfterRetirementPercent, -100, 100) })} hint="Annual nominal return, before inflation. A constant assumption cannot predict market changes." />
        </div>
        <aside className="notice notice-caution" aria-label="Tax calculation limitation">
          <strong>No Canadian tax tables are applied.</strong>
          <span>The engine uses only the effective-tax percentage you enter. Registered-account tax treatment and withdrawal taxation are not yet modeled.</span>
        </aside>
      </section>

      <section className="panel form-panel" aria-labelledby="benefits-title">
        <div className="panel-heading"><div><span className="step-number">03</span><h2 id="benefits-title">Manual CPP and OAS estimates</h2><p>Use estimates from your own official records. The planner does not calculate eligibility or entitlement.</p></div></div>
        <div className="benefit-grid">
          <BenefitEditor label="CPP" benefit={plan.retirement.cpp} onChange={(changes) => patchBenefit('cpp', changes)} />
          <BenefitEditor label="OAS" benefit={plan.retirement.oas} onChange={(changes) => patchBenefit('oas', changes)} />
        </div>
      </section>

      <div className="method-note">
        <strong>Important modeling boundary.</strong>
        <p>The planner does not currently model provincial/federal tax brackets, CPP contribution history, OAS recovery tax, pension splitting, RRIF minimums, TFSA/RRSP/FHSA limits, or GIS. Unsupported rules are intentionally left out rather than guessed.</p>
      </div>
    </div>
    </FieldValidationScope>
  );
}

function BenefitEditor({
  label,
  benefit,
  onChange,
}: {
  label: string;
  benefit: ManualRetirementBenefit;
  onChange: (changes: Partial<ManualRetirementBenefit>) => void;
}) {
  return (
    <fieldset className="benefit-card">
      <legend>{label}</legend>
      <ToggleField label={`Include manual ${label} estimate`} checked={benefit.enabled} onChange={(enabled) => onChange({ enabled })} />
      <div className="form-grid two" aria-disabled={!benefit.enabled}>
        <MoneyField label="Annual amount at start age" required={benefit.enabled} min={0} max={1_000_000_000_000} step={100} value={benefit.annualAmount} onChange={(value) => onChange({ annualAmount: bounded(value, benefit.annualAmount, 0, 1_000_000_000_000) })} disabled={!benefit.enabled} hint="Future dollars in the first payment year, not today’s dollars. Adjust an official estimate in today’s dollars before entering it." />
        <NumberField label="Start age" required={benefit.enabled} min={18} max={120} step={1} value={benefit.startAge} onChange={(value) => onChange({ startAge: Math.round(bounded(value, benefit.startAge, 18, 120)) })} disabled={!benefit.enabled} />
        <PercentField label="Annual indexation" required={benefit.enabled} min={-100} max={100} step={0.1} value={benefit.annualGrowthPercent} onChange={(value) => onChange({ annualGrowthPercent: bounded(value, benefit.annualGrowthPercent, -100, 100) })} disabled={!benefit.enabled} hint="Annual increase after payments begin. No growth is applied before the start age." />
        <ToggleField label="Treat as taxable" checked={benefit.taxable} disabled={!benefit.enabled} onChange={(taxable) => onChange({ taxable })} hint="Uses the plan’s flat effective-tax assumption." />
      </div>
    </fieldset>
  );
}
