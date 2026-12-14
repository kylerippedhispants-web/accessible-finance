// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const html = readFileSync(resolve(import.meta.dirname, '../tax-calculator.html'), 'utf8');
type Bands = [lowerLimit: number, percent: number][];

// Annual brackets, not payroll catch-up rates. Each row gives the expected
// combined tax at $120,000 before credits, then the lower limit of each band.
// https://www.canada.ca/en/revenue-agency/services/tax/individuals/tax-rates-brackets/current-year.html
// https://www.revenuquebec.ca/en/citizens/income-tax-return/completing-your-income-tax-return/income-tax-rates/
// Manitoba's frozen limits are in Chart 2 of T4032-MB, not the general table.
// https://www.canada.ca/en/revenue-agency/services/forms-publications/payroll/t4032-payroll-deductions-tables/t4032mb-jan/t4032mb-january-general-information.html
const federal: Bands = [[0, 14], [58523, 20.5], [117045, 26], [181440, 29], [258482, 33]];
const regions: [code: string, expectedTotal: number, bands: Bands][] = [
  ['AB', 31735, [[0, 8], [61200, 10], [154259, 12], [185111, 13], [246813, 14], [370220, 15]]],
  ['BC', 29758, [[0, 5.6], [50363, 7.7], [100728, 10.5], [115648, 12.29], [140430, 14.7], [190405, 16.8], [265545, 20.5]]],
  ['MB', 36272, [[0, 10.8], [47000, 12.75], [100000, 17.4]]],
  ['NB', 35658, [[0, 9.4], [52333, 14], [104666, 16], [193861, 19.5]]],
  ['NL', 36166, [[0, 8.7], [44678, 14.5], [89354, 15.8], [159528, 17.8], [223340, 19.8], [285319, 20.8], [570638, 21.3], [1141275, 21.8]]],
  ['NS', 38174, [[0, 8.79], [30995, 14.95], [61991, 16.67], [97417, 17.5], [157124, 21]]],
  ['NT', 30351, [[0, 5.9], [53003, 8.6], [106009, 12.2], [172346, 14.05]]],
  ['NU', 27852, [[0, 4], [55801, 7], [111602, 9], [181439, 11.5]]],
  ['ON', 29975, [[0, 5.05], [53891, 9.15], [107785, 11.16], [150000, 12.16], [220000, 13.16]]],
  ['PE', 37605, [[0, 9.5], [33928, 13.47], [65820, 16.6], [106890, 17.62], [142520, 19], [200000, 20]]],
  ['QC', 38149, [[0, 14], [54345, 19], [108680, 24], [132245, 25.75]]],
  ['SK', 34868, [[0, 10.5], [54532, 12.5], [155805, 14.5]]],
  ['YT', 30293, [[0, 6.4], [58523, 9], [117045, 10.9], [181440, 12.8], [500000, 15]]],
];

function calculator(code: string) {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const script = Array.from(page.scripts).find(node => node.textContent.includes('const FEDERAL_BRACKETS'));
  if (!script) throw new Error('Missing Canadian tax calculator script');
  runInNewContext(script.textContent, {
    document: page,
    window: {},
    IntersectionObserver: class { observe() {} },
  });

  const select = page.querySelector<HTMLSelectElement>('#provinceSelect')!;
  select.value = code;
  select.dispatchEvent(new Event('change'));
  const input = page.querySelector<HTMLInputElement>('#incomeInput')!;
  return {
    page,
    estimate(income: number) {
      input.value = String(income);
      input.dispatchEvent(new Event('input'));
      const rows = Array.from(page.querySelectorAll<HTMLTableRowElement>('#breakdownRows tr'))
        .filter(row => row.cells[0].textContent.endsWith(' bracket tax'));
      expect(rows).toHaveLength(2);
      return rows;
    },
  };
}

describe('2026 Canadian tax calculator', () => {
  it('covers every option in the calculator', () => {
    const { page } = calculator('ON');
    const options = Array.from(page.querySelectorAll<HTMLOptionElement>('#provinceSelect option'), item => item.value);
    expect(options.sort()).toEqual(regions.map(([code]) => code).sort());
  });

  const schedules = [
    { code: 'Federal', bands: federal },
    ...regions.map(([code, , bands]) => ({ code, bands })),
  ];
  it.each(schedules)('$code applies the exact rates on both sides of every threshold', ({ code, bands }) => {
    const national = code === 'Federal';
    const { page, estimate } = calculator(national ? 'ON' : code);
    // Independent reference using cents and basis points. One dollar of tax
    // is 1,000,000 of these units, avoiding rounding at half-dollar ties.
    let accrued = 0;
    for (const [index, [lower, rate]] of bands.entries()) {
      const upper = bands[index + 1]?.[0];
      const bps = Math.round(rate * 100);
      for (const income of [lower + 0.01, upper ?? lower + 100000]) {
        const row = estimate(income)[national ? 0 : 1];
        const note = row.cells[1].textContent;
        expect(Number.parseFloat(note)).toBe(rate);
        expect(note).toContain('$' + lower.toLocaleString('en-CA'));
        if (upper) expect(note).toContain('$' + upper.toLocaleString('en-CA'));
        const tax = (accrued + Math.round((income - lower) * 100) * bps) / 1000000;
        expect(row.cells[2].textContent).toBe('$' + Math.round(tax).toLocaleString('en-CA'));
        if (!national) {
          const federalRate = federal.filter(([from]) => income > from).at(-1)![1];
          const combined = rate + federalRate * (code === 'QC' ? 0.835 : 1);
          const marginal = page.getElementById('marginalRate')!.textContent;
          expect(Number.parseFloat(marginal)).toBeCloseTo(combined, 5);
        }
      }
      if (upper) accrued += (upper - lower) * 100 * bps;
    }
  });

  it.each([
    ['BC', 124977.99, '$31,664'],
    ['BC', 124978, '$31,665'],
    ['BC', 124978.01, '$31,665'],
    ['NL', 98767, '$28,296'],
  ] as const)('%s rounds the combined tax only after summing all brackets at $%s', (code, income, total) => {
    const { page, estimate } = calculator(code);
    estimate(income);
    expect(page.getElementById('totalTax')?.textContent).toBe(total);
  });

  it.each([
    ['NL', 2500, '$218'],
    ['NT', 174052, '$16,019'],
  ] as const)('%s rounds a half-dollar of regional tax up at $%s', (code, income, expected) => {
    const { estimate } = calculator(code);
    expect(estimate(income)[1].cells[2].textContent).toBe(expected);
  });

  it.each(regions)('%s calculates combined tax before credits on $120,000', (code, total) => {
    const { page, estimate } = calculator(code);
    estimate(120000);
    expect(page.getElementById('taxableIncomeValue')?.textContent).toBe('$120,000');
    expect(page.getElementById('totalTax')?.textContent).toBe('$' + total.toLocaleString('en-CA'));
    expect(page.getElementById('abatementValue')?.textContent).toBe(code === 'QC' ? '-$3,458' : '$0');
  });

  it('keeps decimal precision when switching to Canadian French', () => {
    const { page, estimate } = calculator('BC');
    estimate(120000);
    page.dispatchEvent(new CustomEvent('af:languagechange', { detail: { language: 'fr' } }));
    expect(page.getElementById('breakdownRows')?.textContent).toMatch(/12,29\s*%/);
    expect(page.getElementById('marginalRate')?.textContent).toMatch(/38,29\s*%/);
  });
});
