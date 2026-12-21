(() => {
  'use strict';

  const cover = document.querySelector('.af-cover-index');
  const hero = cover.querySelector('.af-home-hero');
  const header = document.querySelector('.site-nav');
  const menu = cover.querySelector('.af-jump');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const mouse = matchMedia('(any-hover: hover) and (any-pointer: fine)');
  const gallery = cover.querySelector('.af-gallery');
  const photos = cover.querySelector('.af-frames');
  const heading = cover.querySelector('#home-title');
  const openingLine = heading.firstElementChild;
  const endings = [...hero.querySelectorAll('[data-ending]')];
  const stories = [...cover.querySelectorAll('.af-story')];
  const notice = cover.querySelector('.af-cover-notice');
  const frames = ['coast', 'surf', 'summit'];
  const first = photos.querySelector('img');
  let current = 0;
  let requested = 0;
  let gesture;
  let pointerFrame;

  // Some translation widgets replace the entire heading. Leave their
  // translation intact, then reattach the original lines for local languages.
  function restoreLines() {
    const language = document.documentElement.dataset.translationTarget;
    if ((language === 'en' || language === 'fr') && !heading.contains(openingLine)) {
      heading.replaceChildren(openingLine, ' ', endings[current]);
    }
  }
  document.addEventListener('af:languagechange', restoreLines);
  new MutationObserver(restoreLines).observe(heading, { childList: true });

  function dragDirection(dx, dy) {
    return Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.75 ? -Math.sign(dx) : 0;
  }

  function syncHeader() {
    header.classList.toggle('af-at-top', window.scrollY < 6);
    if (menu.open) positionMenu();
  }
  syncHeader();
  window.addEventListener('scroll', syncHeader, { passive: true });

  // Move the photograph independently of the copy and the slide reveal.
  // Only a real mouse should activate this on hybrid touchscreens.
  function followPointer(event) {
    if (event.pointerType !== 'mouse' || !mouse.matches || !motion.matches) return;
    if (event.target.closest('a, button') || menu.open || header.querySelector('[open], [aria-expanded="true"]')) {
      releasePhoto();
      return;
    }
    cancelAnimationFrame(pointerFrame);
    pointerFrame = requestAnimationFrame(() => {
      const rect = hero.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
      // Follow the grab directly during a drag, and pan toward the pointer
      // otherwise. Keep the face in frame on narrow windows.
      const travel = rect.width < 1024 ? 4 : 8;
      let pan = (0.5 - x) * travel;
      if (gesture?.id === event.pointerId) {
        const dx = event.clientX - gesture.x;
        const start = (0.5 - (gesture.x - rect.left) / rect.width) * travel;
        pan = Math.max(-travel / 2, Math.min(travel / 2, start + dx / rect.width * 40));
        gallery.dataset.drag = String(dragDirection(dx, event.clientY - gesture.y));
      }
      photos.style.setProperty('--pan-x', pan + '%');
      photos.style.setProperty('--pan-y', (0.5 - y) * 7.6 + '%');
      photos.style.setProperty('--light-x', x * 100 + '%');
      photos.style.setProperty('--light-y', y * 100 + '%');
      photos.classList.add('is-following');
    });
  }

  function releasePhoto() {
    cancelAnimationFrame(pointerFrame);
    photos.classList.remove('is-following');
  }

  function cancelGesture() {
    gesture = null;
    delete gallery.dataset.drag;
    hero.classList.remove('is-dragging');
    releasePhoto();
  }

  hero.addEventListener('pointermove', followPointer, { passive: true });
  hero.addEventListener('pointerleave', releasePhoto);
  hero.addEventListener('pointercancel', cancelGesture);
  hero.addEventListener('lostpointercapture', cancelGesture);
  window.addEventListener('blur', cancelGesture);
  window.addEventListener('scroll', releasePhoto, { passive: true });
  window.addEventListener('resize', cancelGesture);
  window.addEventListener('keydown', releasePhoto);
  mouse.addEventListener('change', cancelGesture);

  // Hold the one-time entrance until the first-visit dialog is out of the way.
  document.addEventListener('DOMContentLoaded', () => {
    const play = () => {
      if (motion.matches && !location.hash && window.scrollY < 6) hero.classList.add('af-hero-enter');
    };
    const offer = document.getElementById('wealthsimple-referral');
    if (offer?.open) offer.addEventListener('close', play, { once: true });
    else play();
  }, { once: true });

  // Keep the quick links in the visible space above or below their trigger.
  function positionMenu() {
    const bounds = menu.querySelector('summary').getBoundingClientRect();
    const above = bounds.top - header.getBoundingClientRect().bottom - 18;
    const below = window.innerHeight - bounds.bottom - 18;
    const list = menu.querySelector('nav');
    const opensDown = above < list.scrollHeight + 2 && below > above;
    menu.toggleAttribute('data-below', opensDown);
    list.style.maxHeight = Math.max(44, Math.floor(opensDown ? below : above)) + 'px';
  }
  // Position before the first paint, including keyboard activation.
  new MutationObserver(() => {
    if (menu.open) {
      releasePhoto();
      positionMenu();
    }
  }).observe(menu, { attributes: true, attributeFilter: ['open'] });
  window.addEventListener('resize', () => { if (menu.open) positionMenu(); });
  document.addEventListener('af:copyready', () => { if (menu.open) positionMenu(); });
  const closeMenu = () => { menu.open = false; };
  document.addEventListener('pointerdown', event => {
    if (menu.open && !menu.contains(event.target)) closeMenu();
  });
  menu.addEventListener('click', event => {
    if (event.target.closest('a')) closeMenu();
  });
  menu.addEventListener('focusout', event => {
    if (event.relatedTarget && !menu.contains(event.relatedTarget)) closeMenu();
  });
  menu.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.open) {
      closeMenu();
      menu.querySelector('summary').focus();
    }
  });
  for (const link of cover.querySelectorAll('.af-ribbon-link')) {
    link.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse') link.setAttribute('data-intent', '');
    });
    link.addEventListener('pointerleave', () => link.removeAttribute('data-intent'));
  }

  // Load only the selected photograph. Keep the previous story fully usable
  // throughout the download, including on a slow connection or a failed request.
  const images = [first];
  async function prepare(index) {
    if (!images[index]) {
      const img = new Image(first.width, first.height);
      img.alt = '';
      img.sizes = first.sizes;
      img.srcset = first.srcset.replaceAll('cover-coast-', 'cover-' + frames[index] + '-');
      img.src = first.src.replace('cover-coast-', 'cover-' + frames[index] + '-');
      images[index] = img;
    }
    const photo = images[index];
    await photo.decode();
    return photo;
  }

  function stopMotion() {
    hero.classList.remove('af-hero-enter');
    for (const animation of hero.getAnimations({ subtree: true })) {
      if (animation.effect?.target !== photos) animation.cancel();
    }
    for (const img of images) img?.classList.remove('is-exiting');
  }
  motion.addEventListener('change', () => {
    cancelGesture();
    stopMotion();
  });

  function display(index, next, direction) {
    stopMotion();
    const old = images[current];
    if (!next.isConnected) photos.append(next);
    old.classList.remove('is-current');
    next.classList.add('is-current');

    // Keep real text nodes (and their translations) on every switch.
    const hasLines = heading.contains(openingLine);
    if (hasLines) stories[current].prepend(endings[current]);
    stories[current].hidden = true;
    const ending = endings[index];
    if (hasLines) heading.append(ending);
    stories[index].hidden = false;
    current = index;
    cover.dataset.frame = String(index);
    cover.style.setProperty('--progress', (index + 1) / frames.length);
    cover.querySelector('[data-current]').textContent = String(index + 1).padStart(2, '0');

    if (motion.matches) {
      old.classList.add('is-exiting');
      const easing = 'cubic-bezier(.2,.78,.17,1)';
      const reveal = direction > 0 ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)';
      const animation = next.animate([
        { clipPath: reveal, transform: 'scale(1.045)' },
        { clipPath: 'inset(0 0 0 0)', transform: 'scale(1)' },
      ], { duration: 850, easing });
      animation.onfinish = () => old.classList.remove('is-exiting');
      if (hasLines) ending.animate([
        { opacity: 0, transform: 'translateY(' + direction * .28 + 'em)', clipPath: 'inset(-20% -10% 38%)' },
        { opacity: 1, transform: 'none', clipPath: 'inset(-20% -10% -40%)' },
      ], { duration: 520, easing });
      stories[index].animate([{ opacity: 0, transform: 'translateY(9px)' }, { opacity: 1, transform: 'none' }],
        { duration: 420, delay: 95, easing, fill: 'backwards' });
    }
  }

  async function step(direction) {
    requested = (requested + direction + frames.length) % frames.length;
    const index = requested;
    notice.textContent = '';
    if (index === current) {
      gallery.removeAttribute('aria-busy');
      return;
    }
    gallery.setAttribute('aria-busy', 'true');
    let next;
    try {
      next = await prepare(index);
    } catch {
      images[index] = null;
      if (requested === index) {
        requested = current;
        gallery.removeAttribute('aria-busy');
        notice.textContent = document.documentElement.lang.startsWith('fr')
          ? 'Impossible de charger cette photo. Réessayez.' : 'Could not load this photo. Please try again.';
      }
      return;
    }
    if (requested !== index || current === index) return;
    display(index, next, direction);
    gallery.removeAttribute('aria-busy');
  }

  gallery.addEventListener('click', event => {
    const button = event.target.closest('[data-step]');
    if (button) step(Number(button.dataset.step));
  });
  gallery.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    step(event.key === 'ArrowRight' ? 1 : -1);
  });
  gallery.hidden = false;

  // Mouse drags start only on the exposed photo, leaving text selectable.
  // Vertical swipes and pinch zoom stay native.
  hero.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || event.target.closest('a,button')) {
      cancelGesture();
      return;
    }
    if (event.pointerType === 'mouse') {
      if (event.target !== hero || !mouse.matches) return;
      // Starting on the photo must not select the adjacent headline and
      // turn the next gesture into a native text drag.
      event.preventDefault();
      hero.setPointerCapture(event.pointerId);
      hero.classList.add('is-dragging');
    } else {
      releasePhoto();
      if (event.pointerType !== 'touch') return;
    }
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  hero.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    cancelGesture();
    const direction = dragDirection(dx, dy);
    if (direction) step(direction);
  });
})();
