// Run from the repository root. Pass --local to serve an already-built dist/.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('@playwright/test');

// Independent 2026 fixtures from the Canadian tax regression tests.
// Each pair is a lower limit in dollars and a rate in basis points.
const federal = [[0, 1400], [58523, 2050], [117045, 2600], [181440, 2900], [258482, 3300]];
const regions = {
  AB: [[0, 800], [61200, 1000], [154259, 1200], [185111, 1300], [246813, 1400], [370220, 1500]],
  BC: [[0, 560], [50363, 770], [100728, 1050], [115648, 1229], [140430, 1470], [190405, 1680], [265545, 2050]],
  MB: [[0, 1080], [47000, 1275], [100000, 1740]],
  NB: [[0, 940], [52333, 1400], [104666, 1600], [193861, 1950]],
  NL: [[0, 870], [44678, 1450], [89354, 1580], [159528, 1780], [223340, 1980], [285319, 2080], [570638, 2130], [1141275, 2180]],
  NS: [[0, 879], [30995, 1495], [61991, 1667], [97417, 1750], [157124, 2100]],
  NT: [[0, 590], [53003, 860], [106009, 1220], [172346, 1405]],
  NU: [[0, 400], [55801, 700], [111602, 900], [181439, 1150]],
  ON: [[0, 505], [53891, 915], [107785, 1116], [150000, 1216], [220000, 1316]],
  PE: [[0, 950], [33928, 1347], [65820, 1660], [106890, 1762], [142520, 1900], [200000, 2000]],
  QC: [[0, 1400], [54345, 1900], [108680, 2400], [132245, 2575]],
  SK: [[0, 1050], [54532, 1250], [155805, 1450]],
  YT: [[0, 640], [58523, 900], [117045, 1090], [181440, 1280], [500000, 1500]],
};

function reference(cents, bands) {
  // Add each rate increase only to the excess above the threshold.
  let tax = 0;
  let rate = 0;
  for (const [lower, next] of bands) {
    if (cents <= lower * 100) break;
    tax += (cents - lower * 100) * (next - rate);
    rate = next;
  }
  return { tax, rate };
}

function scenarios() {
  const cases = [];
  for (const [code, bands] of Object.entries(regions)) {
    const amounts = new Set([0, 12000000, 200000000, 250000, 17405200, 12497799, 12497800, 12497801, 9876700]);
    for (const [lower] of [...bands, ...federal]) {
      for (const offset of [-1, 0, 1]) amounts.add(Math.max(0, lower * 100 + offset));
    }
    const share = code === 'QC' ? 835 : 1000; // Federal share after Quebec's abatement, per thousand.
    for (const cents of amounts) {
      const local = reference(cents, bands);
      const national = reference(cents, federal);
      const total = Math.round((local.tax * 1000 + national.tax * share) / 1e9);
      const marginal = (local.rate * 1000 + national.rate * share) / 1e5;
      cases.push([code, cents / 100, total, (local.rate || bands[0][1]) / 100, marginal]);
    }
  }
  assert.equal(cases.length, 430);
  return cases;
}

