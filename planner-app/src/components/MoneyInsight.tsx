import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PlanScenario, ScenarioOverrides } from '../domain';
import type { DollarView } from './ProjectionChart';
import { MoneyAIPage } from '../pages/MoneyAIPage';
import './money-insight.css';

export type Insight =
  | { topic: 'Income' | 'Expenses' | 'Assets' | 'Debts' | 'Retirement' | 'FIRE' | 'Baseline' }
  | { topic: 'Scenario'; scenario: PlanScenario; dollarView: DollarView }
  | { topic: 'What if'; scenario: ScenarioOverrides; dollarView: DollarView; previewAge: (age: number) => void };

const labels = {
  Income: 'Explain income', Expenses: 'Explain spending', Assets: 'Explain net worth', Debts: 'Explain debt',
  Retirement: 'Explain my target age', FIRE: 'Explain my FIRE estimate', Baseline: 'Explain the baseline',
  Scenario: 'Explain this comparison', 'What if': 'Explain this what-if',
};

export function MoneyInsight(insight: Insight) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!open || !panel) return;
    const opener = trigger.current;
    panel.showModal();
    return () => {
      panel.close();
      opener?.focus({ preventScroll: true });
    };
  }, [open]);

  function close() {
    setOpen(false);
  }

  return <>
    <button ref={trigger} type="button" className="money-insight" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <span aria-hidden="true">✦</span>{labels[insight.topic]}<span className="sr-only"> with Money AI</span>
    </button>
    {open && createPortal(
      <dialog ref={dialog} className="money-panel" aria-modal="true" aria-label={`Money AI · ${insight.topic}`}
        onCancel={event => { event.preventDefault(); close(); }}
        onPointerUp={event => { if (event.target === event.currentTarget) close(); }}>
        <div className="money-panel-frame">
          <header className="money-panel-bar">
            <span aria-hidden="true">✦</span>
            <strong>Money AI</strong>
            <span>{insight.topic}</span>
            <button type="button" aria-label="Close Money AI" onClick={close}>
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                <path d="M6 6l12 12M6 18 18 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </header>
          <MoneyAIPage panel={insight} close={close} />
        </div>
      </dialog>,
      document.body,
    )}
  </>;
}
