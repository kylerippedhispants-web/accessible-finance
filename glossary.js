(() => {
  'use strict';
  const preview = document.querySelector('[data-glossary-preview]');
  let expanded = !preview;
  // Intersect the search and letter filter so each control keeps its state.
  const searchInput = document.getElementById('glossSearch');
  const alphabet = document.getElementById('alphNav');
  const glossaryStatus = document.getElementById('glossStatus');
  const glossaryClear = document.getElementById('glossClear');
  const glossarySubmit = document.getElementById('glossSubmit');
  const glossaryTerms = document.getElementById('glossTerms');
  if (!glossaryTerms) return;
  const featured = document.createElement('button');
  featured.type = 'button';
  featured.className = 'alpha-btn';
  featured.dataset.alpha = 'featured';
  featured.textContent = 'Featured';
  if (preview) alphabet.prepend(featured);
  let glossaryLetter = 'all';
  let frenchGlossary = false;
  const normalizeTerm = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

  // A term's fragment is stable even when the translated word moves to a
  // different letter. Let readers bookmark or share the exact definition.
  function labelPermalinks() {
    for (const link of glossaryTerms.querySelectorAll('.term-permalink')) {
      const name = link.parentElement.querySelector('.term-word').textContent;
      link.setAttribute('aria-label', frenchGlossary ? 'Lien vers la définition de ' + name : 'Link to the definition of ' + name);
      link.title = frenchGlossary ? 'Lien permanent' : 'Link to this definition';
    }
  }
  if (!preview) {
    for (const item of glossaryTerms.querySelectorAll('.term-item')) {
      const link = document.createElement('a');
      link.className = 'term-permalink';
      link.href = '#' + item.id;
      link.innerHTML = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M10 14l4-4m-2-3 2.4-2.4a4 4 0 0 1 5.6 5.6l-3 3a4 4 0 0 1-4.8.6M12 17l-2.4 2.4a4 4 0 0 1-5.6-5.6l3-3a4 4 0 0 1 4.8-.6"/></svg>';
      item.append(link);
    }
    labelPermalinks();
  }

  // A translated term often starts with a different letter. Move the actual
  // entries, keeping their IDs, labels and existing links intact.
  document.addEventListener('af:copyready', () => {
    const french = document.documentElement.dataset.translationTarget === 'fr';
    if (frenchGlossary === french) return;
    frenchGlossary = french;
    glossaryLetter = 'all';
    const entries = Array.from(glossaryTerms.querySelectorAll('.term-item'));
    const word = entry => entry.querySelector('.term-word').textContent;
    const collator = new Intl.Collator(french ? 'fr-CA' : 'en-CA', { sensitivity: 'base' });
    entries.sort((a, b) => collator.compare(word(a), word(b)));
    alphabet.replaceChildren(alphabet.querySelector('[data-alpha="all"]'));
    if (preview) {
      featured.textContent = french ? 'En vedette' : 'Featured';
      alphabet.prepend(featured);
    }
    glossaryTerms.replaceChildren();
    let group;
    for (const item of entries) {
      const letter = normalizeTerm(word(item))[0].toUpperCase();
      if (group?.dataset.letter !== letter) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'alpha-btn';
        button.dataset.alpha = letter;
        button.textContent = letter;
        alphabet.append(button);
        group = document.createElement('div');
        group.className = 'glossary-group';
        group.dataset.letter = letter;
        const label = document.createElement('div');
        label.className = 'group-letter';
        label.textContent = letter;
        group.append(label);
        glossaryTerms.append(group);
      }
      group.append(item);
    }
    labelPermalinks();
    updateGlossary();
    const linked = document.getElementById(location.hash.slice(1));
    if (linked?.matches('.term-item') && !linked.hidden) linked.scrollIntoView({ behavior: 'instant' });
  });

  function updateGlossary() {
    const query = normalizeTerm(searchInput.value);
    const limited = !expanded && !query && glossaryLetter === 'all';
    glossaryTerms.classList.toggle('is-preview', limited);
    let count = 0;
    alphabet.querySelectorAll('.alpha-btn').forEach(button => {
      const selected = button.dataset.alpha === (limited ? 'featured' : glossaryLetter);
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    glossaryTerms.querySelectorAll('.glossary-group').forEach(group => {
      let matches = 0;
      group.querySelectorAll('.term-item').forEach(item => {
        const visible = (!limited || item.hasAttribute('data-preview'))
          && (glossaryLetter === 'all' || group.dataset.letter === glossaryLetter)
          && normalizeTerm(item.textContent).includes(query);
        item.hidden = !visible;
        if (visible) matches += 1;
      });
      group.hidden = matches === 0;
      count += matches;
    });
    glossaryStatus.textContent = limited
      ? (frenchGlossary ? '6 termes en vedette. La recherche couvre les 22 termes.' : '6 featured terms. Search all 22 definitions.')
      : frenchGlossary
      ? (count ? `${count} terme${count > 1 ? 's' : ''}` : 'Aucun terme ne correspond à vos filtres.')
      : count === 0
      ? 'No terms match your filters.'
      : count === 1 ? '1 term' : `${count} terms`;
    glossaryTerms.hidden = count === 0;
    document.getElementById('glossEmpty').hidden = count !== 0;
    glossaryClear.hidden = !query && glossaryLetter === 'all';
    glossarySubmit.disabled = count === 0;
  }

  document.getElementById('glossForm').addEventListener('submit', event => {
    event.preventDefault();
    const first = glossaryTerms.querySelector('.term-item:not([hidden])');
    if (!first) return;
    first.focus({ preventScroll: true });
    first.scrollIntoView({ block: 'start' });
  });
  glossaryClear.addEventListener('click', () => {
    expanded = true;
    searchInput.value = '';
    glossaryLetter = 'all';
    updateGlossary();
    searchInput.focus();
  });

  // A glossary filter must never conceal the destination of an incoming link.
  function revealGlossaryTerm(term) {
    if (!term?.matches('.term-item') || !term.hidden) return false;
    expanded = true;
    const group = term.closest('.glossary-group');
    if (glossaryLetter !== group.dataset.letter) glossaryLetter = 'all';
    if (!normalizeTerm(term.textContent).includes(normalizeTerm(searchInput.value))) searchInput.value = '';
    updateGlossary();
    return true;
  }
  glossaryTerms.addEventListener('af:reveal-anchor', event => revealGlossaryTerm(event.target));
  window.addEventListener('hashchange', () => {
    const term = document.getElementById(location.hash.slice(1));
    if (revealGlossaryTerm(term)) term.scrollIntoView({ block: 'start', behavior: 'instant' });
  });

  searchInput.addEventListener('input', updateGlossary);
  alphabet.addEventListener('click', event => {
    const button = event.target.closest('[data-alpha]');
    if (!button) return;
    expanded = button !== featured;
    if (!expanded) searchInput.value = '';
    glossaryLetter = expanded ? button.dataset.alpha : 'all';
    updateGlossary();
  });
  updateGlossary();
  document.getElementById('glossFilters').hidden = false;
  revealGlossaryTerm(document.getElementById(location.hash.slice(1)));

  const linkedTerm = document.getElementById(location.hash.slice(1));
  if (linkedTerm?.matches('.term-item')) linkedTerm.scrollIntoView({ behavior: 'instant' });
})();