async function verify(page, base) {
  const response = await page.goto(base + '/tax-calculator', { waitUntil: 'domcontentloaded' });
  assert.equal(response.status(), 200);
  const select = page.locator('#provinceSelect');
  const input = page.locator('#incomeInput');
  await select.selectOption('BC');
  await input.fill('124978');
  const bc = await page.locator('#totalTax').innerText();
  const { totals, failures } = await page.evaluate(cases => {
    const select = document.querySelector('#provinceSelect');
    const input = document.querySelector('#incomeInput');
    const totals = {};
    const failures = [];
    for (const [code, income, expected, rate, marginal] of cases) {
      if (select.value !== code) {
        select.value = code;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
      input.value = String(income);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const total = document.querySelector('#totalTax').textContent;
      const rows = [...document.querySelectorAll('#breakdownRows tr')]
        .filter(row => row.cells[0].textContent.endsWith(' bracket tax'));
      const shownRate = Number.parseFloat(rows[1].cells[1].textContent);
      const shownMarginal = Number.parseFloat(document.querySelector('#marginalRate').textContent);
      if (income === 120000) totals[code] = total;
      if (total !== '$' + expected.toLocaleString('en-CA') || rate !== shownRate || marginal !== shownMarginal) {
        failures.push({ code, income, total, expected, shownRate, rate, shownMarginal, marginal });
      }
    }
    return { totals, failures };
  }, scenarios());
  console.log(base, 'before-credit totals at C$120,000', totals);
  if (failures.length) console.error('First differences:', failures.slice(0, 3));
  assert.equal(bc, '$31,665', 'BC at C$124,978');
  assert.equal(totals.MB, '$36,272', 'Manitoba at C$120,000');
  assert.equal(Object.keys(totals).length, 13);
  assert.equal(failures.length, 0, 'Mismatched tax cases: ' + failures.length);

  await select.selectOption('QC');
  await input.fill('75000');
  assert.equal(await page.locator('#marginalRate').innerText(), '36.1175%');
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1280, 375, 320]) {
    await page.setViewportSize({ width, height: 812 });
    assert.ok(await fits(), 'Horizontal overflow at ' + width);
  }

  await page.evaluate(() => localStorage.setItem('accessibleFinanceLanguage', 'fr'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('html[lang="fr-CA"]').waitFor();
  await select.selectOption('BC');
  await input.fill('120000');
  assert.match(await page.locator('#breakdownRows').textContent(), /12,29\s*%/);
  assert.match(await page.locator('#marginalRate').innerText(), /38,29\s*%/);
  assert.ok(await fits(), 'French mobile layout overflow');
}

async function verifyMobileRibbon(page, base) {
  for (const [path, target] of [
    ['/', /\/start-here(?:\.html)?#investing$/],
    ['/us/index.html', /\/us\/fire(?:\.html)?#fire-planner$/],
  ]) {
    const response = await page.goto(base + path, { waitUntil: 'domcontentloaded' });
    assert.equal(response.status(), 200);
    const links = page.locator('.af-ribbon-link');
    assert.equal(await links.count(), 3, path);
    const highlights = await links.evaluateAll(items => items.map(link => {
      const style = getComputedStyle(link);
      return [style.backgroundColor, style.getPropertyValue('-webkit-tap-highlight-color')];
    }));
    for (const [background, highlight] of highlights) {
      assert.equal(background, 'rgba(0, 0, 0, 0)', 'Ribbon column background on ' + path);
      assert.equal(highlight, 'rgba(0, 0, 0, 0)', 'Full-height tap highlight on ' + path);
    }
    await page.locator('[data-ribbon-topic="investing"] .af-ribbon-marker').tap();
    await page.waitForURL(target);
    assert.equal(new URL(page.url()).origin, base);
    console.log('PASS: transparent mobile ribbon links and Investing navigation on ' + path);
  }
}

async function verifyHomepages(page, base) {
  const mobile = page.viewportSize().width < 1024;
  if (mobile) await page.addInitScript(() => localStorage.setItem('accessibleFinanceLanguage', 'fr'));
  // Netlify can redirect .html links to clean URLs. Check the final destination.
  const destination = path => page.waitForURL(url =>
    url.origin === base && url.pathname.replace(/(?:\.html|\/)$/, '') + url.hash === path);

  for (const [home, offers, fire, anchor] of [
    ['/', '/earn', '/fire', '#fire-calculator'],
    ['/us/index.html', '/us/rewards', '/us/fire', '#fire-planner'],
  ]) {
    await page.goto(base + home, { waitUntil: 'domcontentloaded' });
    const next = page.locator('[data-step="1"]');
    for (const scene of ['coast', 'surf', 'summit']) {
      if (scene !== 'coast') await next.click();
      const image = page.locator(`.af-frames img.is-current[src*="cover-${scene}-"]`);
      await image.evaluate(img => img.decode());
    }
    const hero = page.locator('.af-home-hero');
    const button = hero.getByRole('link', { name: mobile ? 'Calculatrice FIRE' : 'FIRE Calculator', exact: true });
    await button.waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow on ' + home);
    await button.click();
    await destination(fire + anchor);
    await page.locator(anchor + ' #currentAge').waitFor();

    await page.goto(base + home, { waitUntil: 'domcontentloaded' });
    if (mobile) await page.locator('#hamburger').tap();
    const menu = page.locator(mobile ? '#mobile-menu' : '.nav-links');
    const link = menu.getByRole('link', { name: mobile ? 'Offres' : 'Offers', exact: true });
    await link.and(menu.locator('a[href*="about"] + a[data-region-rewards]')).click();
    await destination(offers);
    await page.locator('main.af-rewards h1').waitFor();
    console.log('PASS: all three photos, FIRE Calculator and Offers on', home, mobile ? 'mobile FR' : 'desktop EN');
  }
}

async function verifyApps(page, base) {
  const mobile = page.viewportSize().width < 1024;
  const response = await page.goto(base + '/apps?edition=' + (mobile ? 'us' : 'ca'), { waitUntil: 'domcontentloaded' });
  assert.equal(response.status(), 200);
  if (mobile) await page.locator('html[lang="fr-CA"]').waitFor();
  await page.evaluate(() => document.fonts.ready);
  const apps = page.locator('main.af-apps');
  assert.ok(await apps.locator('h1').evaluate(el => {
    const style = getComputedStyle(el);
    return style.fontFamily.includes('Inter') && Number(style.fontWeight) >= 600;
  }), 'Missing updated Apps typography');
  assert.equal(await apps.locator('.app-store-link').count(), 5);
  for (const [id, packageId] of Object.entries({
    'accessible-money': 'ca.accessiblefinance.mobile',
    moneyrun: 'com.accessiblefinance.moneyrun',
    tidepost: 'com.materialstudies.harborjelly',
    'stock-tracker': 'com.accessiblefinance.stocktracker',
    'finance-dashboard': 'com.accessiblefinance.stocktracker.watchface',
  })) {
    const link = apps.locator('#' + id + ' .app-store-link');
    assert.equal(await link.getAttribute('href'), 'https://play.google.com/store/apps/details?id=' + packageId);
  }
  const preview = apps.locator('#rainy-day-run');
  assert.equal(await preview.locator('.app-store-link').count(), 0);
  for (const city of ['montreal', 'vancouver', 'nyc', 'toronto']) {
    const button = preview.locator('[aria-controls="run-' + city + '"]');
    if (mobile) await button.tap();
    else await button.click();
    const screen = preview.locator('img:visible');
    assert.equal(await screen.count(), 1);
    const url = await screen.evaluate(async img => { await img.decode(); return img.src; });
    assert.equal(url, base + '/assets/apps/rainy-day-' + city + '.png');
    assert.equal(await preview.locator('[data-app-preview]').evaluate(link => link.href), url);
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Apps layout overflow');
  console.log('PASS: Apps typography, five Google Play links and four Rainy Day Run screenshots', mobile ? 'mobile FR' : 'desktop EN');
}

async function verifyMoneyAI(page, base) {
  const mobile = page.viewportSize().width < 1024;
  // Block and count accidental submissions, even if a future UI change auto-sends.
  let submissions = 0;
  await page.route('**/.netlify/functions/planner-ai*', route => {
    submissions++;
    return route.abort();
  });
  const response = await page.goto(base + '/planner/', { waitUntil: 'domcontentloaded' });
  assert.equal(response.status(), 200);
  await page.locator('.summit').evaluate(img => img.decode());
  const companion = page.locator('#account-access .mobile-companion');
  assert.match(await companion.innerText(), /More → Website planner/);
  assert.equal(await companion.locator('a').getAttribute('href'), 'https://play.google.com/store/apps/details?id=ca.accessiblefinance.mobile');
  if (!process.argv.includes('--local')) await page.locator('.planner-sign-in').waitFor();
  await page.getByLabel('Choose a fictional example').selectOption('alex');
  const tryAI = page.getByRole('button', { name: 'Try Money AI', exact: true });
  const tryDemo = page.getByRole('button', { name: 'Try the fictional demo', exact: true });
  await tryAI.waitFor();
  await tryDemo.waitFor();
  if (mobile) {
    await tryDemo.tap();
  } else {
    await tryAI.click();
    await page.waitForURL(base + '/planner/money-ai');
    const online = page.getByRole('button', { name: 'Online AI', exact: true });
    assert.equal(await online.getAttribute('aria-pressed'), 'true');
    await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
  }
  await page.waitForURL(base + '/planner/dashboard');
  const trigger = page.getByRole('button', { name: /Explain my FIRE estimate/ });
  if (mobile) await trigger.tap();
  else await trigger.click();
  const panel = page.getByRole('dialog', { name: /Money AI/ });
  assert.equal(await panel.getByRole('button', { name: 'On this device' }).getAttribute('aria-pressed'), 'true');
  const latest = panel.getByRole('region', { name: 'Latest answer' });
  assert.match(await latest.innerText(), /2050/);
  await panel.getByRole('button', { name: /retire two years earlier/ }).click();
  assert.equal(await latest.getByRole('heading').innerText(), 'Retiring at age 58 in 2052');
  assert.ok(await panel.locator('.money-page').evaluate(el =>
    el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth), 'Money AI layout overflow');
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'detached' });
  assert.ok(await trigger.evaluate(el => el === document.activeElement), 'Money AI did not restore focus');
  assert.equal(submissions, 0, 'Money AI submitted a question automatically');
  console.log('PASS: fictional Planner demo, local FIRE explanation and follow-up', mobile ? 'mobile' : 'desktop');
}

async function verifyGuestHandshake(base) {
  // A single cookie-free POST checks runtime configuration. Never return the
  // new guest cookie to the service: that second request would consume quota.
  const response = await fetch(base + '/.netlify/functions/planner-ai', {
    method: 'POST', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { Origin: base, 'Content-Type': 'application/json', 'X-Planner-Guest': '1' },
    body: JSON.stringify({ question: 'What is compound growth?' }),
  });
  assert.equal(response.status, 204, 'Money AI guest initialization failed');
  assert.ok(response.headers.get('set-cookie')?.startsWith('af_money_guest='), 'Missing guest cookie');
  console.log('PASS: Money AI guest initialization on Netlify, no metered request');
}

async function checkPage(browser, base, options, check) {
  const context = await browser.newContext({ locale: 'en-CA', serviceWorkers: 'block', ...options });
  try {
    await context.addInitScript(() => localStorage.setItem('af-wealthsimple-referral-dismissed', '1'));
    await context.route('**/*', route => new URL(route.request().url()).origin === base
      ? route.continue() : route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await check(page, base);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function run() {
  const channel = process.platform === 'win32' && process.env.PLAYWRIGHT_CHANNEL === 'msedge' ? 'msedge' : undefined;
  const browser = await chromium.launch({ channel });
  let server;
  try {
    let base = 'https://accessible-finance.com';
    if (process.argv.includes('--local')) {
      server = spawn(process.execPath, ['scripts/serve-dist.mjs', '4249'], {
        windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'],
      });
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.once('exit', () => reject(new Error('Local server stopped before it was ready')));
        server.stdout.once('data', resolve);
      });
      base = 'http://127.0.0.1:4249';
    }
    await checkPage(browser, base, { hasTouch: true, isMobile: true, viewport: { width: 414, height: 930 } }, verifyMobileRibbon);
    for (const options of [
      { viewport: { width: 1280, height: 800 } },
      { hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } },
    ]) {
      await checkPage(browser, base, options, async (page, origin) => {
        await verifyHomepages(page, origin);
        await verifyApps(page, origin);
      });
      await checkPage(browser, base, options, verifyMoneyAI);
    }
    if (!process.argv.includes('--local')) await verifyGuestHandshake(base);
    await checkPage(browser, base, {}, verify);
    console.log('PASS: 430 fictional cases, 13 jurisdictions, English and French, desktop and mobile.');
  } finally {
    if (server) server.kill();
    await browser.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
