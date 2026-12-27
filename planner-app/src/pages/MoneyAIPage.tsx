import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { usePlanner } from '../state/PlannerContext';
import type { FinancialPlan } from '../domain';
import { applyScenarioOverrides } from '../finance-engine';
import type { Insight } from '../components/MoneyInsight';
import { localReply, type Reply } from '../assistant/agent';
import { answerPlan } from '../assistant/planTools';
import { explainScenario } from '../assistant/explainScenario';
import { askOnline, maxQuestionLength, MoneyAIError, privateQuestion } from '../assistant/askOnline';
import './money-ai.css';

type Turn = Reply & { question: string; online: boolean };
const planStarters = [
  ['Retirement', 'When could I retire?'],
  ['Cash flow', 'How much can I save each month?'],
  ['Net worth', 'What’s my net worth?'],
  ['What if', 'What if I spent $200 less a month?'],
];
const aiStarters = [
  ['Retirement', 'How do inflation and investment returns affect a FIRE estimate?'],
  ['Saving', 'Explain compound growth with a simple example.'],
  ['Planning', 'What is the difference between cash flow and net worth?'],
  ['Debt', 'How do principal and interest affect a loan balance?'],
];

const cashFlow = 'How much can I save each month?';
const testAge = 'What if I retire two years earlier?';
const testSpending = 'What if I spent $200 less a month?';
const retirement = 'How does my retirement look?';
const fire = 'When could I retire?';
const topics = {
  Income: { tool: 'income', next: [cashFlow, 'What’s my savings rate?'], explain: 'How does an effective tax rate differ from a marginal rate?' },
  Expenses: { tool: 'spending', next: [testSpending, cashFlow], explain: 'How can I budget for irregular expenses?' },
  Assets: { tool: 'netWorth', next: ['How much debt do I have?', fire], explain: 'How do liquid assets differ from net worth?' },
  Debts: { tool: 'debts', next: [cashFlow, 'What’s my net worth?'], explain: 'How do principal and interest affect a loan balance?' },
  FIRE: { tool: 'fire', next: [retirement, testAge], explain: 'How do inflation and investment returns affect a FIRE estimate?' },
  Retirement: { tool: 'retirement', next: [fire, testAge], explain: 'How does the length of retirement affect projected savings?' },
  Baseline: { tool: 'retirement', next: [testAge, testSpending], explain: 'How do I compare two retirement scenarios?' },
  Scenario: { next: [retirement, fire], explain: 'How do I interpret net worth in today’s dollars versus nominal dollars?' },
  'What if': { next: [testAge, retirement], explain: 'How do inflation and returns affect a retirement projection?' },
} as const;

type PanelProps = { panel?: Insight; close?: () => void };

function overview(plan: FinancialPlan, panel: Insight): Turn {
  const answer = 'scenario' in panel
    ? explainScenario(plan, panel.scenario, panel.dollarView)
    : answerPlan(plan, topics[panel.topic].tool);
  return { question: '', source: 'plan', answer, online: false };
}

function Answer({ turn, panel }: { turn: Turn; panel?: Insight }) {
  const { answer, source, online } = turn;
  const from = panel && 'scenario' in panel
    ? turn.question ? 'Using the preview' : 'Baseline vs preview'
    : 'Calculated from your plan';
  return (
    <article className="money-turn">
      {turn.question && <p className="money-question">{turn.question}</p>}
      <div className="money-answer">
        <p className="money-source">
          <span aria-hidden="true">✦</span>
          {source === 'ai' ? 'OpenAI · Check important details' : source === 'help' ? 'Money AI' :
            (online ? 'AI interpreted · ' : '') + (source === 'plan' ? from : 'Separate illustration') + ' · CAD'}
        </p>
        <h2>{answer.title}</h2>
        <p>{answer.summary}</p>
        {answer.metrics && (
          <dl className="money-metrics">
            {answer.metrics.map(metric => <div key={metric.label}><dt>{metric.label}</dt><dd>{metric.value}</dd></div>)}
          </dl>
        )}
        {answer.detail && <p className="money-detail">{answer.detail}</p>}
        {!panel && answer.link && <Link className="text-button" to={answer.link.to}>{answer.link.label} <span aria-hidden="true">→</span></Link>}
      </div>
    </article>
  );
}

export function MoneyAIPage({ panel, close }: PanelProps) {
  const { user, session } = useAuth();
  const { snapshot, mode, offline } = usePlanner();
  const plan = snapshot!.plan;
  return (
    <Conversation key={[mode, user?.id, plan.id].join(':')} baseline={plan} panel={panel} close={close}
      token={mode === 'demo' ? null : session?.access_token} offline={offline} />
  );
}

