import './site-french.js';

// Pages with complete local copy do not need the external translation widget.
const localPages = new Set([
  '/', '/us', '/about', '/articles', '/tax-calculator', '/us/accounts', '/glossary',
  '/start-here', '/cash-flow', '/fire', '/us/fire', '/earn', '/us/rewards', '/apps',
  '/guides/registered-accounts', '/guides/cpp-explained',
  '/guides/tfsa-vs-rrsp', '/guides/tfsa-explained', '/guides/rrsp-explained', '/guides/fhsa-explained',
]);
const path = location.pathname.replace(/\.html$/, '').replace(/\/(?:index)?$/, '') || '/';
const guide = /^\/guides\/[a-z0-9-]+$/.test(path) && document.querySelector('.article-body');
if (guide && !localPages.has(path)) await import(`./guides/fr/${path.slice(8)}.js`);
if (path === '/us') await import('./site-french-us-home.js');
if (path === '/apps') await import('./site-french-apps.js');
if (path === '/earn' || path === '/us/rewards') await import('./site-french-offers.js');
if (path === '/cash-flow') await import('./site-french-cash.js');
if (path === '/start-here') await import('./site-french-start.js');
if (path === '/fire') await import('./site-french-fire.js');
if (path === '/us/fire') await import('./us/fire-fr.js');
export const local = Boolean(guide) || localPages.has(path);
const dictionary = window.afFrench;
const terms = /\b(?:Accessible Finance|FHSA|TFSA|RRSP|RESP|RDSP|RRIF|DTC|CPP|QPP|OAS|CRA|ETF|GIC|MER)s?\b/g;
const excluded = 'script, style, noscript, code, textarea, svg, #wealthsimple-referral, #google_translate_element, .skiptranslate, .language-feedback';
const localeControls = '.language-switcher, .mobile-language, .region-switcher, .mobile-region';
const attributes = ['aria-label', 'placeholder', 'alt', 'title', 'data-label'];
const undo = [];

function term(value) {
  return dictionary[value.replace(/s$/, '')] ?? value;
}

export function translate(text) {
  return Object.hasOwn(dictionary, text) ? dictionary[text] : text.replace(terms, term);
}

function lookup(text, element) {
  const key = text.trim().replace(/\s+/g, ' ');
  // Format the original U.S. limits without duplicating the amounts in the dictionary.
  if (path === '/us/accounts' && element.matches('.limit-card strong') && /^\$[\d,]+$/.test(key)) {
    return Number(key.slice(1).replaceAll(',', '')).toLocaleString('fr-CA', {
      style: 'currency', currency: 'USD', maximumFractionDigits: 0,
    });
  }
  if (!Object.hasOwn(dictionary, key)) return;
  // These small fragments are split by inline emphasis in the original markup.
  if (key === 'for' && element.matches('.page-hero h1 em')) return 'chaque compte';
  if (key === 'Learn' && element.matches('#investing-title')) return 'Apprendre';
  if (key === 'Income tax' && element.matches('.tax-hero h1')) return 'Calculatrice';
  if (key === 'calculator.' && element.matches('.tax-hero h1 em')) return 'd’impôt sur le revenu.';
  if (!local && ['for', 'with', 'first', 'growth', 'later'].includes(key)) return;
  return dictionary[key];
}

// Protect only the translated phrases in prose that still uses the widget.
// Replacing a text node never replaces a link, input, listener, or user value.
function protectedText(original) {
  const span = document.createElement('span');
  span.className = 'notranslate';
  span.translate = false;
  span.lang = 'fr-CA';
  span.textContent = original;
  return span;
}

function translateText(node) {
  const parent = node.parentElement;
  const source = node.data;
  const translation = lookup(source, parent);
  const locked = parent.closest('[translate="no"], .notranslate');
  if (local || locked || parent.matches('option, title')) {
    const translated = translation === undefined ? source.replace(terms, term)
      : source.replace(source.trim(), () => translation);
    if (translated !== source) {
      node.data = translated;
      undo.push(() => { if (node.data === translated) node.data = source; });
    }
    return;
  }
  if (translation !== undefined) {
    const span = protectedText(source.replace(source.trim(), () => translation));
    node.replaceWith(span);
    undo.push(() => span.replaceWith(node));
    return;
  }
  // Protect the name or acronym without locking its surrounding prose.
  let start = 0;
  const pieces = [];
  for (const match of source.matchAll(terms)) {
    pieces.push(source.slice(start, match.index));
    const span = protectedText(term(match[0]));
    pieces.push(span);
    undo.push(() => span.replaceWith(match[0]));
    start = match.index + match[0].length;
  }
  if (pieces.length) node.replaceWith(...pieces, source.slice(start));
}

export function apply() {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node.nodeType === Node.TEXT_NODE) return node.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      if (node.matches(excluded) || (node.matches('[translate="no"], .notranslate') && !node.matches(localeControls))) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const texts = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) {
      texts.push(node);
      continue;
    }
    for (const attr of attributes) {
      const before = node.getAttribute(attr);
      if (!before) continue;
      const after = lookup(before, node) ?? before.replace(terms, term);
      if (before === after) continue;
      node.setAttribute(attr, after);
      undo.push(() => { if (node.getAttribute(attr) === after) node.setAttribute(attr, before); });
    }
  }
  const title = document.querySelector('title')?.firstChild;
  if (title) texts.push(title);
  for (const node of texts) translateText(node);

  // The guide graphics contain English text. Use the equivalent localized
  // definition list so readers can also resize the example and its values.
  const picture = local && document.querySelector('.guide-visual picture');
  const details = document.querySelector('.guide-visual + .visual-values');
  const values = details?.querySelector('dl');
  if (picture && values) {
    picture.replaceWith(values);
    details.hidden = true;
    undo.push(() => {
      values.replaceWith(picture);
      details.append(values);
      details.hidden = false;
    });
  }
}

export function restore() {
  for (const reset of undo) reset();
  undo.length = 0;
}
