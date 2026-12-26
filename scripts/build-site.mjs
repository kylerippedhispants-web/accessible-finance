import { copyFile, cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import typeScale from './type-scale.cjs';
import { JSDOM } from 'jsdom';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'dist');
const publishedDirectories = ['assets', 'guides', 'us'];
const publishedExtensions = new Set(['.css', '.html', '.js', '.jpg', '.jpeg', '.png', '.svg', '.txt', '.xml']);
const publicationPages = new Set([
  'about.html', 'contact.html', 'journal.html', 'start-here.html', 'topic.html',
  '404.html', 'privacy.html', 'disclaimer.html', 'editorial-policy.html',
]);
const pageStyles = new Map([
  ['index.html', '/clarity-home-editorial.css'],
  ['us/index.html', '/clarity-home-editorial.css'],
  ['apps.html', '/clarity-apps.css'],
  ['earn.html', '/clarity-rewards.css'],
  ['us/rewards.html', '/clarity-rewards.css'],
]);

// Build a navigable index from the headings so it stays in sync with policy edits.
function groupPolicyContent(body) {
  const fragment = JSDOM.fragment(body);
  const headings = fragment.querySelectorAll('section > h2');
  if (headings.length < 2) return `<div class="legal-body recovery-links">${body}</div>`;
  const doc = fragment.ownerDocument;
  const nav = doc.createElement('nav');
  nav.className = 'legal-outline';
  nav.setAttribute('aria-label', 'On this page');
  const title = doc.createElement('strong');
  title.textContent = 'On this page';
  nav.append(title);
  for (const heading of headings) {
    const name = heading.textContent.trim();
    heading.id ||= name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const link = doc.createElement('a');
    link.href = '#' + heading.id;
    link.textContent = name;
    nav.append(link);
  }
  const content = doc.createElement('div');
  content.className = 'legal-body';
  content.append(fragment);
  return `<div class="policy-layout">${nav.outerHTML}${content.outerHTML}</div>`;
}

// Keep the illustrated cover's first paint independent of stylesheet requests.
// The other public pages share the cacheable stylesheets normally.
async function inlineCoverStyles(html) {
  for (const [link] of html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/gi)) {
    const href = link.match(/href="([^"]+)"/)?.[1];
    if (!href || /^(?:https?:)?\/\//.test(href)) continue;
    const pathname = href.split('?')[0].replace(/^\//, '');
    const css = await readFile(join(root, pathname), 'utf8');
    const folder = dirname(pathname).replaceAll('\\', '/');
    const portableCss = folder === '.' ? css : css.replaceAll('url(./', `url(/${folder}/`);
    const id = link.match(/\bid="[^"]+"/)?.[0];
    html = html.replace(link, () => `<style${id ? ' ' + id : ''}>\n${portableCss}\n</style>`);
  }
  return html;
}
const searchDialog = await readFile(join(root, 'scripts/site-search.html.tmpl'), 'utf8');
// Share the actual calculator markup across editions so that form labels,
// category IDs and the keyboard controls cannot drift apart.
const home = await readFile(join(root, 'index.html'), 'utf8');
const cashExample = JSDOM.fragment(home).querySelector('#cash-flow-example')?.outerHTML;
if (!cashExample?.includes('af-continue-budget')) throw new Error('Missing homepage budget example');
const usCashExample = cashExample
  .replaceAll('Canadian dollars', 'U.S. dollars')
  .replaceAll('CAD', 'USD')
  .replace('cash-flow.html?edition=ca', '../cash-flow.html?edition=us');

