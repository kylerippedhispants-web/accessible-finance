(() => {
  'use strict';

  const main = document.querySelector('main');
  if (!main) return;
  // Only identifiers from the site's own templates and catalogue belong in storage.
  const key = 'accessibleFinanceLearningV1';
  const path = new URL(document.querySelector('link[rel="canonical"]')?.href || location.href).pathname;
  const guide = main.querySelector('.guide-tools');
  const library = main.querySelector('.library-masthead + .filters-wrap');
  const paths = main.querySelector('.learning-masthead');
  const cover = main.querySelector('.af-cover-index');
  const us = window.afEdition === 'us';
  const tools = {
    '/cash-flow.html?edition=ca': ['Cash flow (CA)', 'Flux de trésorerie (CA)'],
    '/cash-flow.html?edition=us': ['Cash flow (US)', 'Flux de trésorerie (É.-U.)'],
    '/fire.html': ['FIRE Calculator (CA)', 'Calculatrice FIRE (CA)'],
    '/us/fire.html': ['FIRE Calculator (US)', 'Calculatrice FIRE (É.-U.)'],
    '/tax-calculator.html': ['Income tax (CA)', 'Impôt sur le revenu (CA)'],
    '/us/tax-calculator.html': ['Income tax (US)', 'Impôt sur le revenu (É.-U.)'],
    '/wealth-rank.html': ['Wealth rank (CA)', 'Patrimoine (CA)'],
  };
  const edition = us ? 'us' : 'ca';
  const tool = path === '/cash-flow.html' ? path + '?edition=' + edition : path;
  const calculator = Object.hasOwn(tools, tool);
  if (!guide && !library && !paths && !cover && !calculator) return;

  let french = document.documentElement.dataset.translationTarget === 'fr';
  const t = (en, fr) => french ? fr : en;
  const stepNames = {
    spending: ['Spending', 'Dépenses'],
    'unexpected-costs': ['Unexpected costs', 'Imprévus'],
    investing: ['Investing', 'Placements'],
    'retirement-accounts': ['Retirement accounts', 'Comptes de retraite'],
  };
  const steps = Object.keys(stepNames).flatMap(id => [1, 2, 3].map(number => id + '-' + number));
  const sections = ['why-it-matters', 'how-it-works', 'worked-example', 'build-your-plan', 'more-detail', 'sources',
    'compare-title', 'limits-title', '401k', 'traditional-ira', 'roth-ira', 'hsa', 'taxable-brokerage'];
  const isGuide = value => typeof value === 'string' && /^\/(?:guides\/[a-z0-9-]+|us\/accounts)\.html$/.test(value);
  const unique = (list, accept) => Array.isArray(list) ? [...new Set(list.filter(accept))] : [];

  function read() {
    let data;
    try { data = JSON.parse(localStorage.getItem(key)); } catch { /* Use in-page defaults. */ }
    const history = data?.history === true;
    const tracking = data?.tracking === true;
    return {
      history,
      tracking,
      saved: unique(data?.saved, isGuide),
      recent: history ? unique(data?.recent, item => typeof item === 'string' && Object.hasOwn(tools, item)).slice(0, 3) : [],
      done: tracking ? unique(data?.done, item => steps.includes(item)) : [],
      last: history && isGuide(data?.last) ? data.last : '',
      section: history && sections.includes(data?.section) ? data.section : '',
    };
  }
  let state = read();
  let temporary = false;
  const active = () => state.history || state.tracking || state.saved.length > 0;
  function write() {
    try {
      if (active()) localStorage.setItem(key, JSON.stringify(state));
      else localStorage.removeItem(key);
      temporary = false;
    } catch { temporary = true; }
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }
  function link(href, label) {
    const node = element('a', '', label);
    const url = new URL(href, location.href);
    // A recent calculator keeps the edition in which it was used.
    if (us && !url.searchParams.has('edition')) window.afEditionUrl(url, edition);
    node.href = url.pathname + url.search + url.hash;
    return node;
  }
  function local(node) {
    node.translate = false;
    node.classList.add('notranslate');
    return node;
  }

  // The catalogue supplies approved destinations and display titles. No visited
  // URL, query text, custom label, or calculator entry is sent to this request.
  const titles = new Map([['/us/accounts.html', 'U.S. account guide']]);
  if (guide && isGuide(path)) titles.set(path, document.title);
  let requested = false;
  function resolveTitles() {
    if (requested || ![...state.saved, state.last].some(id => id && !titles.has(id))) return;
    requested = true;
    fetch('/site-search.json').then(response => response.json()).then(entries => {
      for (const item of entries) {
        const id = '/' + item.path;
        if (isGuide(id)) titles.set(id, item.title);
      }
      render();
    }).catch(() => { requested = false; });
  }
  const title = id => french ? window.afFrench?.[titles.get(id)] || titles.get(id) : titles.get(id);

  // Rotate on Mondays without a scheduler, account or history entry.
  const concepts = us ? [
    ['401k', 'Employer matching', 'Cotisations de contrepartie'],
    ['roth-ira', 'Roth IRA withdrawals', 'Retraits du Roth IRA'],
    ['hsa', 'Health savings accounts', 'Comptes d’épargne-santé'],
    ['traditional-ira', 'Traditional IRAs', 'Les IRA traditionnels'],
    ['taxable-brokerage', 'Taxable accounts', 'Comptes imposables'],
  ] : [
    ['compound-interest', 'Compound interest', 'Intérêts composés'],
    ['diversification', 'Diversification', 'Diversification'],
    ['inflation-and-cash', 'Purchasing power', 'Pouvoir d’achat'],
    ['asset-allocation', 'Asset allocation', 'Répartition de l’actif'],
    ['investment-fees', 'Investment fees', 'Frais de placement'],
    ['automatic-contributions', 'Automatic transfers', 'Virements automatiques'],
    ['what-risk-means', 'Investment risk', 'Risque de placement'],
    ['rebalancing', 'Rebalancing', 'Rééquilibrage'],
  ];
  const week = Math.floor((Date.now() - Date.UTC(1970, 0, 5)) / 604800000);
  const [slug, englishConcept, frenchConcept] = concepts[week % concepts.length];
  const feature = local(element('div', 'af-weekly'));
  const concept = link(us ? '/us/accounts.html#' + slug : '/guides/' + slug + '.html');
  const intro = element('strong');
  feature.append(intro, concept);
  if (library) library.prepend(feature);
  else if (us) main.querySelector('#guides .us-featured-grid')?.before(feature);
  else main.querySelector('#articles .articles-grid')?.before(feature);

  const bar = local(element('div', 'af-learning'));
  const details = element('details');
  const summary = element('summary');
  const panel = element('div', 'af-learning-panel');
  const rememberLabel = element('label');
  const remember = element('input');
  remember.type = 'checkbox';
  const rememberText = element('span');
  rememberLabel.append(remember, rememberText);
  const note = element('p');
  const items = element('div', 'af-learning-items');
  const clear = element('button');
  clear.type = 'button';
  const message = element('span', 'af-learning-status');
  message.setAttribute('role', 'status');
  panel.append(rememberLabel, note, items, clear);
  details.append(summary, panel);
  const shortcut = element('div', 'af-learning-shortcut');
  bar.append(details, shortcut, message);
  details.addEventListener('keydown', event => {
    if (event.key === 'Escape' && details.open) {
      details.open = false;
      summary.focus();
    }
  });

  const save = local(element('button', 'af-save-guide'));
  save.type = 'button';
  if (guide) {
    guide.querySelector('.reader-toggle').before(save);
    main.querySelector('.article-meta, .page-hero .lead').after(bar);
  } else if (library) library.prepend(bar);
  else if (paths) paths.after(bar);
  else if (cover) cover.after(bar);
  else if (calculator) main.firstElementChild.after(bar);

  const trackingLabel = element('label', 'af-track-steps');
  const tracking = element('input');
  tracking.type = 'checkbox';
  const trackingText = element('span');
  trackingLabel.append(tracking, trackingText);
  const stepControls = [];
  if (paths) {
    details.after(trackingLabel);
    for (const section of main.querySelectorAll('.learning-path')) {
      if (!Object.hasOwn(stepNames, section.id)) continue;
      const count = local(element('span', 'af-path-count'));
      section.querySelector('.eyebrow').after(count);
      section.querySelectorAll('ol > li').forEach((item, index) => {
        const id = section.id + '-' + (index + 1);
        if (!steps.includes(id)) return;
        const label = local(element('label', 'af-path-check'));
        const checkbox = element('input');
        checkbox.type = 'checkbox';
        const text = element('span');
        label.append(checkbox, text);
        item.append(label);
        stepControls.push({ label, checkbox, text, count, id, path: section.id, number: index + 1 });
        checkbox.addEventListener('change', () => {
          state.done = state.done.filter(value => value !== id);
          if (checkbox.checked) state.done.push(id);
          commit();
        });
      });
    }
  }

  function renderLinks() {
    const groups = [];
    function list(label, links) {
      if (!links.length) return;
      const group = element('div');
      group.append(element('strong', '', label), ...links);
      groups.push(group);
    }
    const last = state.last;
    const resume = titles.has(last) && (!guide || path !== last || state.section);
    const href = last + (state.section ? '#' + state.section : '');
    const prefix = t('Continue reading', 'Reprendre la lecture');
    shortcut.replaceChildren();
    if (cover && resume) shortcut.append(link(href, prefix + ' · ' + title(last)));
    else if (resume) list(prefix, [link(href, title(last))]);
    list(t('Saved guides', 'Guides enregistrés'), state.saved.filter(id => titles.has(id)).map(id => link(id, title(id))));
    list(t('Recent calculators', 'Calculatrices récentes'), state.recent.map(id => link(id, t(...tools[id]))));
    const progress = [];
    for (const [id, names] of Object.entries(stepNames)) {
      const done = state.done.filter(value => value.startsWith(id + '-')).length;
      if (done) progress.push(link('/start-here.html#' + id, t(...names) + ' · ' + done + '/3'));
    }
    list(t('Learning paths', 'Parcours'), progress);
    items.replaceChildren(...groups);
  }

  function render() {
    const lang = french ? 'fr-CA' : 'en';
    for (const node of [bar, save, feature]) node.lang = lang;
    intro.textContent = t('Concept of the week', 'Notion de la semaine');
    concept.textContent = t(englishConcept, frenchConcept);
    bar.hidden = !!cover && !active();
    const saved = state.saved.includes(path);
    save.setAttribute('aria-pressed', String(saved));
    save.textContent = saved ? t('Saved', 'Enregistré') : t('Save guide', 'Enregistrer');
    summary.textContent = t('My learning', 'Mon apprentissage') + (state.saved.length ? ' (' + state.saved.length + ')' : '');
    remember.checked = state.history;
    rememberText.textContent = t('Remember my place and recent calculators', 'Mémoriser ma lecture et mes calculatrices récentes');
    note.textContent = t('Saved in this browser only. Turning this off clears your history. Your bookmarks and checked steps stay saved.',
      'Ces données restent dans ce navigateur. En désactivant cette option, vous effacez votre historique. Vos favoris et les étapes cochées restent enregistrés.');
    clear.textContent = t('Clear learning data', 'Effacer mes données d’apprentissage');
    clear.hidden = !active();
    tracking.checked = state.tracking;
    trackingText.textContent = t('Track steps on this device', 'Suivre les étapes sur cet appareil');
    for (const step of stepControls) {
      const count = state.done.filter(id => id.startsWith(step.path + '-')).length;
      step.label.hidden = step.count.hidden = !state.tracking;
      step.checkbox.checked = state.done.includes(step.id);
      step.count.textContent = t(count + ' of 3 complete', count + ' sur 3 terminées');
      step.text.textContent = t('Step ' + step.number + ' complete', 'Étape ' + step.number + ' terminée');
      step.checkbox.setAttribute('aria-label', step.text.textContent + ' · ' + t(...stepNames[step.path]));
      step.label.lang = step.count.lang = lang;
    }
    message.textContent = temporary ? t('Storage unavailable. Changes apply only on this page.', 'Stockage indisponible. Les changements ne s’appliquent qu’à cette page.') : '';
    renderLinks();
    resolveTitles();
  }

  function commit() {
    write();
    render();
  }
  save.addEventListener('click', () => {
    if (state.saved.includes(path)) state.saved = state.saved.filter(id => id !== path);
    else if (isGuide(path)) state.saved.unshift(path);
    commit();
  });
  tracking.addEventListener('change', () => {
    if (!tracking.checked && state.done.length && !confirm(t('Clear your checked steps?', 'Effacer les étapes cochées?'))) {
      tracking.checked = true;
      return;
    }
    state.tracking = tracking.checked;
    if (!state.tracking) state.done = [];
    commit();
  });
  clear.addEventListener('click', () => {
    if (!confirm(t('Remove your bookmarks, checked steps and history from this browser?', 'Effacer vos favoris, vos étapes cochées et votre historique de ce navigateur?'))) return;
    state = {};
    try {
      localStorage.removeItem(key);
      state = read();
    } catch { state = { saved: [], recent: [], done: [] }; }
    render();
    if (bar.hidden) main.focus({ preventScroll: true });
    else summary.focus();
  });

  function visit() {
    if (!state.history) return;
    if (guide && isGuide(path) && state.last !== path) {
      state.last = path;
      state.section = '';
      write();
    }
    if (calculator && state.recent[0] !== tool) {
      state.recent = [tool, ...state.recent.filter(item => item !== tool)].slice(0, 3);
      write();
    }
  }
  remember.addEventListener('change', () => {
    state.history = remember.checked;
    if (!state.history) {
      state.last = state.section = '';
      state.recent = [];
    } else visit();
    commit();
  });

  if (guide) {
    const anchors = Array.from(main.querySelectorAll('.article-body h2[id], .account-detail-section[id], #compare-title, #limits-title'));
    let frame;
    function recordSection() {
      frame = null;
      if (!state.history || state.last !== path) return;
      const line = Math.max(110, document.documentElement.clientHeight * .22);
      const target = anchors.filter(node => node.getBoundingClientRect().top <= line).at(-1);
      if (!target || state.section === target.id || !sections.includes(target.id)) return;
      state.section = target.id;
      write();
    }
    window.addEventListener('scroll', () => {
      if (state.history && !frame) frame = requestAnimationFrame(recordSection);
    }, { passive: true });
    window.addEventListener('pagehide', recordSection);
    details.addEventListener('toggle', () => { if (details.open) renderLinks(); });
  }

  document.addEventListener('af:languagechange', event => {
    french = event.detail.language === 'fr';
    render();
  });
  function sync() {
    state = read();
    render();
  }
  window.addEventListener('pageshow', event => { if (event.persisted) sync(); });
  window.addEventListener('storage', event => { if (event.key === key || event.key === null) sync(); });
  visit();
  render();
})();
