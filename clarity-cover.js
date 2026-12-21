(() => {
  'use strict';

  const cover = document.querySelector('.af-cover-index');
  const hero = cover.querySelector('.af-home-hero');
  const header = document.querySelector('.site-nav');
  const menu = cover.querySelector('.af-jump');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const gallery = cover.querySelector('.af-gallery');
  const photos = cover.querySelector('.af-frames');
  const heading = cover.querySelector('#home-title');
  const stories = [...cover.querySelectorAll('.af-story')];
  const notice = cover.querySelector('.af-cover-notice');
  const frames = ['coast', 'surf', 'summit'];
  const first = photos.querySelector('img');
  let current = 0;
  let requested = 0;
  let gesture;

  function syncHeader() {
    header.classList.toggle('af-at-top', window.scrollY < 6);
  }
  syncHeader();
  window.addEventListener('scroll', syncHeader, { passive: true });

  // Hold the one-time entrance until the first-visit dialog is out of the way.
  document.addEventListener('DOMContentLoaded', () => {
    const play = () => {
      if (motion.matches && !location.hash && window.scrollY < 6) hero.classList.add('af-hero-enter');
    };
    const offer = document.getElementById('wealthsimple-referral');
    if (offer?.open) offer.addEventListener('close', play, { once: true });
    else play();
  }, { once: true });

  // A page jump stays available with a native disclosure, even without JS.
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
    for (const animation of hero.getAnimations({ subtree: true })) animation.cancel();
    for (const img of images) img?.classList.remove('is-exiting');
  }
  motion.addEventListener('change', stopMotion);

  function display(index, next, direction) {
    stopMotion();
    const old = images[current];
    if (!next.isConnected) photos.append(next);
    old.classList.remove('is-current');
    next.classList.add('is-current');

    // Keep real text nodes (and their translations) on every switch.
    stories[current].prepend(heading.querySelector('[data-ending]'));
    stories[current].hidden = true;
    const ending = stories[index].querySelector('[data-ending]');
    heading.append(ending);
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
      ending.animate([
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

  // Horizontal swipes change the scene. Vertical swipes and pinch zoom stay native.
  hero.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.pointerType !== 'touch' || event.target.closest('a,button')) {
      gesture = null;
      return;
    }
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  hero.addEventListener('pointercancel', () => { gesture = null; });
  hero.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    gesture = null;
    if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.75) step(dx < 0 ? 1 : -1);
  });
})();