// Static links and definitions also work before JavaScript loads. Keep one
// source for the glossary, the homepage preview, and the site search index.
const glossary = JSDOM.fragment(await readFile(join(root, 'glossary.html'), 'utf8')).querySelector('#glossary');
glossary.setAttribute('data-glossary-preview', '');
glossary.querySelector('.glossary-cover').remove();
const glossaryTitle = glossary.querySelector('h1');
glossaryTitle.outerHTML = glossaryTitle.outerHTML.replace('<h1 ', '<h2 ').replace('</h1>', '</h2>');
glossary.querySelector('.glossary-head .right').innerHTML = '<a class="glossary-all" href="glossary.html">Browse the full glossary →</a>';
glossary.querySelector('#glossTerms').classList.add('is-preview');
for (const item of glossary.querySelectorAll('.term-item:not([data-preview])')) item.hidden = true;
for (const group of glossary.querySelectorAll('.glossary-group')) group.hidden = !group.querySelector('[data-preview]');
if (glossary.querySelectorAll('.term-item[data-preview]').length !== 6) throw new Error('Expected six featured glossary definitions');
const searchIndex = [
  ['Find a learning path', 'start-here.html', 'Start here', 'beginner budgeting investing retirement emergency fund'],
  ['Cash-flow planner', 'cash-flow.html?edition=ca', 'Tool · Canada', 'cashflow budget income expenses savings spending'],
  ['Cash-flow planner', 'cash-flow.html?edition=us', 'Tool · US', 'cashflow budget income expenses savings spending'],
  ['Accessible Finance Planner', 'planner/', 'Planner · Canada', 'financial independence retirement scenarios saving'],
  ['Canadian income tax estimate', 'tax-calculator.html', 'Tool · Canada', 'salary province RRSP TFSA'],
  ['U.S. income tax estimate', 'us/tax-calculator.html', 'Tool · US', 'salary federal state tax'],
  ['Canadian FIRE Calculator', 'fire.html#fire-calculator', 'Tool · Canada', 'planner planificateur calculatrice financial independence early retirement'],
  ['U.S. FIRE Calculator', 'us/fire.html#fire-planner', 'Tool · US', 'planner planificateur calculatrice financial independence early retirement'],
  ['Wealth rank', 'wealth-rank.html', 'Tool · Canada', 'net worth assets debts percentile'],
  ['U.S. account guide', 'us/accounts.html', 'Guide · US', '401k IRA Roth HSA'],
  ['Financial glossary', 'glossary.html', 'Reference', 'definitions terminology financial words'],
  ['Newsletter articles', 'journal.html', 'Dispatch', 'publication'],
  ['Contact and corrections', 'contact.html', 'Publisher', 'contact email correction'],
  ['About Accessible Finance', 'about.html', 'Publisher', 'purpose mission approach'],
  ['Editorial standards', 'editorial-policy.html', 'Publisher', 'sources evidence advertising accuracy'],
  ['Website privacy policy', 'privacy.html', 'Publisher', 'data storage cookies planner'],
  ['Financial disclaimer', 'disclaimer.html', 'Publisher', 'education information risks'],
  ['Apps by Accessible Finance', 'apps.html', 'Apps', 'app directory mobile phone watch games Wear OS'],
  ['Accessible Money', 'apps.html#accessible-money', 'App', 'mobile personal finance'],
  ['Stock Tracker', 'apps.html#stock-tracker', 'App', 'stock market watchlist alerts Wear OS montre bourse actions'],
  ['Finance Dashboard', 'apps.html#finance-dashboard', 'App', 'watch face Wear OS'],
  ['Tidepost', 'apps.html#tidepost', 'App', 'focus timer'],
  ['Money Run', 'apps.html#moneyrun', 'App', 'moneyrun Android runner game jeu course'],
  ['Rainy Day Run', 'apps.html#rainy-day-run', 'Game preview', 'rainydayrun courier rooftop Toronto Montréal Vancouver New York emergency fund jeu course aperçu'],
].map(([title, path, section, keywords]) => ({ title, path, section, keywords }));

await writeFile(join(root, 'type-scale.css'), typeScale.createTypeStylesheet());

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

for (const entry of await readdir(root, { withFileTypes: true })) {
  if (entry.isDirectory() && publishedDirectories.includes(entry.name)) {
    await cp(join(root, entry.name), join(output, entry.name), { recursive: true });
    continue;
  }

  if (entry.isFile() && publishedExtensions.has(extname(entry.name).toLowerCase())) {
    await copyFile(join(root, entry.name), join(output, entry.name));
  }
}

