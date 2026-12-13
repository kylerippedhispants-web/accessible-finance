(function () {
  'use strict';

  const main = document.querySelector('main');
  const intro = main?.querySelector('.article-head-inner > .crumb, .page-hero > .eyebrow');
  if (!intro) return;

  const key = 'accessibleFinanceReading';
  const labels = {
    en: ['Reading settings', 'Text size', 'Standard', 'Large', 'Extra large', 'More line spacing', 'High contrast', 'Reset'],
    fr: ['Options de lecture', 'Taille du texte', 'Normale', 'Grande', 'Très grande', 'Interligne élargi', 'Contraste élevé', 'Réinitialiser'],
    de: ['Leseoptionen', 'Schriftgröße', 'Standard', 'Groß', 'Sehr groß', 'Mehr Zeilenabstand', 'Hoher Kontrast', 'Zurücksetzen'],
    fa: ['تنظیمات مطالعه', 'اندازهٔ متن', 'معمولی', 'بزرگ', 'خیلی بزرگ', 'فاصلهٔ بیشتر بین خطوط', 'کنتراست بالا', 'بازنشانی'],
    'zh-CN': ['阅读设置', '字号', '标准', '大', '特大', '增大行距', '高对比度', '重置'],
  };

  const row = document.createElement('div');
  row.className = 'guide-tools';
  row.innerHTML = `
    <button type="button" class="reader-toggle notranslate" translate="no" aria-expanded="false" aria-controls="reader-options">
      <span aria-hidden="true">Aa</span><span id="reader-title" data-reader-label></span>
    </button>
    <form id="reader-options" class="notranslate" translate="no" aria-labelledby="reader-title" hidden>
      <fieldset>
        <legend data-reader-label></legend>
        <label><input type="radio" name="size" value="standard" checked><span data-reader-label></span></label>
        <label><input type="radio" name="size" value="large"><span data-reader-label></span></label>
        <label><input type="radio" name="size" value="extra"><span data-reader-label></span></label>
      </fieldset>
      <label><input type="checkbox" name="spacing"><span data-reader-label></span></label>
      <label><input type="checkbox" name="contrast"><span data-reader-label></span></label>
      <button type="button" data-reader-label></button>
    </form>`;
  const toggle = row.querySelector('.reader-toggle');
  const panel = row.querySelector('form');
  const { size, spacing, contrast } = panel.elements;
  function localize(language) {
    const strings = labels[language] || labels.en;
    for (const element of [toggle, panel]) {
      element.lang = language || 'en';
      element.dir = language === 'fa' ? 'rtl' : 'ltr';
    }
    row.querySelectorAll('[data-reader-label]').forEach((label, i) => { label.textContent = strings[i]; });
  }
  localize(document.documentElement.dataset.translationTarget);
  document.addEventListener('af:languagechange', event => localize(event.detail.language));
  intro.before(row);
  row.prepend(intro);

  function show(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  }
  toggle.addEventListener('click', () => show(panel.hidden));
  row.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) {
      show(false);
      toggle.focus();
    }
  });

  function apply() {
    main.dataset.readerSize = size.value;
    main.classList.toggle('reader-spacing', spacing.checked);
    main.classList.toggle('reader-contrast', contrast.checked);
  }
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved?.size === 'large' || saved?.size === 'extra') size.value = saved.size;
    spacing.checked = saved?.spacing === true;
    contrast.checked = saved?.contrast === true;
  } catch (_) { /* Invalid or unavailable storage leaves the defaults in place. */ }
  apply();
  panel.addEventListener('change', () => {
    apply();
    try {
      localStorage.setItem(key, JSON.stringify({ size: size.value, spacing: spacing.checked, contrast: contrast.checked }));
    } catch (_) { /* Changes still work for this page. */ }
  });
  panel.querySelector('button').addEventListener('click', () => {
    panel.reset();
    apply();
    try { localStorage.removeItem(key); } catch (_) { /* Storage is optional. */ }
  });
})();
