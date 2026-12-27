import { useMemo, useState } from 'react';
import { AuthPanel } from '../auth/AuthPanel';
import { useAuth } from '../auth/AuthContext';
import { MobileCompanion } from '../components/MobileCompanion';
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
          {configured && <a className="planner-sign-in" href="#account-access">Sign in</a>}
        </nav>
      </header>
      <main id="main-content" tabIndex={-1}>
        <section className="landing-hero" aria-labelledby="planner-intro">
          <div className="landing-copy">
            <span className="eyebrow">Free Canadian financial planner</span>
            <h1 id="planner-intro">Your financial <em>independence path.</em></h1>
            <p className="landing-lead">When could you afford to stop working? Try a different retirement age, adjust your spending and see what changes.</p>
            <div className="landing-actions">
              <button className="button button-primary" type="button" onClick={openDemo}>Try the fictional demo <span aria-hidden="true">→</span></button>
              <button className="button button-secondary" type="button" onClick={() => onTryAI(preset)}>
                <span aria-hidden="true">✦</span> Try Money AI
              </button>
            </div>
            <p className="demo-preset-note">No account needed. <a href="#account-access">{configured ? 'Save across devices' : 'Explore Accessible Money'}</a></p>
          </div>
          <img className="summit" src="/assets/cover-summit-1344.webp"
            srcSet="/assets/cover-summit-924.webp 924w, /assets/cover-summit-1344.webp 1344w, /assets/cover-summit-1816.webp 1816w"
            sizes="(max-width: 760px) 135vw, 100vw" alt="" fetchPriority="high" />
        </section>

        <section className="preview-strip" aria-label="Explore a fictional household">
          <div className="demo-preset-picker">
            <SelectField label="Choose a fictional example" value={preset}
              options={DEMO_PRESETS.map((item) => ({ value: item.id, label: item.name }))}
              onChange={(value) => setPreset(value as DemoPresetId)}
              hint={selectedExample.description} />
          </div>
          <div className="projection-preview" aria-label={`${selectedExample.name}: modeled FIRE estimate`} aria-live="polite">
            <div className="preview-result">
              <span>FIRE estimate · Today’s dollars</span>
              <strong key={preset}>{exampleAmount
                ? <><span aria-hidden="true">{exampleAmount.display}</span><span className="sr-only">{exampleAmount.precise}</span></>
                : exampleEstimate.status === 'needs_inputs' ? 'Needs inputs' : 'Not reached'}</strong>
              <span className="preview-caption"><span className="sr-only">{selectedExample.name}. </span>{exampleEstimate.status === 'estimated'
                ? `Modeled FIRE year ${exampleEstimate.year} · age ${exampleEstimate.age}`
                : `No funded year through age ${exampleEstimate.horizonAge}.`}</span>
            </div>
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
          </div>
        </section>
        <section className="account-section" id="account-access" aria-label="Account access" tabIndex={-1}>
          <div className="account-copy">
            <span className="eyebrow">Accessible Money for Android</span>
            <h2>One plan, <em>two screens.</em></h2>
            <MobileCompanion />
          </div>
          <AuthPanel hasSuspendedCloudDraft={hasSuspendedCloudDraft} onExportSuspendedCloudDraft={onExportSuspendedCloudDraft} />
        </section>

        <section className="landing-principles" aria-labelledby="principles-title">
          <div>
            <span className="eyebrow">Learn, then explore</span>
            <h2 id="principles-title">Build a plan you understand.</h2>
          </div>
          <div className="principle-grid">
            <article><h3>Understand the basics</h3><p>Read plain-language guides on cash flow, investing, and financial independence before exploring the numbers.</p><a className="text-button" href="/articles.html">Browse the guide library</a></article>
            <article><h3>Explore a fictional plan</h3><p>See how income, spending, savings, and debts fit together. Adjust the sample plan to learn how the projection responds.</p><button className="text-button" type="button" onClick={openDemo}>Open a sample plan</button></article>
            <article><h3>Compare possible paths</h3><p>Change assumptions and compare scenarios. Inspect a modeled FIRE year and amount alongside the limits of the estimate.</p><a className="text-button" href="/fire.html">Read FIRE basics</a></article>
          </div>
          <p className="landing-learning-note">Starting with spending? <a href="/guides/budgeting-without-rigidity.html">Read the budgeting guide</a>, or try the <a href="/cash-flow.html?edition=ca">cash-flow map</a>. The tools use separate inputs.</p>
        </section>

        <section className="planner-disclaimer" aria-label="Important disclaimer">
          <strong>About these estimates</strong>
          <p>FIRE means financial independence, retire early. We estimate the first year your plan can cover modeled spending.
            Property is excluded from the opening amount. All examples are fictional and estimates are for education only.
            The Planner does not provide financial, investment, tax, accounting or legal advice.</p>
        </section>
      </main>
      <footer className="landing-footer">
        <Brand />
        <div><a href="/articles.html">Guides</a><a href="/privacy.html">Privacy</a><a href="/disclaimer.html">Disclaimer</a><span>© 2026 Accessible Finance</span></div>
      </footer>
    </div>
  );
}