// Apply the shared styles at build time so pre-rendered guides keep their URLs,
// content, and metadata without carrying a second copy of the design.
for (const entry of await readdir(output, { withFileTypes: true, recursive: true })) {
  if (!entry.isFile() || extname(entry.name) !== '.html') continue;
  const file = join(entry.parentPath, entry.name);
  const page = relative(output, file).replaceAll('\\', '/');
  const source = await readFile(file, 'utf8');
  // App notices remain standalone, without advertising, widgets or site scripts.
  if (page.endsWith('-privacy.html') || page.startsWith('tidepost-')) {
    const standalone = source.replace('</head>', '<link rel="stylesheet" href="/assets/fonts/field-guide-7e4d635cc239.css">\n<link rel="stylesheet" href="/app-notices.css">\n</head>');
    await writeFile(file, standalone);
    continue;
  }
  const guide = page.startsWith('guides/') || page === 'us/accounts.html';
  const editorial = guide || page === 'article.html' || page === 'articles.html';
  if (page === 'index.html') {
    for (const term of glossary.querySelectorAll('#glossTerms .term-item')) {
      const title = term.querySelector('.term-word').textContent.trim();
      if (!term.id) throw new Error(`Missing glossary anchor for ${title}`);
      searchIndex.push({
        title,
        path: `glossary.html#${term.id}`,
        section: 'Glossary definition',
        keywords: term.querySelector('.term-def').textContent.trim(),
      });
    }
  }
  if (page.startsWith('guides/')) {
    const metadata = source.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    const article = JSON.parse(metadata[1])['@graph'].find(item => item['@type'] === 'Article');
    searchIndex.push({ title: article.headline, path: page, section: article.articleSection, keywords: article.description });
  }
  const templateStyle = editorial ? '/clarity-editorial.css'
    : publicationPages.has(page) ? '/publication.css' : pageStyles.get(page);
  const readerAssets = guide
    ? '<link rel="stylesheet" href="/guide-reader.css">\n<script src="/guide-reader.js" defer></script>\n'
    : '';
  const learningAssets = guide || ['index.html', 'us/index.html', 'articles.html', 'start-here.html',
    'fire.html', 'us/fire.html', 'tax-calculator.html', 'us/tax-calculator.html', 'cash-flow.html', 'wealth-rank.html'].includes(page)
    ? '<link rel="stylesheet" href="/reading-library.css">\n<script src="/reading-library.js" defer></script>\n'
    : '';
  const usCover = page === 'us/index.html' ? '<link rel="stylesheet" href="/us/home.css">\n' : '';
  const worksheet = (page === 'index.html' || page === 'us/index.html')
    ? '<link rel="stylesheet" href="/cover-budget.css">\n' : '';
  const readingDesign = editorial ? '<link rel="stylesheet" href="/reading-design.css">\n' : '';
  if (page === 'index.html' && !source.includes('<!-- HOME_GLOSSARY -->')) throw new Error('Missing glossary slot');
  if (usCover && !source.includes('<!-- US_CASH_FLOW -->')) throw new Error('Missing U.S. budget slot');
  const designed = source
    .replace('<!-- HOME_GLOSSARY -->', () => glossary.outerHTML)
    .replace('<!-- US_CASH_FLOW -->', () => usCashExample)
    .replace('href="#main-content">Skip to content</a>', 'href="#main-content">Skip to main content</a>')
    // The legal templates place their title above the body. Keep both in
    // the same main landmark so the shared skip link includes the title.
    .replace('<header class="legal-hero" id="main-content" tabindex="-1">', '<main class="legal-page" id="main-content" tabindex="-1">\n<header class="legal-hero">')
    .replace(/<main class="legal-body">([\s\S]*?)<\/main>/, (_, body) => groupPolicyContent(body) + '\n</main>')
    .replaceAll('href="#newsletter"', source.includes('id="newsletter"')
      ? 'href="#newsletter"' : 'href="https://accessiblefinance.substack.com/subscribe"')
    .replace('/assets/fonts/fonts-00b70c3ea8c7.css', '/assets/fonts/field-guide-7e4d635cc239.css')
    // Apply the layout shared with site-shell.js before the first paint.
    .replace(/<html\b[^>]*>/i, (tag) => tag.replace(/>$/, ` class="af-clarity ${page.startsWith('us/') ? 'site-us' : 'site-ca'}">`))
    .replace(/<link\b[^>]*rel="preload"[^>]*href="[^"]*literata[^"]*"[^>]*>/gi,
      '<link rel="preload" href="/assets/fonts/inter-normal-latin.3100e775e861.woff2" as="font" type="font/woff2" crossorigin>')
    .replace('</body>', searchDialog + '\n</body>')
    .replace('</head>', `<link rel="stylesheet" href="/clarity.css">
${templateStyle ? `<link rel="stylesheet" href="${templateStyle}">\n` : ''}${usCover}${readerAssets}${learningAssets}${readingDesign}${worksheet}</head>`);
  await writeFile(file, page === 'index.html' ? await inlineCoverStyles(designed) : designed);
}
await writeFile(join(output, 'site-search.json'), JSON.stringify(searchIndex));

process.stdout.write('Built the static site and applied shared styles without changing its URLs.\n');
