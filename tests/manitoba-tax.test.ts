// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const html = readFileSync(resolve(import.meta.dirname, '../tax-calculator.html'), 'utf8');

function estimateManitoba(income: number) {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const script = Array.from(page.scripts).find(node => node.textContent.includes('const FEDERAL_BRACKETS'));
  if (!script) throw new Error('Missing Canadian tax calculator script');
  runInNewContext(script.textContent, {
    document: page,
    IntersectionObserver: class { observe() {} },
  });

  const province = page.querySelector<HTMLSelectElement>('#provinceSelect')!;
  province.value = 'MB';
  province.dispatchEvent(new Event('change'));
  const input = page.querySelector<HTMLInputElement>('#incomeInput')!;
  input.value = String(income);
  input.dispatchEvent(new Event('input'));
  return page;
}

describe('2026 Manitoba bracket tax before credits', () => {
  it.each([
    [47000, '24.8%'],
    [47001, '26.75%'],
    [100000, '33.25%'],
    [100001, '37.9%'],
  ] as const)('shows the combined marginal rate at $%i', (income, rate) => {
    const page = estimateManitoba(income);
    expect(page.getElementById('marginalRate')?.textContent).toBe(rate);
  });

  it('combines federal and provincial tax before rounding the displayed amount', () => {
    const page = estimateManitoba(120000);
    expect(page.getElementById('taxableIncomeValue')?.textContent).toBe('$120,000');
    // $20,958.53 federal plus $15,313.50 Manitoba.
    expect(page.getElementById('totalTax')?.textContent).toBe('$36,272');
  });
});
