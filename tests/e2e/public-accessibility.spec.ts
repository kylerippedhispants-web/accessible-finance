import { expect, test, type Page } from '@playwright/test';

const viewports = [{ width: 1280, height: 800 }, { width: 375, height: 812 }];
const pages = ['/', '/us/index.html', '/about.html', '/guides/tfsa-vs-rrsp'];

async function selectLanguage(page: Page, language: 'fr' | 'en') {
  const mobile = page.viewportSize()!.width < 1024;
  if (mobile) await page.locator('#hamburger').press('Enter');
  const menu = page.locator(mobile ? '#mobile-menu' : '.site-nav');
  await menu.locator('[data-language-button]').press('Enter');
  await menu.locator('[data-language-option="' + language + '"]').press('Enter');
  await expect(page.locator('html')).toHaveAttribute('lang', language === 'fr' ? 'fr-CA' : /^en/);
  if (mobile) await page.keyboard.press('Escape');
}

async function expectReflow(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  const nav = page.locator('.site-nav');
  expect(await nav.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
}

for (const viewport of viewports) {
  test('public English and French pages fit and support keyboard navigation at ' + viewport.width + 'px', async ({ page }) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('request', request => { if (request.url().includes('translate.google.com')) errors.push(request.url()); });
    await page.setViewportSize(viewport);
    for (const path of pages) {
      await page.goto(path);
      await expectReflow(page);
      await page.keyboard.press('Tab');
      const skip = page.getByRole('link', { name: 'Skip to main content' });
      await expect(skip).toBeFocused();
      await expect(skip).toBeInViewport();
      await page.keyboard.press('Enter');
      await expect(page.locator('main')).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      const toggle = page.locator('#hamburger');
      if (viewport.width === 375) {
        await expect(toggle).toBeFocused();
        await page.keyboard.press('Enter');
        const dialog = page.getByRole('dialog', { name: 'Mobile navigation' });
        await expect(dialog).toHaveAttribute('aria-modal', 'true');
        await expect(dialog).toHaveCSS('background-color', 'rgb(247, 245, 240)');
        await expect(dialog).toHaveCSS('opacity', '1');
        expect(await dialog.evaluate(el => el.matches(':modal') && el.scrollWidth <= el.clientWidth)).toBe(true);
        const close = dialog.getByRole('button', { name: 'Close menu' });
        const search = dialog.getByRole('button', { name: 'Search Accessible Finance' });
        await expect(close).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(search).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(dialog.getByRole('link', { name: 'Subscribe' })).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(search).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(toggle).toBeFocused();
        await page.keyboard.press('Enter');
        await page.keyboard.press('Enter');
        await expect(dialog).toBeHidden();
        await expect(toggle).toBeFocused();
      } else {
        await expect(toggle).toBeHidden();
        const header = page.locator('.site-nav');
        for (const name of ['Learn', 'Tools', path.startsWith('/us/') ? 'FIRE Calculator' : 'Planner', 'About', 'Offers', 'Search', 'Subscribe']) {
          await expect(header.getByText(name, { exact: true }).first()).toBeInViewport();
        }
        await expect(header.locator('[data-region-trigger]')).toBeVisible();
        await expect(header.locator('[data-language-button]')).toBeVisible();
      }
      await selectLanguage(page, 'fr');
      await expectReflow(page);
      await expect(page.locator('.nav-logo .wordmark')).toHaveText('Accessible Finance');
      await expect(page.locator('body')).not.toContainText(/Finance accessible|\bCAF\b|Affaires provinciales|\bdevis\b/i);
      await expect(page.locator('.skip-link')).toHaveText('Aller au contenu principal');
      if (path === '/') {
        await expect(page.locator('#canada')).toContainText('CELI ou REER');
        await expect(page.locator('#canada')).toContainText('CELIAPP');
      }
      if (path.startsWith('/guides/')) await expect(page.locator('h1')).toContainText('CELI ou REER');
      await selectLanguage(page, 'en');
      await expect(page.locator('.nav-logo .wordmark')).toHaveText('Accessible Finance');
      await expect(skip).toHaveText('Skip to main content');
    }
    expect(errors).toEqual([]);
  });

  test('homepage names, heading order and native radio key handling at ' + viewport.width + 'px', async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    const title = page.locator('h1');
    await expect(title).toHaveText('Make room for living.');
    await expect(title).toHaveAccessibleName('Make room for living.');
    await expect(page.locator('.articles-grid h3')).toHaveCount(3);
    await expect(page.locator('main h4')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'New guides and practical notes, explained clearly.' })).toHaveCount(1);
    await expect(page.locator('h2:empty, button:empty:not([aria-label], [aria-labelledby])')).toHaveCount(0);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    for (const name of ['Spending Try the chart', 'Saving Build a buffer', 'Investing Learn the basics']) {
      await page.keyboard.press('Tab');
      await expect(page.getByRole('link', { name, exact: true })).toBeFocused();
    }
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(page.locator('#flow-example')).toBeFocused();
    const monthly = page.getByRole('radio', { name: 'Per month', exact: true });
    for (let i = 0; i < 18 && !await monthly.evaluate(el => el === document.activeElement); i++) await page.keyboard.press('Tab');
    await expect(monthly).toBeFocused();
    await page.keyboard.press('ArrowRight');
    const alternate = page.getByRole('radio', { name: 'Per $100 of income', exact: true });
    await expect(alternate).toBeFocused();
    await expect(alternate).toBeChecked();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(alternate).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(monthly).toBeChecked();
  });
}

