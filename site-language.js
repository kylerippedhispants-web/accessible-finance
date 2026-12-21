(function () {
  const storageKey = 'accessibleFinanceLanguage';
  const selectSelector = '[data-language-select]';
  const translateCookie = 'googtrans';
  const frenchModule = new URL('site-french-localization.js', document.currentScript.src);
  let french;
  let requestedLanguage;
  const languageLabels = {
    en: { code: 'EN', name: 'English', flag: 'language-flag-gb' },
    fa: { code: 'FA', name: 'Farsi', flag: 'language-flag-ir' },
    fr: { code: 'FR', name: 'French', flag: 'language-flag-fr' },
    de: { code: 'DE', name: 'German', flag: 'language-flag-de' },
    'zh-CN': { code: 'ZH', name: '简体中文 (Chinese)', flag: 'language-flag-cn' },
  };
  const supportedLanguages = Object.keys(languageLabels);
  const sourceLanguage = document.documentElement.lang || 'en';
  const failureMessages = {
    fa: 'ترجمه بارگیری نشد. برای تلاش دوباره، زبان را دوباره انتخاب کنید.',
    fr: 'La traduction n’a pas pu être chargée. Sélectionnez à nouveau la langue pour réessayer.',
    de: 'Die Übersetzung konnte nicht geladen werden. Wählen Sie die Sprache erneut, um es noch einmal zu versuchen.',
    'zh-CN': '翻译暂时无法加载。请重新选择语言以重试。',
  };
  let currentLanguage = 'en';
  let displayedLanguage = sourceLanguage;
  let originalText = new Map();
  let widgetScript;
  let widgetInitialized = false;
  let checkTimer;
  let deadline;
  const lateTranslation = new MutationObserver(() => checkTranslation());
  let menuCount = 0;

  function getCookie(name) {
    return document.cookie
      .split(';')
      .map((value) => value.trim())
      .find((value) => value.startsWith(`${name}=`));
  }

  function getSavedLanguage() {
    try {
      const saved = localStorage.getItem(storageKey);
      if (supportedLanguages.includes(saved)) return saved;
    } catch (_) {
      // Keep the language control usable when browser storage is unavailable.
    }

    const target = getCookie(translateCookie)?.split('/').pop();
    return supportedLanguages.includes(target) ? target : 'en';
  }

  function setTranslateCookie(language) {
    const value = language === 'en' ? '/en/en' : `/en/${language}`;
    const maxAge = language === 'en' ? '; max-age=0' : '; max-age=31536000';
    const base = `${translateCookie}=${value}; path=/${maxAge}; SameSite=Lax`;
    document.cookie = base;

    const host = window.location.hostname;
    if (host && host.includes('.')) {
      document.cookie = `${translateCookie}=${value}; path=/; domain=.${host}${maxAge}; SameSite=Lax`;
    }
  }

  function syncSelects(language) {
    document.querySelectorAll(selectSelector).forEach((select) => {
      select.value = language;
      updateCustomSelect(select);
    });
  }

  function closeLanguageMenus(returnFocus) {
    document.querySelectorAll('[data-language-custom].open').forEach((custom) => {
      custom.classList.remove('open');
      const button = custom.querySelector('[data-language-button]');
      button?.setAttribute('aria-expanded', 'false');
      if (returnFocus) button?.focus();
    });
  }

  function updateCustomSelect(select) {
    const language = languageLabels[select.value] || languageLabels.en;
    const switcher = select.closest('.language-switcher, .mobile-language');
    const custom = switcher?.querySelector('[data-language-custom]');
    if (!custom) return;

    custom.querySelector('[data-language-current-code]').textContent = language.code;
    const french = select.value === 'fr';
    custom.querySelector('[data-language-current-name]').textContent = french ? 'Français' : language.name;
    custom.querySelector('[data-language-current-flag]').className = `language-flag ${language.flag}`;
    custom.querySelector('[data-language-button]').setAttribute(
      'aria-label',
      french ? 'Langue actuelle, français. Choisir une langue' : `Language: ${language.name}. Choose language`
    );

    custom.querySelectorAll('[data-language-option]').forEach((option) => {
      const isSelected = option.dataset.languageOption === select.value;
      option.setAttribute('aria-selected', String(isSelected));
    });
  }

  function enhanceSelect(select) {
    if (select.dataset.languageEnhanced) return;
    for (const value of supportedLanguages) {
      if (!select.querySelector(`option[value="${value}"]`)) {
        select.add(new Option(languageLabels[value].name, value));
      }
    }
    select.dataset.languageEnhanced = 'true';
    select.classList.add('language-select-native');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');

    const menuId = `language-menu-${++menuCount}`;
    const custom = document.createElement('div');
    custom.className = 'language-custom';
    custom.dataset.languageCustom = '';
    custom.innerHTML = `
      <button class="language-button" type="button" data-language-button aria-haspopup="listbox" aria-expanded="false" aria-controls="${menuId}">
        <span class="language-flag language-flag-gb" data-language-current-flag aria-hidden="true"></span>
        <span class="language-current-code" data-language-current-code>EN</span>
        <span class="language-current-name" data-language-current-name>English</span>
      </button>
      <div class="language-menu" id="${menuId}" role="listbox" aria-label="Choose language">
        ${Object.entries(languageLabels).map(([value, language]) => `
          <button class="language-option" type="button" role="option" tabindex="-1" data-language-option="${value}">
            <span class="language-flag ${language.flag}" aria-hidden="true"></span>
            <span>${language.name}</span>
          </button>
        `).join('')}
      </div>
    `;
    select.insertAdjacentElement('afterend', custom);

    const button = custom.querySelector('[data-language-button]');
    const options = Array.from(custom.querySelectorAll('[data-language-option]'));

    function focusOption(option, opening = false) {
      option.focus({ preventScroll: true });
      const drawer = opening && custom.closest('dialog.mobile-menu');
      const available = drawer && drawer.clientHeight - drawer.querySelector('.menu-bar').offsetHeight - 16;
      // Prefer the complete list on open. Arrow keys only move the focused
      // choice into view, including on very short screens.
      const target = drawer && custom.offsetHeight <= available ? custom : option;
      target.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }

    function openMenu() {
      closeLanguageMenus(false);
      custom.classList.add('open');
      button.setAttribute('aria-expanded', 'true');
      custom.querySelector('.language-menu').scrollTop = 0;
      const selected = options.find((option) => option.getAttribute('aria-selected') === 'true') || options[0];
      focusOption(selected, true);
    }

    button.addEventListener('click', (event) => {
      event.stopPropagation();
      const isOpen = custom.classList.contains('open');
      if (isOpen) closeLanguageMenus(false);
      else openMenu();
    });
    button.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        openMenu();
      }
    });

    options.forEach((option, index) => {
      option.addEventListener('click', () => {
        select.value = option.dataset.languageOption;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        closeLanguageMenus(false);
        button.focus();
      });
      option.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const direction = event.key === 'ArrowDown' ? 1 : -1;
          focusOption(options[(index + direction + options.length) % options.length]);
        } else if (event.key === 'Home' || event.key === 'End') {
          event.preventDefault();
          focusOption(options[event.key === 'Home' ? 0 : options.length - 1]);
        }
      });
    });

    custom.addEventListener('keydown', (event) => {
      if (!custom.classList.contains('open')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        // Leave the outer mobile navigation open on the first Escape.
        event.stopPropagation();
        closeLanguageMenus(true);
      } else if (event.key === 'Tab') {
        // Let the browser tab forward or backward from the trigger.
        closeLanguageMenus(true);
      }
    });

    custom.addEventListener('focusout', () => {
      window.setTimeout(() => {
        if (custom.classList.contains('open') && !custom.contains(document.activeElement)) closeLanguageMenus(false);
      }, 0);
    });

    select.addEventListener('change', () => updateCustomSelect(select));
    updateCustomSelect(select);
  }

  function ensureTranslateElement() {
    let element = document.getElementById('google_translate_element');
    if (!element) {
      element = document.createElement('div');
      element.id = 'google_translate_element';
      element.className = 'notranslate';
      element.setAttribute('translate', 'no');
      document.body.appendChild(element);
    }
    return element;
  }

  function translationFailed() {
    clearTimeout(checkTimer);
    if (currentLanguage === 'en' || (currentLanguage === 'fr' && french?.local)) return;
    document.documentElement.lang = displayedLanguage;
    if (!document.querySelector(`.goog-te-combo option[value="${currentLanguage}"]`)) widgetInitialized = false;
    if (!widgetInitialized) {
      widgetScript?.remove();
      widgetScript = null;
    }
    const status = document.getElementById('af-translation-status');
    status.lang = currentLanguage;
    status.textContent = failureMessages[currentLanguage];
    if (widgetInitialized) {
      for (const element of originalText.keys()) {
        lateTranslation.observe(element, { childList: true, characterData: true, subtree: true });
      }
    }
  }

  // The first line stays fixed as readers change goals. A translation
  // widget may also replace both lines with a single text node.
  function translationSample(element) {
    if (element.id === 'home-title') return element.firstElementChild?.textContent ?? element.textContent;
    return element.textContent;
  }

  function checkTranslation(retry = false) {
    clearTimeout(checkTimer);
    if (currentLanguage === 'en' || (currentLanguage === 'fr' && french?.local)) return;
    const combo = document.querySelector('.goog-te-combo');
    if (combo?.querySelector(`option[value="${currentLanguage}"]`)) {
      if (retry || combo.value !== currentLanguage) {
        combo.value = currentLanguage;
        combo.dispatchEvent(new Event('change'));
      }
      // The widget sets its translated class even when its text request fails.
      // Confirm a change to the page copy before switching the reading language.
      const hasTranslatedText = !originalText.size ||
        Array.from(originalText).some(([element, before]) => translationSample(element) !== before);
      if (document.documentElement.matches('.translated-ltr, .translated-rtl') &&
          (displayedLanguage === currentLanguage || hasTranslatedText)) {
        displayedLanguage = currentLanguage;
        document.documentElement.lang = currentLanguage;
        lateTranslation.disconnect();
        document.getElementById('af-translation-status').textContent = '';
        return;
      }
    }
    if (document.documentElement.lang !== displayedLanguage) document.documentElement.lang = displayedLanguage;
    if (Date.now() >= deadline) translationFailed();
    else checkTimer = window.setTimeout(checkTranslation, 250);
  }

  window.googleTranslateElementInit = function () {
    if (currentLanguage === 'en' || (currentLanguage === 'fr' && french?.local)) return;
    if (!widgetInitialized) {
      ensureTranslateElement().replaceChildren();
      new window.google.translate.TranslateElement({
        pageLanguage: 'en',
        includedLanguages: supportedLanguages.join(','),
        autoDisplay: false,
      }, 'google_translate_element');
      widgetInitialized = true;
    }
    checkTranslation();
  };

  function requestTranslation(retry) {
    deadline = Date.now() + 15000;
    if (!widgetInitialized && window.google?.translate?.TranslateElement) {
      window.googleTranslateElementInit();
      return;
    }
    if (!widgetScript) {
      const script = document.createElement('script');
      script.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
      script.async = true;
      script.onerror = () => {
        if (script === widgetScript) {
          script.remove();
          widgetScript = null;
          translationFailed();
        }
      };
      widgetScript = script;
      document.head.appendChild(script);
    }
    checkTranslation(retry);
  }

  function restoreEnglish(attempts = 0) {
    if (currentLanguage !== 'en') return;
    const combo = document.querySelector('.goog-te-combo');
    if (combo?.querySelector('option[value="en"]')) {
      if (combo.value !== 'en') {
        combo.value = 'en';
        combo.dispatchEvent(new Event('change'));
        setTranslateCookie('en');
      }
    } else if (widgetInitialized && attempts < 40) {
      // The widget can exist before its options arrive. Keep calculator edits in place.
      checkTimer = window.setTimeout(() => restoreEnglish(attempts + 1), 250);
    } else if (document.documentElement.matches('.translated-ltr, .translated-rtl')) {
      const status = ensureStatus();
      status.lang = 'en';
      status.textContent = 'Reload to restore the English page. A reload can clear unsaved calculator entries.';
      return;
    }
    displayedLanguage = sourceLanguage;
    document.documentElement.lang = sourceLanguage;
  }

  async function applyPreference(language) {
    const nextLanguage = supportedLanguages.includes(language) ? language : 'en';
    requestedLanguage = nextLanguage;
    const status = nextLanguage === 'en' ? document.getElementById('af-translation-status') : ensureStatus();
    const retry = Boolean(status?.textContent);
    if (status) status.textContent = '';
    if (nextLanguage === 'fr' && !french) {
      try {
        french = await import(frenchModule.href);
      } catch {
        if (requestedLanguage !== 'fr') return;
        status.lang = 'fr';
        status.textContent = failureMessages.fr;
        syncSelects(currentLanguage);
        return;
      }
      if (requestedLanguage !== 'fr') return;
    }
    clearTimeout(checkTimer);
    lateTranslation.disconnect();
    const changed = currentLanguage !== nextLanguage;
    if (changed && (nextLanguage === 'fr' || currentLanguage === 'fr')) {
      // Always apply the dictionary to English originals, including after a
      // third-party language. Never reload a page containing calculator edits.
      currentLanguage = 'en';
      setTranslateCookie('en');
      restoreEnglish();
      french.restore();
    }
    currentLanguage = nextLanguage;
    syncSelects(nextLanguage);
    if (nextLanguage === 'fr' && !changed && !retry) return;
    if (document.documentElement.dataset.translationTarget !== nextLanguage) {
      document.documentElement.dataset.translationTarget = nextLanguage;
      // The calculators render these strings again after every edit.
      document.querySelectorAll('[data-calculator-copy]').forEach(element => {
        const localized = nextLanguage === 'zh-CN' || (nextLanguage === 'fr' && french.local);
        element.classList.toggle('notranslate', localized);
        if (localized) {
          element.setAttribute('lang', nextLanguage);
          element.setAttribute('translate', 'no');
        } else {
          element.removeAttribute('lang');
          element.removeAttribute('translate');
        }
      });
      document.dispatchEvent(new CustomEvent('af:languagechange', { detail: { language: nextLanguage } }));
      if (nextLanguage === 'fr') french.apply();
      document.dispatchEvent(new CustomEvent('af:copyready', {
        detail: { translate: nextLanguage === 'fr' ? french.translate : null },
      }));
    }

    if (nextLanguage === 'fr' && french.local) {
      displayedLanguage = 'fr-CA';
      document.documentElement.lang = displayedLanguage;
      return;
    }
    if (nextLanguage === 'en') {
      setTranslateCookie('en');
      restoreEnglish();
      return;
    }

    if (changed) {
      const samples = Array.from(document.querySelectorAll('main h1, main p')).filter(element =>
        !element.closest('[translate="no"], .notranslate, [aria-live]:not(#home-title)') && translationSample(element).trim().length > 8
      ).slice(0, 6);
      originalText = new Map(samples.map(element => [element, translationSample(element)]));
    }
    setTranslateCookie(nextLanguage);
    requestTranslation(retry);
  }

  function ensureStatus() {
    const existing = document.getElementById('af-translation-status');
    if (existing) return existing;
    const feedback = document.createElement('div');
    feedback.className = 'language-feedback notranslate';
    feedback.setAttribute('translate', 'no');
    feedback.innerHTML = '<p id="af-translation-status" role="status" dir="auto"></p><button type="button" lang="en" aria-label="Dismiss translation message">×</button>';
    feedback.querySelector('button').addEventListener('click', () => {
      feedback.querySelector('p').textContent = '';
      const visibleTrigger = Array.from(document.querySelectorAll('[data-language-button], #hamburger'))
        .find(button => button.getClientRects().length);
      visibleTrigger?.focus({ preventScroll: true });
    });
    document.body.appendChild(feedback);
    return feedback.querySelector('p');
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!document.querySelector(selectSelector)) return;
    document.querySelectorAll(selectSelector).forEach(enhanceSelect);

    document.querySelectorAll(selectSelector).forEach((select) => {
      select.addEventListener('change', () => {
        try { localStorage.setItem(storageKey, select.value); } catch (_) { /* Storage is optional. */ }
        applyPreference(select.value);
      });
    });

    document.addEventListener('click', () => closeLanguageMenus(false));
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeLanguageMenus(true);
    });

    applyPreference(getSavedLanguage());
  });
})();
