// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';

const root = resolve(import.meta.dirname, '..');
const read = (path: string) => readFileSync(resolve(root, path), 'utf8');

function loadPage(htmlPath: string, scriptPath: string) {
  const parsed = new DOMParser().parseFromString(read(htmlPath), 'text/html');
  document.body.innerHTML = parsed.body.innerHTML;
  runInNewContext(read(scriptPath), {
    document,
    window: {
      localStorage: window.localStorage,
      location: window.location,
      setTimeout,
      clearTimeout,
      addEventListener: () => {},
      matchMedia: () => ({ matches: false }),
      IntersectionObserver: class { observe() {} },
      requestAnimationFrame: (callback: () => void) => callback(),
    },
    URLSearchParams,
    CSS: { escape: (value: string) => value },
  });
}

function setField(id: string, value: string) {
  const input = document.getElementById(id) as HTMLInputElement | HTMLSelectElement;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

const text = (id: string) => document.getElementById(id)?.textContent || '';
const rowAmount = () => (document.getElementById('income-amount-0') as HTMLInputElement).value;

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
  delete document.documentElement.dataset.translationTarget;
  window.localStorage.clear();
  document.body.innerHTML = '';
});

const legacyKey = 'accessibleFinanceCashFlowV1';
const caKey = 'accessibleFinanceCashFlowV2:ca';
const usKey = 'accessibleFinanceCashFlowV2:us';
const openCashFlow = (edition: string) => {
  window.history.replaceState(null, '', `/cash-flow?edition=${edition}`);
  loadPage('cash-flow.html', 'cash-flow.js');
};
const legacyPlan = JSON.stringify({
  currency: 'USD', period: 'annual', income: [{ id: 'pay', name: 'Pay', amount: 3123.75 }],
  expenses: [{ id: 'rent', name: 'Rent', amount: 1800, kind: 'spending' }],
});

describe('cash-flow storage by edition', () => {
  it('keeps budgets and edits separate across reloads and an example reset', () => {
    openCashFlow('ca');
    expect(text('cashFlowCurrency')).toBe('CAD');
    expect(localStorage.getItem(caKey)).toBeNull();
    setField('income-amount-0', '3123');
    openCashFlow('us');
    expect(text('cashFlowCurrency')).toBe('USD');
    expect(rowAmount()).toBe('4500');
    expect(localStorage.getItem(usKey)).toBeNull();
    setField('income-amount-0', '2765');
    openCashFlow('ca');
    expect(rowAmount()).toBe('3123');
    document.getElementById('resetPlan')?.click();
    expect(rowAmount()).toBe('4500');
    openCashFlow('us');
    expect(rowAmount()).toBe('2765');
  });

  it('only copies a legacy budget on request, without trusting its currency or changing its amounts', () => {
    localStorage.setItem(legacyKey, legacyPlan);
    openCashFlow('ca');
    expect(rowAmount()).toBe('4500');
    expect(localStorage.getItem(caKey)).toBeNull();
    expect(text('cashFlowRecover')).toContain('CAD');
    document.getElementById('cashFlowRecover')?.click();
    expect(rowAmount()).toBe('3123.75');
    expect(document.querySelector<HTMLInputElement>('[name="period"][value="annual"]')?.checked).toBe(true);
    expect(localStorage.getItem(legacyKey)).toBe(legacyPlan);
    expect(document.getElementById('cashFlowRecovery')?.hidden).toBe(true);
    openCashFlow('us');
    expect(rowAmount()).toBe('4500');
    expect(localStorage.getItem(usKey)).toBeNull();
    openCashFlow('ca');
    expect(rowAmount()).toBe('3123.75');
  });

  it('does not overwrite a budget saved by another tab while recovery is visible', () => {
    localStorage.setItem(legacyKey, legacyPlan);
    openCashFlow('ca');
    const otherPlan = legacyPlan.replace('3123.75', '8765');
    localStorage.setItem(caKey, otherPlan);
    document.getElementById('cashFlowRecover')?.click();
    expect(rowAmount()).toBe('4500');
    expect(text('cashFlowStorageNotice')).toContain('not saved');
    expect(localStorage.getItem(caKey)).toBe(otherPlan);
    expect(localStorage.getItem(legacyKey)).toBe(legacyPlan);
    openCashFlow('ca');
    expect(rowAmount()).toBe('8765');
    expect(document.getElementById('cashFlowRecovery')?.hidden).toBe(true);
  });

  it('leaves the legacy budget available when saving is blocked', () => {
    localStorage.setItem(legacyKey, legacyPlan);
    openCashFlow('ca');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Blocked'); });
    document.getElementById('cashFlowRecover')?.click();
    expect(rowAmount()).toBe('4500');
    expect(text('cashFlowStorageNotice')).toContain('could not save');
    expect(localStorage.getItem(legacyKey)).toBe(legacyPlan);
    setField('income-amount-0', '4321');
    expect(rowAmount()).toBe('4321');
    expect(localStorage.getItem(caKey)).toBeNull();
  });

  it('localizes recovery instructions without saving on render', () => {
    document.documentElement.dataset.translationTarget = 'zh-CN';
    localStorage.setItem(legacyKey, legacyPlan);
    openCashFlow('us');
    expect(text('cashFlowRecover')).toContain('将旧预算复制到 USD');
    expect(text('cashFlowCurrency')).toBe('USD');
    expect(localStorage.getItem(usKey)).toBeNull();
    expect(localStorage.getItem(legacyKey)).toBe(legacyPlan);
  });
});