test('French copy covers search, the glossary and live calculator edits across pages', async ({ page }) => {
  await page.goto('/');
  const income = page.locator('#af-budget-income');
  await income.fill('6500');
  await page.locator('[data-expense-name]').first().fill('TFSA example');
  await selectLanguage(page, 'fr');
  await expect(page.locator('#af-flow-hundred')).toHaveAccessibleName(/100\sCAD de revenu/);
  await expect(page.locator('.af-flow-name').first()).toHaveText('TFSA example');
  await expect(page.locator('#af-flow-detail-amount')).toContainText('par mois');
  await page.locator('#glossSearch').fill('interet');
  await expect(page.locator('#glossStatus')).toHaveText(/^\d+ termes?$/);
  await page.locator('.af-search-trigger').click();
  await page.locator('#af-search-query').fill('CELIAPP');
  await expect(page.locator('.af-search-results a[href*="fhsa-explained"]')).toContainText('CELIAPP');
  await page.keyboard.press('Escape');
  await selectLanguage(page, 'en');
  await expect(income).toHaveValue('6500');
  await expect(page.locator('[data-expense-name]').first()).toHaveValue('TFSA example');
  await expect(page.locator('#af-flow-hundred')).toHaveAccessibleName('Per $100 of income');
  await selectLanguage(page, 'fr');
  await page.goto('/tax-calculator.html');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr-CA');
  await expect(page.getByRole('heading', { name: 'Votre province fait une différence' })).toBeVisible();
  await page.locator('#provinceSelect').selectOption('QC');
  await page.locator('#rrspInput').fill('2500');
  await expect(page.locator('#summaryText')).toContainText('REER');
  await expect(page.locator('#resultLocation')).toContainText('Estimation — Québec');
  await expect(page.locator('#breakdownRows')).toContainText('CELI');
  await selectLanguage(page, 'en');
  await expect(page.locator('#rrspInput')).toHaveValue('2500');
  await expect(page.locator('#resultLocation')).toHaveText('Quebec estimate');
});

test('French library accepts both acronyms and guide examples switch back to English', async ({ page }) => {
  await page.goto('/articles.html');
  await selectLanguage(page, 'fr');
  const search = page.locator('#guideSearch');
  for (const query of ['FHSA', 'CELIAPP']) {
    await search.fill(query);
    await expect(page.locator('.card[href*="fhsa-explained"]')).toBeVisible();
  }
  await page.locator('.card[href*="fhsa-explained"]').click();
  await expect(page.locator('h1')).toContainText('CELIAPP');
  await page.goto('/guides/tfsa-vs-rrsp');
  await expect(page.locator('.guide-visual dt').first()).toHaveText('CELI');
  await expect(page.locator('.guide-visual dt').last()).toContainText('REER');
  await selectLanguage(page, 'en');
  await expect(page.locator('.guide-visual img')).toBeVisible();
  await expect(page.locator('.visual-values dt').first()).toHaveText('TFSA');
});

test('resizing an open drawer into the desktop header restores the page and keeps focus visible', async ({ page }) => {
  await page.setViewportSize({ width: 1023, height: 768 });
  await page.goto('/us/');
  await selectLanguage(page, 'fr');
  await page.locator('#hamburger').press('Enter');
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(page.locator('#mobile-menu')).toBeHidden();
  await expect(page.locator('.nav-links summary').first()).toBeFocused();
  for (const width of [1024, 1025, 1101, 1200]) {
    await page.setViewportSize({ width, height: 768 });
    await expect(page.locator('.site-nav')).toHaveCSS('height', '72px');
    await expectReflow(page);
  }
});

test('untranslated prose protects financial terms before the external widget runs', async ({ page }) => {
  await page.route('https://translate.google.com/translate_a/element.js*', route =>
    route.fulfill({ contentType: 'application/javascript', body: 'document.documentElement.dataset.widgetRequested = "yes";' }));
  await page.addInitScript(() => localStorage.setItem('accessibleFinanceLanguage', 'fr'));
  // Supply a passage on a page which still uses the widget. Every guide now
  // ships a local translation, so none should request this script.
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    const passage = document.createElement('p');
    passage.id = 'acronym-sample';
    passage.textContent = 'Accounts include TFSAs, RRSPs, or FHSAs.';
    document.querySelector('main')!.append(passage);
  }));
  await page.goto('/contact.html');
  await expect(page.locator('html')).toHaveAttribute('data-widget-requested', 'yes');
  const paragraph = page.locator('#acronym-sample');
  await expect(paragraph.locator('[translate="no"]')).toHaveText(['CELI', 'REER', 'CELIAPP']);
  await expect(page.locator('.nav-logo [translate="no"]')).toHaveText('Accessible Finance');
  await selectLanguage(page, 'en');
  await expect(paragraph).toContainText('TFSAs, RRSPs, or FHSAs');
});