function Conversation({ baseline, token, offline, panel, close }: PanelProps & {
  baseline: FinancialPlan; token: string | null | undefined; offline: boolean;
}) {
  const location = useLocation();
  const preview = panel && 'scenario' in panel ? panel.scenario : undefined;
  const plan = preview ? applyScenarioOverrides(baseline, preview) : baseline;
  const [turns, setTurns] = useState<Turn[]>(() => panel ? [overview(baseline, panel)] : []);
  const [question, setQuestion] = useState('');
  const [sendOnline, setOnline] = useState(() => !panel && location.state?.online === true && token === null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const output = useRef<HTMLDivElement>(null);
  const running = useRef<AbortController | null>(null);
  const last = turns.at(-1);

  useEffect(() => {
    // Page visibility changes should not leave a private conversation open.
    const reset = () => {
      running.current?.abort();
      running.current = null;
      setTurns([]);
      setQuestion('');
      setError('');
      setOnline(false);
      setPending(false);
    };
    const visibility = () => { if (document.hidden) reset(); };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', reset);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', reset);
      running.current?.abort();
      running.current = null;
    };
  }, []);

  function focusInput() {
    input.current?.focus();
  }

  function reviewOnline(text: string) {
    setQuestion(text);
    setError('');
    setOnline(true);
    requestAnimationFrame(focusInput);
  }

  function stop() {
    running.current?.abort();
    running.current = null;
    setPending(false);
  }

  function clear() {
    stop();
    setTurns([]);
    setQuestion('');
    setError('');
    setOnline(false);
    requestAnimationFrame(focusInput);
  }

  function append(turn: Turn) {
    setTurns(current => [...current.slice(-7), turn]);
    setQuestion('');
    setError('');
    requestAnimationFrame(() => {
      output.current?.focus({ preventScroll: true });
      output.current?.scrollIntoView({ block: 'nearest' });
    });
  }

  function calculate(text: string) {
    if (running.current) return;
    const ageContext = panel && last?.question === '' &&
      ['What if', 'Scenario', 'Baseline', 'FIRE', 'Retirement'].includes(panel.topic);
    const reply = localReply(plan, text, ageContext
      ? { kind: 'age', age: plan.retirement.targetRetirementAge }
      : last?.comparison);
    append({ ...reply, question: text, online: false });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = question.trim();
    if (!text || running.current) return;
    if (privateQuestion(text)) {
      setError('Remove email addresses, account numbers, PINs and other identifying details.');
      focusInput();
      return;
    }
    if (!sendOnline) {
      calculate(text);
      return;
    }
    if (offline) return;
    const controller = new AbortController();
    running.current = controller;
    setPending(true);
    setError('');
    try {
      const reply = await askOnline(plan, text, token, controller.signal);
      if (running.current === controller) append({ ...reply, question: text, online: true });
    } catch (reason) {
      if (running.current === controller) {
        setError(reason instanceof MoneyAIError ? reason.message : 'Unable to answer right now. Try a local question.');
      }
    } finally {
      if (running.current === controller) {
        running.current = null;
        setPending(false);
      }
    }
  }

  const followUp = last?.comparison?.kind === 'age'
    ? 'What about ' + (last.comparison.age === 62 ? 65 : 62) + '?'
    : last?.comparison?.kind === 'spend' ? (Math.abs(last.comparison.change) === 100 ? 'What about $200?' : 'What about $100?') : '';
  const proposedAge = last?.comparison?.kind === 'age' && last.answer.metrics &&
    last.comparison.age !== plan.retirement.targetRetirementAge ? last.comparison.age : undefined;
  const next = panel ? topics[panel.topic] : undefined;
  const suggestions = next && (sendOnline
    ? [next.explain]
    : [...new Set([followUp, ...next.next, cashFlow, fire])].filter(q => q && q !== last?.question).slice(0, 2));
  const newChat = (last?.question || pending || question || error) &&
    <button type="button" className="text-button" onClick={clear}>New chat</button>;
  return (
    <div className="page money-page">
      {!panel && <header className="money-header">
        <h1><span className="money-symbol" aria-hidden="true">✦</span> Money AI</h1>
        {newChat}
      </header>}

      {turns.length > 1 && <details className="money-earlier">
        <summary>{panel ? 'Earlier answers' : 'Earlier questions'} ({turns.length - 1})</summary>
        {turns.slice(0, -1).map((turn, i) => <Answer key={i} turn={turn} panel={panel} />)}
      </details>}
      {last ? <div className="money-latest" tabIndex={-1} ref={output} aria-label="Latest answer" role="region">
        <Answer turn={last} panel={panel} />
        {panel?.topic === 'What if' && proposedAge !== undefined &&
          <button type="button" className="button button-secondary money-preview" disabled={pending} onClick={() => {
            close?.();
            panel.previewAge(proposedAge);
          }}>Preview age {proposedAge} on the slider <span aria-hidden="true">→</span></button>}
        {last.source === 'help' && !last.online && !sendOnline && !question && !offline &&
          <button type="button" className="text-button" onClick={() => reviewOnline(last.question)}>Edit for Online AI <span aria-hidden="true">→</span></button>}
      </div> : <div className="money-intro">
        <h2>What would you like <span>to know?</span></h2>
        <p>{sendOnline ? 'Ask a finance question in your own words. No account needed.' : 'Explore your numbers or try a change. Your saved plan stays the same.'}</p>
      </div>}

      {suggestions && <div className="money-followups" role="group" aria-label={sendOnline ? 'Choose a question to edit' : 'Explore your numbers'}>
        {suggestions.map(text => <button key={text} type="button" disabled={pending}
          onClick={() => sendOnline ? reviewOnline(text) : calculate(text)}>
          {sendOnline && <span className="sr-only">Edit question </span>}{text}<span aria-hidden="true">↗</span>
        </button>)}
      </div>}

      <form className="money-composer" onSubmit={submit}>
        <div className="money-modes" role="group" aria-label="Where to answer">
          <button type="button" disabled={pending} onClick={() => { setOnline(false); setError(''); }} aria-pressed={!sendOnline}>On this device</button>
          <button type="button" disabled={pending} onClick={() => { setOnline(true); setError(''); }} aria-pressed={sendOnline}>Online AI</button>
        </div>
        <label htmlFor="money-question" className="sr-only">Your question</label>
        <textarea id="money-question" ref={input} rows={2} autoComplete="off" spellCheck={false}
          maxLength={maxQuestionLength} value={question} readOnly={pending}
          aria-describedby="money-disclosure" aria-invalid={error && privateQuestion(question) ? true : undefined}
          placeholder={sendOnline ? 'Ask about a financial concept…' : followUp || (panel ? 'Ask a follow-up…' : testAge)}
          onChange={event => { setQuestion(event.target.value); setError(''); }}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }} />
        <div id="money-disclosure">
          {sendOnline
            ? 'Send to AI or Enter shares only this question with OpenAI. Leave out private details. Your plan and earlier messages stay here.'
            : preview ? 'Follow-ups use this preview as the baseline. Nothing is sent to AI.'
            : panel ? 'Uses your plan without unfinished edits. Nothing is sent to AI.'
            : 'Calculations use your current plan in this browser. Nothing is sent to AI.'}
          {sendOnline && token === null && ' A first-party cookie helps enforce guest limits until midnight UTC.'}
        </div>
        <div className="money-send">
          <span>{question.length} / {maxQuestionLength}</span>
          {/* A Cancel click must never activate a submit button reused in the same event. */}
          {pending ? <button key="cancel" type="button" className="button button-secondary" onClick={event => { event.preventDefault(); stop(); setError('Stopped waiting. A sent question cannot be recalled.'); focusInput(); }}>Cancel</button>
            : <button key="send" type="submit" className="button button-primary" disabled={!question.trim() || (sendOnline && offline)}>
              {sendOnline ? 'Send to AI' : preview ? 'Ask preview' : 'Ask my plan'} <span aria-hidden="true">↑</span>
            </button>}
        </div>
        <div role="status">{pending ? 'Waiting for Money AI…' : sendOnline && offline ? 'You’re offline. Switch to On this device to keep exploring.' : error}</div>
      </form>

      {panel ? newChat : <section aria-labelledby="starters-title" className="money-starters">
        <h2 id="starters-title">{sendOnline ? 'Choose a question to edit' : last ? 'Explore another question' : 'Try a plan question'}</h2>
        <div>
          {(sendOnline ? aiStarters : last ? [
            [followUp ? 'Compare' : 'What if', followUp || 'What if I retire two years earlier?'],
            ['Cash flow', 'What’s my savings rate?'],
            ['Borrowing', 'How much debt do I have?'],
            ['Illustration', 'Invest $200 monthly for 10 years at 5%'],
          ] : planStarters).map(([label, text]) => (
            <button type="button" disabled={pending} key={text} onClick={() => {
              if (sendOnline) reviewOnline(text);
              else calculate(text);
            }}>
              <span>{label}<span aria-hidden="true">↗</span></span>{text}
            </button>
          ))}
        </div>
      </section>}
      <p className="money-privacy">
        {token === null && 'Guest AI has a daily limit. On-device calculations remain available offline. '}
        The last eight exchanges stay in this view until you clear it, {panel ? 'close this panel' : 'leave Money AI'} or hide the tab.
        {' '}<a target="_blank" rel="noopener noreferrer" href="/privacy.html#money-ai">Money AI privacy</a>
      </p>
    </div>
  );
}
