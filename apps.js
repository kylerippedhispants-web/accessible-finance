(() => {
  const cities = document.querySelector('.app-cities');
  if (cities) {
    const artwork = cities.closest('article').querySelector('[data-app-preview]');
    const choices = cities.querySelectorAll('button[aria-controls]');
    for (const choice of choices) {
      choice.addEventListener('click', () => {
        for (const button of choices) {
          const selected = button === choice;
          const screen = document.getElementById(button.getAttribute('aria-controls'));
          button.setAttribute('aria-pressed', String(selected));
          screen.hidden = !selected;
          if (selected) artwork.href = screen.src;
        }
      });
    }
    cities.hidden = false;
  }

  const viewer = document.getElementById('app-preview');
  if (!viewer?.showModal) return;

  const title = viewer.querySelector('h2');
  const preview = viewer.querySelector('img');
  const original = viewer.querySelector('.app-original-link');
  document.querySelectorAll('[data-app-preview]').forEach(link => {
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', event => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      title.textContent = link.closest('article').querySelector('h3').textContent;
      preview.alt = link.querySelector('img:not([hidden])').alt;
      preview.src = link.href;
      original.href = link.href;
      viewer.showModal();
    });
  });
  viewer.addEventListener('click', event => {
    if (event.target !== viewer) return;
    const box = viewer.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) viewer.close();
  });
})();
