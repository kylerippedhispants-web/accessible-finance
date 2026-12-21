(function () {
  'use strict';

  const storageKey = 'accessibleFinanceRegion';
  const validRegions = new Set(['ca', 'us']);
  // Region-neutral pages retain the edition of the link that led here.
  // Guides on specifically Canadian programs keep the Canadian navigation.
  const sharedPages = new Set([
    'about', 'apps', 'articles', 'article', 'topic', 'journal', 'start-here',
    'contact', 'editorial-policy', 'disclaimer', 'privacy', 'glossary', 'cash-flow',
  ]);
  const canadianGuides = new Set([
    'cpp-explained', 'disability-investing-canada', 'fhsa-explained', 'registered-accounts',
    'rrsp-explained', 'tfsa-explained', 'tfsa-vs-rrsp',
  ]);
  function isShared(pathname) {
    const path = pathname.replace(/^\//, '').replace(/\.html$/, '');
    return sharedPages.has(path) || (path.startsWith('guides/') && !canadianGuides.has(path.slice(7)));
  }
  if (isShared(location.pathname)) document.body.setAttribute('data-region-universal', '');

  const rememberedEdition = getSavedRegion();
  window.afEdition = getCurrentRegion();
  window.afEditionUrl = (url, edition) => {
    if (url.origin === location.origin && isShared(url.pathname)
        && (edition === 'us' || url.searchParams.has('edition') || rememberedEdition === 'us'
            || /\/(apps|cash-flow)(?:\.html)?$/.test(url.pathname))) {
      url.searchParams.set('edition', edition);
    }
    return url;
  };
  const regionScriptUrl = document.currentScript?.src || '';
  const regionDetails = {
    ca: {
      code: 'CA',
      name: 'Canada',
      flagClass: 'region-flag-ca',
    },
    us: {
      code: 'US',
      name: 'United States',
      flagClass: 'region-flag-us',
    },
  };

  let regionMenuCount = 0;

  function getSavedRegion() {
    try {
      const saved = window.localStorage.getItem(storageKey);
      return validRegions.has(saved) ? saved : null;
    } catch (_) {
      return null;
    }
  }

  function saveRegion(region) {
    try {
      window.localStorage.setItem(storageKey, region);
    } catch (_) {
      // The chooser still works for this visit when storage is unavailable.
    }
  }

  function getCurrentRegion() {
    const path = window.location.pathname.replace(/\\/g, '/');
    if (document.body?.hasAttribute('data-region-universal')) {
      const requested = new URLSearchParams(window.location.search).get('edition');
      if (validRegions.has(requested)) return requested;
      return rememberedEdition || 'ca';
    }
    return /(^|\/)us(\/|$)/i.test(path) ? 'us' : 'ca';
  }

  function getSiteRoot() {
    if (regionScriptUrl) return new URL('./', regionScriptUrl);
    return getCurrentRegion() === 'us'
      ? new URL('../', window.location.href)
      : new URL('./', window.location.href);
  }

  function getDestination(region) {
    const root = getSiteRoot();
    return region === 'us'
      ? new URL('us/index.html', root).href
      : new URL('index.html', root).href;
  }

  function closeMobileMenu() {
    const button = document.getElementById('hamburger');
    if (button?.getAttribute('aria-expanded') === 'true') button.click();
  }

  function selectRegion(region) {
    if (!validRegions.has(region)) return;

    saveRegion(region);
    if (document.body?.hasAttribute('data-region-universal')) {
      const destination = new URL(window.location.href);
      destination.searchParams.set('edition', region);
      window.location.assign(destination.href);
      return;
    }
    if (region === getCurrentRegion()) {
      closeMobileMenu();
      return;
    }

    window.location.assign(getDestination(region));
  }

  function closeRegionMenus(returnFocus) {
    document.querySelectorAll('[data-region-switcher].open').forEach((switcher) => {
      switcher.classList.remove('open');
      const button = switcher.querySelector('[data-region-trigger]');
      button?.setAttribute('aria-expanded', 'false');
      if (returnFocus) button?.focus();
    });
  }

  function buildDesktopSwitcher() {
    const actions = document.querySelector('.nav-actions');
    if (!actions || actions.querySelector('[data-region-switcher]')) return;

    const current = regionDetails[getCurrentRegion()];
    const menuId = `region-menu-${++regionMenuCount}`;
    const switcher = document.createElement('div');
    switcher.className = 'region-switcher notranslate';
    switcher.dataset.regionSwitcher = '';
    switcher.setAttribute('translate', 'no');
    switcher.innerHTML = `
      <button class="region-trigger" type="button" data-region-trigger aria-label="Edition: ${current.name}. Choose edition" aria-haspopup="listbox" aria-expanded="false" aria-controls="${menuId}">
        <span class="region-flag ${current.flagClass}" aria-hidden="true"></span>
        <span>${current.code}</span>
      </button>
      <div class="region-menu" id="${menuId}" role="listbox" aria-label="Choose edition">
        ${Object.entries(regionDetails).map(([region, details]) => `
          <button class="region-option" type="button" role="option" tabindex="-1" data-region-option="${region}" aria-selected="${region === getCurrentRegion()}">
            <span class="region-flag ${details.flagClass}" aria-hidden="true"></span>
            <span class="region-option-name">${details.name}</span>
            <span class="region-option-code">${details.code}</span>
          </button>
        `).join('')}
      </div>
    `;

    const button = switcher.querySelector('[data-region-trigger]');
    const options = Array.from(switcher.querySelectorAll('[data-region-option]'));

    function openMenu() {
      closeRegionMenus(false);
      switcher.classList.add('open');
      button.setAttribute('aria-expanded', 'true');
      const selected = options.find(option => option.getAttribute('aria-selected') === 'true') || options[0];
      selected?.focus({ preventScroll: true });
      selected?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }

    button.addEventListener('click', () => {
      if (switcher.classList.contains('open')) closeRegionMenus(false);
      else openMenu();
    });
    button.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        openMenu();
      }
    });
    switcher.addEventListener('keydown', event => {
      if (event.key === 'Tab' && switcher.classList.contains('open')) closeRegionMenus(true);
    });

    options.forEach((option, index) => {
      option.addEventListener('click', () => {
        closeRegionMenus(true);
        selectRegion(option.dataset.regionOption);
      });
      option.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const direction = event.key === 'ArrowDown' ? 1 : -1;
          options[(index + direction + options.length) % options.length].focus();
        } else if (event.key === 'Home' || event.key === 'End') {
          event.preventDefault();
          options[event.key === 'Home' ? 0 : options.length - 1].focus();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          closeRegionMenus(true);
        }
      });
    });

    switcher.addEventListener('focusout', () => {
      window.setTimeout(() => {
        if (!switcher.contains(document.activeElement)) closeRegionMenus(false);
      }, 0);
    });

    const social = actions.querySelector('.nav-social');
    const language = actions.querySelector('.language-switcher');
    if (social) social.insertAdjacentElement('afterend', switcher);
    else actions.insertBefore(switcher, language || actions.firstChild);
  }

  function buildMobileSwitcher() {
    const menu = document.getElementById('mobile-menu');
    if (!menu || menu.querySelector('[data-mobile-region]')) return;

    const currentRegion = getCurrentRegion();
    const switcher = document.createElement('div');
    switcher.className = 'mobile-region notranslate';
    switcher.dataset.mobileRegion = '';
    switcher.setAttribute('translate', 'no');
    switcher.innerHTML = `
      <span class="mobile-region-label">Edition</span>
      <div class="mobile-region-options" role="group" aria-label="Choose edition">
        ${Object.entries(regionDetails).map(([region, details]) => `
          <button class="mobile-region-option" type="button" data-mobile-region-choice="${region}" aria-pressed="${region === currentRegion}">
            <span class="region-flag ${details.flagClass}" aria-hidden="true"></span>
            <span>${details.code}</span>
          </button>
        `).join('')}
      </div>
    `;
    switcher.querySelectorAll('[data-mobile-region-choice]').forEach((button) => {
      button.addEventListener('click', () => selectRegion(button.dataset.mobileRegionChoice));
    });

    const language = menu.querySelector('.mobile-language');
    menu.insertBefore(switcher, language || menu.lastElementChild);
  }

  function syncUniversalToolLinks() {
    const region = getCurrentRegion();
    document.querySelectorAll('a[href]:not([href^="#"])').forEach((link) => {
      const destination = new URL(link.href, location.href);
      const adjusted = window.afEditionUrl(destination, region);
      if (adjusted.href !== link.href) link.href = adjusted.href;
    });
    if (!document.body.hasAttribute('data-region-universal')) return;
    document.querySelectorAll('[data-region-rewards]').forEach((link) => {
      link.setAttribute('href', region === 'us' ? 'us/rewards.html' : 'earn.html');
    });
  }

  function initialize() {
    if (!location.hash && rememberedEdition && rememberedEdition !== getCurrentRegion() && document.body.hasAttribute('data-region-home')) {
      window.location.replace(getDestination(rememberedEdition));
      return;
    }

    syncUniversalToolLinks();
    buildDesktopSwitcher();
    buildMobileSwitcher();
    document.addEventListener('click', (event) => {
      if (!event.target.closest('[data-region-switcher]')) closeRegionMenus(false);
    }, true);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeRegionMenus(true);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize, { once: true });
  } else {
    initialize();
  }
})();
