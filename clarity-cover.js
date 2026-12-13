(() => {
  const hero = document.querySelector('.af-home-hero');
  const art = hero.querySelector('.af-hero-art');
  const image = art.querySelector(':scope > img');
  const fold = art.querySelector('#af-ribbon-fold');
  const sweep = art.querySelector('.af-fold-sweep');
  const offer = document.getElementById('wealthsimple-referral');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const hover = matchMedia('(any-hover: hover) and (any-pointer: fine)');
  // Fractions of the photographed edge: lower loop, upright fold, upper arch.
  const folds = { spending: [.02, .43], saving: [.43, .69], investing: [.69, .98] };
  let frame = 0;
  let lens;
  let pointerInside = false;
  let activeLink;
  let sweepAnimation;
  let foldLength = 0;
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

  function showTopic(link, fraction = .5) {
    const changed = link !== activeLink;
    if (changed) {
      sweepAnimation?.cancel();
      activeLink?.removeAttribute('data-ribbon-engaged');
      activeLink = link;
      link?.setAttribute('data-ribbon-engaged', '');
    }
    if (!link || !motion.matches) {
      delete art.dataset.ribbonActive;
      return;
    }
    const topic = link.dataset.ribbonTopic;
    const [start, end] = folds[topic];
    if (changed) {
      sweepAnimation = sweep.animate([
        { strokeDashoffset: String(-start), opacity: 0 },
        { opacity: 1, offset: .18 },
        { opacity: .9, offset: .65 },
        { strokeDashoffset: String(-end), opacity: 0 },
      ], { duration: 1100, iterations: 2, easing: 'ease-in-out' });
    }
    if (art.dataset.ribbonActive !== topic) art.dataset.ribbonActive = topic;
    const position = start + (end - start) * fraction;
    art.style.setProperty('--ribbon-position', position.toFixed(4));
    return position;
  }

  function clearPointer(nextLink) {
    cancelAnimationFrame(frame);
    frame = 0;
    pointerInside = false;
    art.classList.remove('af-art-following');
    showTopic(nextLink);
  }

  function resetPointer() {
    clearPointer(null);
  }

  function releasePointer() {
    clearPointer(document.hasFocus() ? art.querySelector('[data-ribbon-topic]:focus-visible') : null);
  }

  function paintPointer() {
    frame = 0;
    const rect = art.getBoundingClientRect();
    const x = pointerX - rect.left;
    const y = pointerY - rect.top;
    const target = document.elementFromPoint(pointerX, pointerY);
    if (!art.contains(target) || !rect.width || !rect.height) {
      releasePointer();
      return;
    }
    const pointerLink = target.closest('[data-ribbon-topic]');
    const overMarker = Boolean(target.closest('.af-ribbon-marker'));
    let position;
    if (pointerLink) {
      const bounds = pointerLink.getBoundingClientRect();
      const along = (pointerX - bounds.left) / bounds.width;
      const height = 1 - y / rect.height;
      position = showTopic(pointerLink, Math.max(0, Math.min(1, along * .8 + height * .2)));
    } else {
      showTopic(null);
    }
    if (!motion.matches) return;
    if (!lens) {
      lens = document.createElement('span');
      lens.className = 'af-ribbon-loupe';
      lens.setAttribute('aria-hidden', 'true');
      // Reuse the responsive image so the magnified crop also follows changes in viewport size.
      const detail = image.cloneNode(false);
      detail.removeAttribute('fetchpriority');
      const glass = document.createElement('span');
      glass.className = 'af-loupe-scene';
      glass.append(detail);
      lens.append(glass);
      image.after(lens);
    }
    let sampleX = x;
    let sampleY = y;
    if (position !== undefined) {
      // Inspect the lit fold even when the pointer is over the space inside a loop.
      foldLength ||= fold.getTotalLength();
      const point = fold.getPointAtLength(position * foldLength);
      const source = fold.ownerSVGElement.viewBox.baseVal;
      const scale = Math.max(rect.width / source.width, rect.height / source.height);
      const [alignX, alignY] = getComputedStyle(image).objectPosition.split(' ').map(percent => parseFloat(percent) / 100);
      sampleX = point.x * scale + (rect.width - source.width * scale) * alignX;
      sampleY = point.y * scale + (rect.height - source.height * scale) * alignY;
    }
    art.style.setProperty('--sample-x', -sampleX + 'px');
    art.style.setProperty('--sample-y', -sampleY + 'px');
    lens.style.setProperty('--scene-width', rect.width + 'px');
    lens.style.setProperty('--scene-height', rect.height + 'px');
    // Give the expanded topic card some space around the cursor.
    const offsetY = overMarker ? (y < rect.height / 2 ? 1 : -1) * Math.min(76, rect.height * .17) : 0;
    art.style.setProperty('--lens-x', x + 'px');
    art.style.setProperty('--lens-y', y + offsetY + 'px');
    const dx = 2 * x / rect.width - 1;
    const dy = 2 * y / rect.height - 1;
    art.style.setProperty('--drift-x', (-dx * 2.2).toFixed(2) + '%');
    art.style.setProperty('--drift-y', (-dy * 1.8).toFixed(2) + '%');
    art.style.setProperty('--ribbon-tilt', `${dy.toFixed(3)} ${(-dx).toFixed(3)} 0 ${(Math.hypot(dx, dy) * 3.5).toFixed(2)}deg`);
    art.classList.add('af-art-following');
  }

  function trackPointer(event) {
    if (!hover.matches || event.pointerType !== 'mouse') return;
    pointerInside = true;
    pointerX = event.clientX;
    pointerY = event.clientY;
    if (!frame) frame = requestAnimationFrame(paintPointer);
  }

  function refreshPointer() {
    // Scrolling can move a different link under a stationary mouse.
    if (pointerInside && !frame) frame = requestAnimationFrame(paintPointer);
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
  art.addEventListener('pointerenter', trackPointer, { passive: true });
  art.addEventListener('pointerleave', releasePointer);
  art.addEventListener('pointercancel', resetPointer);
  art.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse') resetPointer();
  });
  art.addEventListener('focusin', event => {
    if (event.target.matches('[data-ribbon-topic]:focus-visible')) {
      resetPointer();
      showTopic(event.target);
    }
  });
  art.addEventListener('focusout', resetPointer);
  hero.addEventListener('keydown', () => {
    if (art.classList.contains('af-art-following')) resetPointer();
  });
  window.addEventListener('blur', resetPointer);
  window.addEventListener('scroll', refreshPointer, { passive: true });
  window.addEventListener('resize', refreshPointer);
  document.addEventListener('visibilitychange', resetPointer);

  // The first-visit dialog resolves on DOMContentLoaded. Give the cover its
  // entrance when the visitor can see it, and respect deep links into the page.
  document.addEventListener('DOMContentLoaded', () => {
    if (location.hash || !motion.matches) return;
    const once = { once: true, signal: introEvents.signal };
    window.addEventListener('hashchange', finishIntro, once);
    window.addEventListener('pagehide', finishIntro, once);
    if (offer?.open) offer.addEventListener('close', playIntro, once);
    else playIntro();
  }, { once: true });
})();
