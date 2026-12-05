import { copyFile, cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import typeScale from './type-scale.cjs';
import { JSDOM } from 'jsdom';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'dist');
const publishedDirectories = ['assets', 'guides', 'us'];
const publishedExtensions = new Set(['.css', '.html', '.js', '.jpg', '.jpeg', '.png', '.svg', '.txt', '.xml']);
const editorialPages = new Set([
  'about.html', 'article.html', 'articles.html', 'contact.html', 'journal.html',
  'start-here.html', 'topic.html', 'us/accounts.html',
]);
const pageStyles = new Map([
  ['index.html', '/clarity-home-editorial.css'],
  ['apps.html', '/clarity-apps.css'],
  ['earn.html', '/clarity-rewards.css'],
  ['us/rewards.html', '/clarity-rewards.css'],
]);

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
const searchIndex = [
  ['Find a learning path', 'start-here.html', 'Start here', 'beginner budgeting investing retirement emergency fund'],
  ['Cash-flow planner', 'cash-flow.html?edition=ca', 'Tool · Canada', 'cashflow budget income expenses savings spending'],
  ['Cash-flow planner', 'cash-flow.html?edition=us', 'Tool · US', 'cashflow budget income expenses savings spending'],
  ['Financial independence planner', 'planner/', 'Planner · Canada', 'FIRE retirement scenarios saving'],
  ['Canadian income tax estimate', 'tax-calculator.html', 'Tool · Canada', 'salary province RRSP TFSA'],
  ['U.S. income tax estimate', 'us/tax-calculator.html', 'Tool · US', 'salary federal state tax'],
  ['Canadian FIRE calculator', 'fire.html#fire-calculator', 'Tool · Canada', 'financial independence early retirement'],
  ['U.S. FIRE calculator', 'us/fire.html#fire-planner', 'Tool · US', 'financial independence early retirement'],
  ['Wealth rank', 'wealth-rank.html', 'Tool · Canada', 'net worth assets debts percentile'],
  ['U.S. account guide', 'us/accounts.html', 'Guide · US', '401k IRA Roth HSA'],
  ['Financial glossary', 'index.html#glossary', 'Reference', 'definitions terminology financial words'],
  ['Newsletter articles', 'journal.html', 'Dispatch', 'publication'],
  ['Contact and corrections', 'contact.html', 'Publisher', 'contact email correction'],
  ['About Accessible Finance', 'about.html', 'Publisher', 'purpose mission approach'],
  ['Editorial standards', 'editorial-policy.html', 'Publisher', 'sources evidence advertising accuracy'],
  ['Website privacy policy', 'privacy.html', 'Publisher', 'data storage cookies planner'],
  ['Financial disclaimer', 'disclaimer.html', 'Publisher', 'education information risks'],
  ['Apps by Accessible Finance', 'apps.html', 'Apps', 'app directory mobile phone watch games Wear OS'],
  ['Accessible Money', 'apps.html#accessible-money', 'App', 'mobile personal finance'],
  ['Stock Tracker', 'apps.html#stock-tracker', 'App', 'stock market watchlist Wear OS'],
  ['Finance Dashboard', 'apps.html#finance-dashboard', 'App', 'watch face Wear OS'],
  ['Tidepost', 'apps.html#tidepost', 'App', 'focus timer'],
  ['MoneyRun', 'apps.html#moneyrun', 'App', 'runner game'],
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
  if (['accessible-money-privacy.html', 'stock-tracker-privacy.html', 'finance-dashboard-privacy.html', 'moneyrun-privacy.html'].includes(page) || page.startsWith('tidepost-')) continue;
  const editorial = editorialPages.has(page) || page.startsWith('guides/');
  const source = await readFile(file, 'utf8');
  if (page === 'index.html') {
    for (const term of JSDOM.fragment(source).querySelectorAll('#glossTerms .term-item')) {
      const title = term.querySelector('.term-word').textContent.trim();
      if (!term.id) throw new Error(`Missing glossary anchor for ${title}`);
      searchIndex.push({
        title,
        path: `index.html#${term.id}`,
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
  const templateStyle = editorial ? '/clarity-editorial.css' : pageStyles.get(page);
  const designed = source
    .replaceAll('href="#newsletter"', source.includes('id="newsletter"')
      ? 'href="#newsletter"' : 'href="https://accessiblefinance.substack.com/subscribe"')
    .replace('/assets/fonts/fonts-00b70c3ea8c7.css', '/assets/fonts/field-guide-7e4d635cc239.css')
    // Apply the layout shared with site-shell.js before the first paint.
    .replace(/<html\b[^>]*>/i, (tag) => tag.replace(/>$/, ` class="af-clarity ${page.startsWith('us/') ? 'site-us' : 'site-ca'}">`))
    .replace(/<link\b[^>]*rel="preload"[^>]*href="[^"]*literata[^"]*"[^>]*>/gi,
      '<link rel="preload" href="/assets/fonts/inter-normal-latin.3100e775e861.woff2" as="font" type="font/woff2" crossorigin>')
    .replace('</body>', searchDialog + '\n</body>')
    .replace('</head>', `<link rel="stylesheet" href="/clarity.css">
${templateStyle ? `<link rel="stylesheet" href="${templateStyle}">\n` : ''}</head>`);
  await writeFile(file, page === 'index.html' ? await inlineCoverStyles(designed) : designed);
}
await writeFile(join(output, 'site-search.json'), JSON.stringify(searchIndex));

process.stdout.write('Built the static site and applied shared styles without changing its URLs.\n');
