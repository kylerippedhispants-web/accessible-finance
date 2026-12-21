(function () {
  'use strict';

  const isUsSite = /\/us(?:\/|$)/.test(window.location.pathname.replace(/\\/g, '/'));
  document.documentElement.classList.add(isUsSite ? 'site-us' : 'site-ca');

  const polishStyles = document.createElement('link');
  const shellSource = document.currentScript?.src || window.location.href;
  polishStyles.id = 'site-polish-styles';
  polishStyles.rel = 'stylesheet';
  polishStyles.href = new URL('site-polish.css?v=20261026', shellSource).href;
  if (!document.getElementById(polishStyles.id)) document.head.appendChild(polishStyles);

  const focusableSelector = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    'summary',
    'iframe',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',');

  function usesUsEdition() {
    return window.afEdition === 'us';
  }

  function publicLinkUrl(path, us) {
    const url = new URL(path, shellSource);
    return window.afEditionUrl(url, us ? 'us' : 'ca').href;
  }

  function initializeSimpleNavigation() {
    const us = usesUsEdition();
    const root = (path) => publicLinkUrl(path, us);
    const plannerLabel = us ? 'FIRE Calculator' : 'Planner';
    const plannerPath = us ? 'us/fire.html#fire-planner' : 'planner/';
    const offersPath = us ? 'us/rewards.html' : 'earn.html';
    const groups = [
      ['Learn', us
        ? [['U.S. account guide', 'us/accounts.html'], ['FIRE explained', 'us/fire.html'], ['Glossary', 'glossary.html'], ['Newsletter articles', 'journal.html']]
        : [['Start with the basics', 'start-here.html'], ['All guides', 'articles.html'], ['Glossary', 'glossary.html'], ['Newsletter articles', 'journal.html']]],
      ['Tools', us
        ? [['U.S. tax estimate', 'us/tax-calculator.html'], ['Cash flow', 'cash-flow.html?edition=us']]
        : [['Canadian tax estimate', 'tax-calculator.html'], ['Cash flow', 'cash-flow.html?edition=ca'], ['FIRE Calculator', 'fire.html#fire-calculator'], ['Wealth context', 'wealth-rank.html']]],
    ];
    const normalize = (url) => new URL(url, location.href).pathname.replace(/\.html$/, '').replace(/\/index$/, '/');
    function makeLink(label, path) {
      const link = document.createElement('a');
      link.textContent = label;
      link.href = root(path);
      if (path === plannerPath) link.setAttribute('data-planner-link', '');
      if (path === offersPath) link.dataset.regionRewards = '';
      if (normalize(link.href) === normalize(location.href) && !link.hash) link.setAttribute('aria-current', 'page');
      return link;
    }
    function fill(container, mobile) {
      if (!container) return;
      Array.from(container.children).forEach((child) => {
        if (!mobile || (child.tagName === 'A' && !child.hasAttribute('data-open-newsletter'))) child.remove();
      });
      const fragment = document.createDocumentFragment();
      groups.forEach(([label, links]) => {
        const details = document.createElement('details');
        details.className = 'nav-group';
        const summary = document.createElement('summary');
        summary.textContent = label;
        const list = document.createElement('div');
        list.className = 'nav-group-links';
        links.forEach(([text, path]) => list.appendChild(makeLink(text, path)));
        details.classList.toggle('has-current-page', Boolean(list.querySelector('[aria-current="page"]')));
        details.append(summary, list);
        details.addEventListener('toggle', () => {
          if (details.open) container.querySelectorAll('.nav-group[open]').forEach((other) => {
            if (other !== details) other.open = false;
          });
        });
        details.addEventListener('keydown', (event) => {
          if (event.key === 'Escape' && details.open) {
            event.preventDefault();
            event.stopPropagation();
            details.open = false;
            summary.focus();
          }
        });
        details.addEventListener('focusout', () => {
          window.setTimeout(() => {
            if (!mobile && !details.contains(document.activeElement)) details.open = false;
          }, 0);
        });
        fragment.appendChild(details);
      });
      fragment.append(
        makeLink(plannerLabel, plannerPath),
        makeLink('Apps', 'apps.html'),
        makeLink('About', 'about.html'),
        makeLink('Offers', offersPath),
      );
      container.prepend(fragment);
    }
    fill(document.querySelector('.nav-links'), false);
    fill(document.getElementById('mobile-menu'), true);
    document.querySelector('.site-nav')?.classList.add('nav-ready');

    // Use the header's edition-aware destinations in the footer too. The HTML
    // footer remains a usable fallback when JavaScript is unavailable.
    document.querySelectorAll('body > footer').forEach((footer) => {
      let top = footer.querySelector('.footer-top');
      if (!top) {
        const bottom = document.createElement('div');
        bottom.className = 'footer-bottom';
        bottom.append(...footer.childNodes);
        const inner = document.createElement('div');
        inner.className = 'footer-inner';
        top = document.createElement('div');
        top.className = 'footer-top';
        const brand = document.createElement('div');
        brand.className = 'footer-brand';
        const home = makeLink('', us ? 'us/index.html' : 'index.html');
        home.className = 'footer-wordmark';
        const logo = document.createElement('img');
        logo.src = root('Logo-256.png');
        logo.alt = '';
        logo.width = 36;
        logo.height = 36;
        logo.decoding = 'async';
        const name = document.createElement('span');
        name.textContent = 'Accessible Finance';
        home.append(logo, name);
        brand.append(home);
        top.append(brand);
        inner.append(top, bottom);
        footer.append(inner);
      }
      footer.classList.add('site-footer', 'shared-footer');
      const brandRow = top.querySelector('.footer-brand .wordmark-row');
      if (brandRow && brandRow.tagName !== 'A') {
        const home = makeLink('', us ? 'us/index.html' : 'index.html');
        home.className = 'footer-wordmark';
        home.append(...brandRow.childNodes);
        brandRow.replaceWith(home);
      }
      const brandDescription = top.querySelector('.footer-brand p');
      if (brandDescription) brandDescription.textContent = 'Independent financial education. Free guides and tools for the money decisions you make every day.';
      top.querySelectorAll('.footer-col').forEach((column) => column.remove());

      function addColumn(label, links) {
        const column = document.createElement('nav');
        column.className = 'footer-col';
        column.setAttribute('aria-label', `${label} footer links`);
        const heading = document.createElement('h2');
        heading.textContent = label;
        const list = document.createElement('ul');
        links.forEach((link) => {
          const item = document.createElement('li');
          item.append(link);
          list.append(item);
        });
        column.append(heading, list);
        top.append(column);
      }

      groups.forEach(([label, links]) => {
        const items = links.map(([text, path]) => makeLink(text, path));
        if (label === 'Learn' && !us) {
          ['Beginner', 'Intermediate'].forEach((level) => {
            const link = makeLink(level, `articles.html?cat=${level.toLowerCase()}`);
            link.removeAttribute('aria-current');
            items.push(link);
          });
        }
        if (label === 'Tools') items.push(makeLink(plannerLabel, plannerPath));
        addColumn(label, items);
      });

      const subscribe = document.createElement('a');
      subscribe.href = document.getElementById('newsletter') ? '#newsletter' : 'https://accessiblefinance.substack.com/subscribe';
      subscribe.textContent = 'Subscribe';
      subscribe.dataset.openNewsletter = '';
      const instagram = makeLink('Instagram', 'https://www.instagram.com/accessible.finance?igsh=MXVobG52emdvMTBudw==');
      instagram.target = '_blank';
      instagram.rel = 'noopener noreferrer';
      addColumn('About', [
        makeLink('About', 'about.html'),
        makeLink('Offers', offersPath),
        makeLink('Apps', 'apps.html'),
        makeLink('Editorial standards', 'editorial-policy.html'),
        makeLink('Contact & corrections', 'contact.html'),
        subscribe,
        instagram,
        makeLink('Privacy', 'privacy.html'),
        makeLink('Disclaimer', 'disclaimer.html'),
      ]);
    });

    if (document.body.hasAttribute('data-region-universal')) {
      document.querySelectorAll('a.nav-logo, a.footer-wordmark').forEach(link => {
        link.href = root(us ? 'us/index.html' : 'index.html');
      });
    }

    document.addEventListener('click', (event) => {
      document.querySelectorAll('.nav-links .nav-group[open]').forEach((group) => {
        if (!group.contains(event.target)) group.open = false;
      });
    });
    document.querySelectorAll('footer a').forEach((link) => {
      const label = link.textContent.trim().toLowerCase();
      if (label === 'beginner' || label === 'intermediate') link.href = root(`articles.html?cat=${label}`);
    });
  }

  function fitNavigation() {
    const header = document.querySelector('nav.site-nav');
    if (!header || !window.ResizeObserver) return;
    // Text enlargement can wrap the header or move a dropdown to the
    // opposite edge. Measure actual positions on open and on resize.
    const fit = () => {
      document.documentElement.style.setProperty('--site-nav-height', header.offsetHeight + 'px');
      for (const panel of header.querySelectorAll('.nav-group-links, .language-menu, .region-menu')) {
        if (!panel.offsetWidth) continue;
        panel.style.removeProperty('--menu-shift');
        const { left, right } = panel.getBoundingClientRect();
        const shift = Math.max(10 - left, Math.min(0, document.documentElement.clientWidth - 10 - right));
        if (shift) panel.style.setProperty('--menu-shift', shift + 'px');
      }
    };
    const sizes = new ResizeObserver(fit);
    sizes.observe(header);
    // The locale controls may be mounted after the shell initializes.
    header.addEventListener('focusin', fit);
    header.addEventListener('toggle', fit, true);
    document.addEventListener('af:copyready', fit);
    fit();
  }

  function initializeSiteSearch() {
    const dialog = document.getElementById('af-search');
    const actions = document.querySelector('.site-nav .nav-actions');
    if (!dialog?.showModal || !actions) return;
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'af-search-trigger';
    trigger.textContent = 'Search';
    trigger.setAttribute('aria-label', 'Search Accessible Finance');
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-controls', dialog.id);
    const social = actions.querySelector('.nav-social');
    if (social) social.replaceWith(trigger);
    else actions.prepend(trigger);

    const input = dialog.querySelector('input');
    const status = dialog.querySelector('[role=status]');
    const results = dialog.querySelector('ul');
    const us = usesUsEdition();
    if (us) input.placeholder = 'What is a Roth IRA?';
    let entries;
    dialog.querySelector('.af-search-library').href = publicLinkUrl('articles.html', us);
    let loading;
    const french = () => document.documentElement.dataset.translationTarget === 'fr';
    let translate;
    const localCopy = text => translate ? translate(text) : text;
    document.addEventListener('af:copyready', event => {
      translate = event.detail.translate;
      if (dialog.open) render();
    });

    function render() {
      if (!entries) return;
      const normalize = value => value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
        .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      const query = normalize(input.value).replace(/^(?:what (?:is|are)|definition of|define)\s+(?:(?:a|an|the)\s+)?/, '');
      const terms = query.split(/\s+/).filter(Boolean);
      const matches = entries.filter(item => us ? !['Tool · Canada', 'Planner · Canada'].includes(item.section) : item.section !== 'Tool · US')
        .map(item => {
          const title = normalize(localCopy(item.title));
          const searchable = normalize([title, item.title, item.section, item.keywords, localCopy(item.keywords)].join(' '));
          const titleMatches = terms.filter(term => title.includes(term)).length;
          const prefixBonus = query && title.startsWith(query) ? terms.length + 1 : 0;
          const exactBonus = query === title ? terms.length + 1 : 0;
          return { item, score: terms.every(term => searchable.includes(term))
            ? 1 + titleMatches + prefixBonus + exactBonus : 0 };
        })
        .filter(match => match.score)
        .sort((a, b) => b.score - a.score);
      const visible = terms.length ? matches : matches.slice(0, 4);
      const result = french() ? 'résultat' : 'result';
      status.textContent = !terms.length ? localCopy('Starting points') : !matches.length
        ? localCopy('No matches. Try a shorter phrase or browse all guides.')
        : `${matches.length} ${result}${matches.length === 1 ? '' : 's'}`;
      results.replaceChildren(...visible.map(({ item }) => {
        const li = document.createElement('li');
        const link = document.createElement('a');
        const label = document.createElement('span');
        label.textContent = localCopy(item.section);
        link.href = publicLinkUrl(item.path, us);
        link.append(document.createTextNode(localCopy(item.title) + ' '), label);
        li.append(link);
        return li;
      }));
    }

    trigger.addEventListener('click', async () => {
      const menuToggle = document.getElementById('hamburger');
      if (menuToggle?.getAttribute('aria-expanded') === 'true') menuToggle.click();
      input.value = '';
      results.replaceChildren();
      status.textContent = localCopy('Loading search…');
      dialog.returnValue = '';
      dialog.showModal();
      try {
        if (!entries) {
          loading ??= fetch(new URL('site-search.json', shellSource)).then(response => {
            if (!response.ok) throw new Error('Search index unavailable');
            return response.json();
          });
          entries = await loading;
        }
        render();
      } catch {
        loading = null;
        status.textContent = localCopy('Search could not load. Browse all guides or reopen search to retry.');
      }
    });
    input.addEventListener('input', render);
    dialog.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      dialog.close();
    });
    dialog.addEventListener('close', () => {
      if (dialog.returnValue !== 'navigate') trigger.focus({ preventScroll: true });
    });
    dialog.addEventListener('click', event => {
      if (event.target.closest('a') && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) dialog.close('navigate');
      if (event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    });
  }

  function initializeAnchorNavigation() {
    function revealDetails(target) {
      let changed = false;
      for (let element = target; element; element = element.parentElement) {
        if (element.tagName === 'DETAILS' && !element.open) {
          element.open = true;
          changed = true;
        }
      }
      return changed;
    }
    function revealLinkedGuideDetail() {
      let target;
      try { target = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch (_) { return; }
      if (!target || !target.closest('.article-body')) return;
      if (revealDetails(target)) requestAnimationFrame(() => target.scrollIntoView({ behavior: 'instant', block: 'start' }));
    }
    // Keep saved links to examples valid after moving supporting material into
    // optional disclosures. Hash navigation should expose the linked content.
    revealLinkedGuideDetail();
    window.addEventListener('hashchange', revealLinkedGuideDetail);
    // Capture before legacy per-page smooth-scroll handlers. Moving focus is
    // essential: scrolling alone leaves keyboard users in the navigation.
    document.addEventListener('click', (event) => {
      const link = event.target.closest('a[href]');
      if (!link || link.hasAttribute('data-open-newsletter') || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const destination = new URL(link.href, location.href);
      const documentPath = (path) => path.replace(/\.html$/, '').replace(/\/index$/, '/').replace(/\/$/, '');
      if (destination.origin !== location.origin || destination.search !== location.search
        || documentPath(destination.pathname) !== documentPath(location.pathname)) return;
      const hash = destination.hash;
      if (!hash || hash === '#') return;
      let target;
      try { target = document.getElementById(decodeURIComponent(hash.slice(1))); } catch (_) { return; }
      if (!target) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const dialog = link.closest('dialog[open]');
      if (dialog?.id === 'af-search') dialog.close('navigate');
      revealDetails(target);
      target.dispatchEvent(new Event('af:reveal-anchor', { bubbles: true }));
      const menu = document.getElementById('mobile-menu');
      if (menu?.contains(link)) document.getElementById('hamburger').click();
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
      const toc = link.closest('details');
      if (toc && !toc.contains(target) && (toc.classList.contains('nav-group')
        || (toc.classList.contains('toc') && matchMedia('(max-width: 1024px)').matches))) toc.open = false;
      if (location.hash !== hash) history.pushState(null, '', hash);
      target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches || link.classList.contains('skip-link') ? 'instant' : 'smooth', block: 'start' });
    }, true);
  }

  function initializeScrollableTables() {
    document.querySelectorAll('.table-scroll, .breakdown, .comparison-wrap').forEach((region, index) => {
      const table = region.querySelector('table');
      if (!table) return;
      region.setAttribute('role', 'region');
      if (!region.hasAttribute('aria-label') && !region.hasAttribute('aria-labelledby')) {
        region.setAttribute('aria-label', 'Calculation details');
      }
      const hint = document.createElement('p');
      hint.className = 'table-scroll-hint';
      hint.id = `af-table-hint-${index + 1}`;
      hint.textContent = 'Scroll sideways to see all columns. You can also focus the table and use the arrow keys.';
      region.before(hint);
      const description = region.getAttribute('aria-describedby');
      function updateScrollHint() {
        const scrolls = region.clientWidth > 0 && region.scrollWidth > region.clientWidth + 1;
        hint.hidden = !scrolls;
        if (scrolls) {
          region.tabIndex = 0;
          region.setAttribute('aria-describedby', [description, hint.id].filter(Boolean).join(' '));
        } else {
          region.removeAttribute('tabindex');
          if (description) region.setAttribute('aria-describedby', description);
          else region.removeAttribute('aria-describedby');
        }
      }
      if (window.ResizeObserver) {
        const sizes = new ResizeObserver(updateScrollHint);
        sizes.observe(region);
        sizes.observe(table);
      } else {
        window.addEventListener('resize', updateScrollHint);
      }
      updateScrollHint();
    });
  }

  function initializePlannerBridge() {
    const pathname = window.location.pathname.replace(/\.html$/, '').replace(/\/$/, '');
    const isGuide = /\/guides\/[^/]+$/.test(pathname);
    const isCalculator = /\/(?:fire|cash-flow)$/.test(pathname);
    const us = usesUsEdition();
    if (us && pathname.endsWith('/fire')) return;
    const main = document.getElementById('main-content');
    if (!main || (!isGuide && !isCalculator) || document.getElementById('planner-bridge')) return;

    const section = document.createElement('aside');
    section.className = 'planner-bridge';
    section.id = 'planner-bridge';
    section.setAttribute('aria-labelledby', 'planner-bridge-title');
    const copy = document.createElement('div');
    const title = document.createElement('h2');
    title.id = 'planner-bridge-title';
    title.textContent = isGuide ? 'Put the idea into a bigger picture.' : 'Explore the longer-term picture.';
    const description = document.createElement('p');
    description.textContent = 'The Canadian planner connects income, spending, assets, and debts to an estimated financial independence year and amount.';
    const note = document.createElement('p');
    note.className = 'planner-bridge-note';
    note.textContent = isCalculator
      ? 'This calculator and the planner use separate inputs and models. Nothing transfers automatically. Start with the fictional demo.'
      : 'Try a fictional plan, inspect the assumptions, and compare scenarios. Educational estimates only.';
    copy.append(title, description, note);
    const link = document.createElement('a');
    link.className = 'journey-action';
    link.href = new URL('planner/', shellSource).href;
    link.textContent = 'Explore the Canadian planner';
    if (us) {
      description.textContent = 'Use your annual spending and savings to estimate a financial independence target in U.S. dollars.';
      note.textContent = isCalculator
        ? 'Enter your amounts in the U.S. FIRE Calculator. Your cash-flow entries stay on this page.'
        : 'Try a fictional plan, inspect the assumptions, and compare scenarios. Educational estimates only.';
      link.href = new URL('us/fire.html#fire-planner', shellSource).href;
      link.textContent = 'Open the U.S. FIRE Calculator';
    }
    section.append(copy, link);
    const newsletter = main.querySelector('#newsletter');
    if (newsletter?.parentElement === main) main.insertBefore(section, newsletter);
    else main.appendChild(section);
  }

  function initializeMenu() {
    const button = document.getElementById('hamburger');
    const original = document.getElementById('mobile-menu');
    if (!button || !original) return;

    // Keep the original links and their listeners. The native dialog makes
    // the rest of the document inert, including the sticky header.
    const menu = document.createElement('dialog');
    menu.id = original.id;
    menu.className = original.className;
    menu.setAttribute('aria-label', 'Mobile navigation');
    menu.setAttribute('aria-modal', 'true');
    const bar = document.createElement('div');
    bar.className = 'menu-bar';
    const title = document.createElement('strong');
    title.textContent = 'Menu';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'menu-close';
    close.setAttribute('aria-label', 'Close menu');
    close.textContent = '×';
    bar.append(title, close);
    menu.append(bar, ...original.childNodes);
    original.replaceWith(menu);
    const search = document.querySelector('.site-nav .af-search-trigger');
    const actions = search?.parentElement;
    button.type = 'button';
    button.setAttribute('aria-haspopup', 'dialog');
    document.querySelector('nav.site-nav')?.setAttribute('aria-label', 'Primary navigation');

    function setOpen(open) {
      button.setAttribute('aria-expanded', String(open));
      document.body.classList.toggle('menu-open', open);
      if (open) {
        if (search) bar.insertBefore(search, close);
        menu.showModal();
        menu.scrollTop = 0;
        close.focus({ preventScroll: true });
      } else {
        menu.close();
        if (search) actions.prepend(search);
        menu.querySelectorAll('details[open]').forEach(group => { group.open = false; });
        button.focus({ preventScroll: true });
      }
    }

    // Take precedence over the older, per-page toggle handlers.
    button.addEventListener('click', event => {
      event.stopImmediatePropagation();
      setOpen(!menu.open);
    }, true);
    close.addEventListener('click', () => setOpen(false));
    menu.addEventListener('cancel', event => {
      event.preventDefault();
      setOpen(false);
    });
    menu.addEventListener('click', event => {
      if (event.target.closest('a[href]')) setOpen(false);
    }, true);
    menu.addEventListener('keydown', event => {
      if (event.key !== 'Tab') return;
      // Keep the tab sequence inside the dialog even at the browser chrome.
      const controls = Array.from(menu.querySelectorAll(focusableSelector)).filter(element =>
        element.tabIndex >= 0 && element.getClientRects().length > 0
      );
      const first = controls[0];
      const last = controls.at(-1);
      if (document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    });
    matchMedia('(min-width: 1024px)').addEventListener('change', event => {
      if (event.matches && menu.open) {
        setOpen(false);
        document.querySelector('.site-nav .nav-links summary')?.focus({ preventScroll: true });
      }
    });
  }

  function initializeNewsletterDialogs() {
    // Inline signup sections use a dependable destination instead of an empty
    // third-party frame when scripts, cookies, or a narrow viewport block it.
    document.querySelectorAll('iframe[data-src*="accessiblefinance.substack.com"]').forEach((iframe) => {
      if (iframe.closest('.nl-overlay')) return;
      const link = document.createElement('a');
      link.className = 'newsletter-direct';
      link.href = 'https://accessiblefinance.substack.com/subscribe';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Subscribe on Substack (opens a new tab)';
      iframe.replaceWith(link);
    });
    document.querySelectorAll('.nl-overlay').forEach((overlay) => {
      const closeButton = overlay.querySelector('.nl-close');
      if (!closeButton) return;

      const triggers = document.querySelectorAll('[data-open-newsletter]');
      const description = overlay.querySelector('.nl-sub');
      const iframe = overlay.querySelector('iframe');
      const status = document.createElement('p');
      status.className = 'newsletter-loading';
      status.setAttribute('role', 'status');
      status.textContent = 'Loading the Substack signup form…';
      const fallback = document.createElement('a');
      fallback.className = 'newsletter-direct';
      fallback.href = 'https://accessiblefinance.substack.com/subscribe';
      fallback.target = '_blank';
      fallback.rel = 'noopener noreferrer';
      fallback.textContent = 'Subscribe on Substack (opens a new tab)';
      if (iframe) {
        iframe.before(status);
        iframe.after(fallback);
        iframe.addEventListener('load', () => {
          if (iframe.getAttribute('src')) status.hidden = true;
        });
        iframe.title = 'Subscribe to Accessible Finance on Substack';
      } else overlay.querySelector('.nl-modal')?.appendChild(fallback);
      let opener = null;
      let wasOpen = false;

      closeButton.type = 'button';
      closeButton.addEventListener('click', () => overlay.classList.remove('open'));
      if (description && !description.id) description.id = `${overlay.id || 'newsletter'}-description`;
      if (description) overlay.setAttribute('aria-describedby', description.id);

      function isOpen() {
        return overlay.classList.contains('open');
      }

      const compactNewsletter = matchMedia('(max-width: 480px), (max-height: 32rem)');
      function loadNewsletterForm() {
        if (isOpen() && iframe?.dataset.src && !compactNewsletter.matches) {
          status.hidden = false;
          iframe.src = iframe.dataset.src;
          delete iframe.dataset.src;
        }
      }
      compactNewsletter.addEventListener('change', loadNewsletterForm);

      function getFocusableElements() {
        return Array.from(overlay.querySelectorAll(focusableSelector)).filter((element) => {
          return !element.hasAttribute('hidden') && element.getAttribute('aria-hidden') !== 'true' && element.getClientRects().length > 0;
        });
      }

      function syncDialogState() {
        const open = isOpen();
        overlay.setAttribute('aria-hidden', String(!open));
        document.body.classList.toggle('newsletter-open', open);

        if (open && !wasOpen) {
          loadNewsletterForm();
          window.requestAnimationFrame(() => closeButton.focus());
        } else if (!open && wasOpen && opener?.isConnected) {
          const focusTarget = opener.getClientRects().length > 0 ? opener : document.getElementById('hamburger');
          focusTarget?.focus();
          opener = null;
        }
        wasOpen = open;
      }

      triggers.forEach((trigger) => {
        trigger.addEventListener('click', (event) => {
          event.preventDefault();
          opener = trigger;
          // Footer links are rebuilt after legacy page handlers are attached.
          // Opening here also works alongside those existing, idempotent handlers.
          overlay.classList.add('open');
        });
      });

      overlay.addEventListener('keydown', (event) => {
        if (!isOpen()) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          closeButton.click();
          return;
        }
        if (event.key !== 'Tab') return;

        const focusable = getFocusableElements();
        if (!focusable.length) {
          event.preventDefault();
          closeButton.focus();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      });

      document.addEventListener('focusin', (event) => {
        if (isOpen() && !overlay.contains(event.target)) closeButton.focus();
      });

      const observer = new MutationObserver(syncDialogState);
      observer.observe(overlay, { attributes: true, attributeFilter: ['class'] });
      syncDialogState();
    });
  }

  function initializeMotionPreferences() {
    const immediateContent = matchMedia('(max-width: 768px), (prefers-reduced-motion: reduce)');
    function revealImmediately() {
      if ('IntersectionObserver' in window && !immediateContent.matches) return;
      document.querySelectorAll('.reveal').forEach((element) => element.classList.add('visible'));
    }
    revealImmediately();
    immediateContent.addEventListener('change', revealImmediately);
    // Keyboard navigation must never land in a transparent reveal container.
    document.addEventListener('focusin', (event) => {
      for (let element = event.target; element; element = element.parentElement) {
        if (element.classList?.contains('reveal')) element.classList.add('visible');
      }
    });
  }

  function initialize() {
    initializeSimpleNavigation();
    initializeSiteSearch();
    fitNavigation();
    initializeAnchorNavigation();
    initializeScrollableTables();
    initializePlannerBridge();
    initializeMenu();
    initializeNewsletterDialogs();
    initializeMotionPreferences();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize, { once: true });
  } else {
    initialize();
  }
})();
