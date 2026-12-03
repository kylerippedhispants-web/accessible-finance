(() => {
  const hero = document.querySelector('.af-home-hero');
  const art = hero.querySelector('.af-hero-art');
  const image = art.querySelector(':scope > img');
  const offer = document.getElementById('wealthsimple-referral');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const hover = matchMedia('(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)');
  let frame = 0;
  let lens;
  let pointerX = 0;
  let pointerY = 0;
  const introEvents = new AbortController();
  let artVisibility;

  function finishIntro() {
    artVisibility?.disconnect();
    introEvents.abort();
  }

  async function playIntro() {
    const { signal } = introEvents;
    if (!motion.matches || location.hash || signal.aborted) return;
    if (document.hidden) {
      document.addEventListener('visibilitychange', playIntro, { once: true, signal });
      return;
    }
    hero.classList.add('af-hero-enter');

    // The reflection belongs to the photograph. Let text and links paint first.
    try {
      await image.decode();
    } catch {
      finishIntro();
      return;
    }
    if (signal.aborted) return;
    let inView = false;
    function revealArtwork() {
      if (!inView || document.hidden || signal.aborted) return;
      art.classList.add('af-art-enter');
      finishIntro();
    }
    artVisibility = new IntersectionObserver(([entry]) => {
      inView = entry.intersectionRatio >= .25;
      revealArtwork();
    }, { threshold: .25 });
    artVisibility.observe(art);
    document.addEventListener('visibilitychange', revealArtwork, { signal });
  }

  function resetPointer() {
    cancelAnimationFrame(frame);
    frame = 0;
    art.classList.remove('af-art-following');
  }

  function paintPointer() {
    frame = 0;
    const rect = art.getBoundingClientRect();
    const x = pointerX - rect.left;
    const y = pointerY - rect.top;
    if (x < 0 || x > rect.width || y < 0 || y > rect.height) {
      resetPointer();
      return;
    }
    if (!lens) {
      lens = document.createElement('span');
      lens.className = 'af-ribbon-loupe';
      lens.setAttribute('aria-hidden', 'true');
      // Reuse the responsive image so the magnified crop also follows changes in viewport size.
      const detail = image.cloneNode(false);
      detail.removeAttribute('fetchpriority');
      lens.append(detail);
      image.after(lens);
    }
    art.style.setProperty('--lens-x', x + 'px');
    art.style.setProperty('--lens-y', y + 'px');
    art.style.setProperty('--drift-x', ((x / rect.width - .5) * 16).toFixed(2) + 'px');
    art.style.setProperty('--drift-y', ((y / rect.height - .5) * 12).toFixed(2) + 'px');
    art.classList.add('af-art-following');
  }

  function trackPointer(event) {
    if (!hover.matches || event.pointerType !== 'mouse') return;
    pointerX = event.clientX;
    pointerY = event.clientY;
    if (!frame) frame = requestAnimationFrame(paintPointer);
  }

  function updateMotion() {
    if (!motion.matches) {
      finishIntro();
      hero.classList.remove('af-hero-enter');
      art.classList.remove('af-art-enter');
    }
    resetPointer();
  }

  motion.addEventListener('change', updateMotion);
  hover.addEventListener('change', resetPointer);
  art.addEventListener('pointermove', trackPointer, { passive: true });
  art.addEventListener('pointerleave', resetPointer);
  art.addEventListener('pointercancel', resetPointer);
  hero.addEventListener('keydown', resetPointer);
  window.addEventListener('blur', resetPointer);
  window.addEventListener('scroll', resetPointer, { passive: true });
  window.addEventListener('resize', resetPointer);
  document.addEventListener('visibilitychange', resetPointer);

  // The first-visit dialog resolves on DOMContentLoaded. Give the cover its
  // entrance when the visitor can see it, and respect deep links into the page.
  document.addEventListener('DOMContentLoaded', () => {
    if (location.hash || !motion.matches) return;
    const once = { once: true, signal: introEvents.signal };
    window.addEventListener('hashchange', finishIntro, once);
    window.addEventListener('pagehide', finishIntro, once);
    if (offer.open) offer.addEventListener('close', playIntro, once);
    else playIntro();
  }, { once: true });
})();
