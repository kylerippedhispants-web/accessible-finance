import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { usePlanner } from '../state/PlannerContext';
import type { FinancialPlan } from '../domain';
import { localReply, type Reply } from '../assistant/agent';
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

function Answer({ turn }: { turn: Turn }) {
  const { answer, source, online } = turn;
  return (
    <article className="money-turn">
      <p className="money-question">{turn.question}</p>
      <div className="money-answer">
        <p className="money-source">
          <span aria-hidden="true">✦</span>
          {source === 'ai' ? 'OpenAI · Check important details' : source === 'help' ? 'Money AI' :
            (online ? 'AI interpreted · ' : '') + (source === 'plan' ? 'Calculated from your plan' : 'Separate illustration') + ' · CAD'}
        </p>
        <h2>{answer.title}</h2>
        <p>{answer.summary}</p>
        {answer.metrics && (
          <dl className="money-metrics">
            {answer.metrics.map(metric => <div key={metric.label}><dt>{metric.label}</dt><dd>{metric.value}</dd></div>)}
          </dl>
        )}
        {answer.detail && <p className="money-detail">{answer.detail}</p>}
        {answer.link && <Link className="text-button" to={answer.link.to}>{answer.link.label} <span aria-hidden="true">→</span></Link>}
      </div>
    </article>
  );
}

export function MoneyAIPage() {
  const { user, session } = useAuth();
  const { snapshot, mode, offline } = usePlanner();
  const plan = snapshot!.plan;
  return (
    <Conversation key={[mode, user?.id, plan.id].join(':')} plan={plan}
      token={mode === 'cloud' ? session?.access_token : undefined} offline={offline} />
  );
}

function Conversation({ plan, token, offline }: { plan: FinancialPlan; token?: string; offline: boolean }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState('');
  const [online, setOnline] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const output = useRef<HTMLDivElement>(null);
  const running = useRef<AbortController | null>(null);
  const last = turns.at(-1);
  const sendOnline = Boolean(token && online);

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
    const reply = localReply(plan, text, last?.comparison);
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
    if (!sendOnline || !token) {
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

  const modeLabel = sendOnline ? 'Online AI' : 'On this device';
  const followUp = last?.comparison?.kind === 'age'
    ? 'What about ' + (last.comparison.age === 62 ? 65 : 62) + '?'
    : last?.comparison?.kind === 'spend' ? (Math.abs(last.comparison.change) === 100 ? 'What about $200?' : 'What about $100?') : '';
  return (
    <div className="page money-page">
      <header className="money-header">
        <h1><span className="money-symbol" aria-hidden="true">✦</span> Money AI</h1>
        {(last || pending || question || error) && <button type="button" className="text-button" onClick={clear}>New chat</button>}
      </header>

      {turns.length > 1 && <details className="money-earlier">
        <summary>Earlier questions ({turns.length - 1})</summary>
        {turns.slice(0, -1).map((turn, i) => <Answer key={i} turn={turn} />)}
      </details>}
      {last ? <div className="money-latest" tabIndex={-1} ref={output} aria-label="Latest answer" role="region">
        <Answer turn={last} />
      </div> : <div className="money-intro">
        <h2>What would you like <span>to know?</span></h2>
        <p>Explore your numbers or try a change. Your saved plan stays the same.</p>
      </div>}

      <form className="money-composer" onSubmit={submit}>
        <div className="money-modes" role="group" aria-label="Where to answer">
          {token ? <>
            <button type="button" disabled={pending} onClick={() => { setOnline(false); setError(''); }} aria-pressed={!sendOnline}>On this device</button>
            <button type="button" disabled={pending} onClick={() => { setOnline(true); setError(''); }} aria-pressed={sendOnline}>Online AI</button>
          </> : <span>{modeLabel}</span>}
        </div>
        <label htmlFor="money-question" className="sr-only">Your question</label>
        <textarea id="money-question" ref={input} rows={2} autoComplete="off" spellCheck={false}
          maxLength={maxQuestionLength} value={question} readOnly={pending}
          aria-describedby="money-disclosure" aria-invalid={error && privateQuestion(question) ? true : undefined}
          placeholder={sendOnline ? 'Ask about a financial concept…' : followUp || 'What if I retire two years earlier?'}
          onChange={event => { setQuestion(event.target.value); setError(''); }}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }} />
        <div id="money-disclosure">
          {sendOnline
            ? 'Only the question above goes to OpenAI through the question service. Omit private details. Your plan and previous messages are not attached.'
            : 'Calculations use your current plan in this browser. Nothing is sent to AI.'}
        </div>
        <div className="money-send">
          <span>{question.length} / {maxQuestionLength}</span>
          {pending ? <button type="button" className="button button-secondary" onClick={() => { stop(); setError('Stopped waiting. A sent question cannot be recalled.'); focusInput(); }}>Cancel</button>
            : <button type="submit" className="button button-primary" disabled={!question.trim() || (sendOnline && offline)}>
              {sendOnline ? 'Send to AI' : 'Ask my plan'} <span aria-hidden="true">↑</span>
            </button>}
        </div>
        <div role="status">{pending ? 'Waiting for Money AI…' : sendOnline && offline ? 'You’re offline. Switch to On this device to keep exploring.' : error}</div>
      </form>

      <section aria-labelledby="starters-title" className="money-starters">
        <h2 id="starters-title">{sendOnline ? 'Choose a question to edit' : last ? 'Explore another question' : 'Try a plan question'}</h2>
        <div>
          {(sendOnline ? aiStarters : last ? [
            [followUp ? 'Compare' : 'What if', followUp || 'What if I retire two years earlier?'],
            ['Cash flow', 'What’s my savings rate?'],
            ['Borrowing', 'How much debt do I have?'],
            ['Illustration', 'Invest $200 monthly for 10 years at 5%'],
          ] : planStarters).map(([label, text]) => (
            <button type="button" disabled={pending} key={text} onClick={() => {
              if (sendOnline) { setQuestion(text); setError(''); focusInput(); }
              else calculate(text);
            }}>
              <span>{label}<span aria-hidden="true">↗</span></span>{text}
            </button>
          ))}
        </div>
      </section>
      <p className="money-privacy">
        {!token && 'Demo Mode uses local tools. Online AI explanations are available with a confirmed Planner account. '}
        The last eight exchanges stay in this view until you clear it, leave Money AI or hide the tab.
        {' '}<a target="_blank" rel="noopener noreferrer" href="/privacy.html#money-ai">Money AI privacy</a>
      </p>
    </div>
  );
}
