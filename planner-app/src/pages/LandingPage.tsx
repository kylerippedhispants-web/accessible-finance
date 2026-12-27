import { useMemo, useState } from 'react';
import { AuthPanel } from '../auth/AuthPanel';
import { useAuth } from '../auth/AuthContext';
import { Brand } from '../components/Brand';
import { createDemoSnapshot, DEMO_PRESETS, type DemoPresetId } from '../data/demoPlan';
import { SelectField } from '../components/FormFields';
import { estimateFireTarget } from '../finance-engine';
import { formatCadMetric } from '../lib/formatters';

interface LandingPageProps {
  onTryDemo: (preset?: DemoPresetId) => void;
  onTryAI: (preset: DemoPresetId) => void;
  hasSuspendedCloudDraft?: boolean;
  onExportSuspendedCloudDraft?: () => boolean;
}

export function LandingPage({ onTryDemo, onTryAI, hasSuspendedCloudDraft = false, onExportSuspendedCloudDraft }: LandingPageProps) {
  const { configured } = useAuth();
  const [preset, setPreset] = useState<DemoPresetId>('alex');
  const openDemo = () => onTryDemo(preset);
  const selectedExample = DEMO_PRESETS.find((item) => item.id === preset)!;
  const examplePlan = useMemo(() => createDemoSnapshot(preset).plan, [preset]);
  const exampleEstimate = useMemo(() => estimateFireTarget(examplePlan), [examplePlan]);
  const modeledYears = exampleEstimate.horizonYear - examplePlan.baseYear;
  const exampleAmount = exampleEstimate.status === 'estimated'
    ? formatCadMetric(exampleEstimate.realOpeningModeledWithdrawableAssets)
    : undefined;

  return (
    <div className="landing-page">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="landing-nav">
        <Brand />
        <nav className="landing-site-links" aria-label="Primary navigation">
          <a href="/">Home</a>
          <a href="/articles.html">Guides</a>
          <a href="/planner/" aria-current="page">Planner</a>
        </nav>
      </header>
      <main id="main-content" tabIndex={-1}>
        <section className="landing-hero">
          <div className="landing-copy">
            <span className="eyebrow">Free Canadian financial planner</span>
            <h1>Your <em>financial independence path.</em></h1>
            <p className="landing-lead">
              When could your savings support life after work? Start with a fictional Canadian household and see how the answer changes with its spending, assets, and retirement assumptions.
            </p>
            <div className="demo-preset-picker">
              <SelectField label="Choose a fictional example" value={preset}
                options={DEMO_PRESETS.map((item) => ({ value: item.id, label: item.name }))}
                onChange={(value) => setPreset(value as DemoPresetId)}
                hint={selectedExample.description} />
            </div>
            <div className="landing-actions">
              <button className="button button-primary" type="button" onClick={openDemo}>Try the fictional demo</button>
              <button className="button button-secondary" type="button" onClick={() => onTryAI(preset)}>
                <span aria-hidden="true">✦</span> Try Money AI
              </button>
              {configured
                ? <a className="button button-secondary" href="#account-access">Save across devices</a>
                : <a className="button button-secondary" href="/articles.html">Explore the guides</a>}
            </div>
            <p className="demo-preset-note">All amounts, people, taxes, and future benefits are invented for learning. These are examples, not recommended budgets.</p>
            <ul className="trust-list" aria-label="Planner highlights">
              <li><span aria-hidden="true">✓</span> Calculations run in your browser</li>
              <li><span aria-hidden="true">✓</span> Your demo plan stays in this tab</li>
              <li><span aria-hidden="true">✓</span> No account needed for Demo Mode or Money AI</li>
            </ul>
          </div>
          <div className="projection-preview" aria-label={`${selectedExample.name}: modeled FIRE estimate`} aria-live="polite">
            <div className="preview-topline">
              <span>Selected example’s FIRE estimate</span>
              <span className="mode-pill">Today’s dollars</span>
            </div>
            <strong>{exampleAmount
              ? <><span aria-hidden="true">{exampleAmount.display}</span><span className="sr-only">{exampleAmount.precise}</span></>
              : exampleEstimate.status === 'needs_inputs' ? 'Needs inputs' : 'Not reached'}</strong>
            <span className="preview-caption">{selectedExample.name}. {exampleEstimate.status === 'estimated'
              ? `Modeled FIRE year ${exampleEstimate.year} · age ${exampleEstimate.age}`
              : `No funded retirement year found through age ${exampleEstimate.horizonAge}. Open the example to inspect its assumptions.`}</span>
            <figure className="preview-timeline">
              <figcaption>Modeled retirement timeline</figcaption>
              <div className="preview-time-track" aria-hidden="true">
                {exampleEstimate.status === 'estimated' && modeledYears > 0 && (
                  <span style={{ width: `${100 * exampleEstimate.yearsFromBase / modeledYears}%` }} />
                )}
              </div>
              <dl className="preview-time-key">
                <div><dt>Plan begins</dt><dd>{examplePlan.baseYear}</dd></div>
                <div><dt>Estimated FIRE</dt><dd>{exampleEstimate.year ?? '—'}</dd></div>
                <div><dt>Plan ends</dt><dd>{exampleEstimate.horizonYear}</dd></div>
              </dl>
            </figure>
            <p>The estimate tests which retirement year this household can fund through age {exampleEstimate.horizonAge}. Property is excluded from the opening FIRE amount.</p>
          </div>
        </section>

        <section className="landing-principles" aria-labelledby="principles-title">
          <div>
            <span className="eyebrow">Learn, then explore</span>
            <h2 id="principles-title">Bring the ideas from the guides into a plan.</h2>
          </div>
          <div className="principle-grid">
            <article><h3>Understand the basics</h3><p>Read plain-language guides on cash flow, investing, and financial independence before exploring the numbers.</p><a className="text-button" href="/articles.html">Browse the guide library</a></article>
            <article><h3>Explore a fictional plan</h3><p>See how income, spending, savings, and debts fit together. Adjust the sample plan to learn how the projection responds.</p><button className="text-button" type="button" onClick={openDemo}>Open a sample plan</button></article>
            <article><h3>Compare possible paths</h3><p>Change assumptions and compare scenarios. Inspect a modeled FIRE year and amount alongside the limits of the estimate.</p><a className="text-button" href="/fire.html">Read FIRE basics</a></article>
          </div>
          <p className="landing-learning-note">Starting with spending? <a href="/guides/budgeting-without-rigidity.html">Read the budgeting guide</a>, or try the <a href="/cash-flow.html?edition=ca">cash-flow map</a>. The tools use separate inputs.</p>
        </section>

        <section className="account-section" id="account-access" aria-label="Account access">
          <div className="account-copy">
            <span className="eyebrow">Choose how to begin</span>
            <h2>{configured ? 'Explore a sample, or save a plan across devices.' : 'Start exploring with the fictional demo.'}</h2>
            <p>
              {configured
                ? 'Demo Mode uses fictional information for this browser session. An account lets you explicitly save your inputs and scenarios across devices.'
                : 'No sign-up is needed to try the planner. Demo Mode uses fictional information for this browser session. Account sign-in and cloud saving are not enabled in this preview.'}
            </p>
            <button className="button button-secondary" type="button" onClick={openDemo}>Open Demo Mode</button>
          </div>
          <AuthPanel hasSuspendedCloudDraft={hasSuspendedCloudDraft} onExportSuspendedCloudDraft={onExportSuspendedCloudDraft} />
        </section>

        <section className="planner-disclaimer" aria-label="Important disclaimer">
          <strong>Educational projections, not advice.</strong>
          <p>
            Accessible Finance Planner provides financial projections for informational and educational purposes only.
            It does not constitute financial, investment, tax, accounting, or legal advice.
          </p>
        </section>
      </main>
      <footer className="landing-footer">
        <Brand />
        <div><a href="/articles.html">Guides</a><a href="/privacy.html">Privacy</a><a href="/disclaimer.html">Disclaimer</a><span>© 2026 Accessible Finance</span></div>
      </footer>
    </div>
  );
}
