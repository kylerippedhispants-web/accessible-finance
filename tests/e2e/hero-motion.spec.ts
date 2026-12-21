import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ context, baseURL, page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const origin = new URL(baseURL!).origin;
  await context.route('**/*', (route) => (
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort()
  ));
  // Record the actual animation start, including short entrances that finish before goto resolves.
  await page.addInitScript(() => {
    document.addEventListener('animationstart', (event) => {
      const hero = event.target instanceof Element && event.target.closest('.af-home-hero.af-hero-enter');
      if (hero) hero.setAttribute('data-observed-entrance', 'true');
    });
  });
});

test('the first scene is immediate and later photos load only on request', async ({ page }) => {
  const photos: string[] = [];
  page.on('request', request => {
    if (/\/assets\/cover-(coast|surf|summit)-/.test(request.url())) photos.push(request.url());
  });
  await page.goto('/');
  const heading = page.locator('#home-title');
  const next = page.getByRole('button', { name: 'Next goal' });
  await expect(page.locator('.af-home-hero')).toHaveAttribute('data-observed-entrance', 'true');
  await expect(heading).toHaveText('Make room for living.');
  expect(photos).toHaveLength(1);
  expect(photos[0]).toContain('/cover-coast-');

  await next.press('Enter');
  await expect(heading).toHaveAccessibleName('Make room for a break.');
  await expect(next).toBeFocused();
  await expect(page.locator('.af-frames img.is-current')).toHaveAttribute('src', /cover-surf-/);
  await expect(page.locator('.af-home-hero').getByRole('link', { name: 'Plan my spending' })).toHaveAttribute('href', /cash-flow\.html\?edition=ca/);
  await next.press('ArrowRight');
  await expect(heading).toHaveText('Make room to grow.');
  await expect(page.locator('.af-frames img.is-current')).toHaveAttribute('src', /cover-summit-/);
  await expect(page.locator('.af-home-hero').getByRole('link', { name: 'Try the FIRE planner', exact: true })).toHaveAttribute('href', /fire\.html#fire-calculator$/);
  await next.press('Space');
  await expect(heading).toHaveText('Make room for living.');
  await next.press('ArrowLeft');
  await expect(heading).toHaveText('Make room to grow.');
  await expect(page.locator('.af-frames .is-exiting')).toHaveCount(0);
  await expect(page.locator('.af-frames .is-current')).toHaveCount(1);
  expect(photos).toHaveLength(3);
});

test('a late image response cannot replace a more recent choice', async ({ page }) => {
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/cover-surf-*.webp', async route => {
    await waiting;
    await route.continue();
  });
  await page.goto('/');
  const next = page.getByRole('button', { name: 'Next goal' });
  const request = page.waitForRequest(/cover-surf-/);
  try {
    await next.click();
    await request;
    await expect(page.locator('#home-title')).toHaveText('Make room for living.');
    await next.click();
    await expect(page.locator('#home-title')).toHaveText('Make room to grow.');
  } finally {
    release();
  }
  await (await request).response();
  await expect(page.locator('.af-frames .is-exiting')).toHaveCount(0);
  await expect(page.locator('#home-title')).toHaveText('Make room to grow.');
});

test('a failed scene leaves the current links usable and supports retry', async ({ page }) => {
  const route = '**/cover-surf-*.webp';
  await page.route(route, intercepted => intercepted.abort());
  await page.goto('/');
  const next = page.getByRole('button', { name: 'Next goal' });
  await next.click();
  await expect(page.locator('.af-cover-notice')).toContainText('Please try again');
  await expect(page.getByRole('link', { name: 'Find my starting point' })).toBeVisible();
  await page.unroute(route);
  await next.click();
  await expect(page.locator('#home-title')).toHaveText('Make room for a break.');
});

test('the photo follows the mouse, keeps the copy still and resets outside the hero', async ({ page }) => {
  await page.goto('/');
  const hero = page.locator('.af-home-hero');
  const photo = hero.locator('.af-frames');
  const heading = page.locator('#home-title');
  await hero.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(a => a.finished)));
  const position = await heading.boundingBox();
  const pan = () => photo.evaluate(el => parseFloat(getComputedStyle(el).translate));
  await page.mouse.move(1170, 280);
  await expect.poll(pan).toBeLessThan(0);
  await expect(photo).toHaveCSS('scale', '1.11');
  await expect.poll(pan).toBeLessThan(-2);
  await page.mouse.move(315, 240);
  await expect.poll(pan).toBeGreaterThan(2);
  expect(await heading.boundingBox()).toEqual(position);
  await expect(heading).toHaveText('Make room for living.');
  await page.mouse.move(5, 5);
  await expect(photo).toHaveCSS('translate', 'none');
  await expect(photo).toHaveCSS('scale', 'none');
});

test('a sideways mouse drag changes goals while a click or a short drag does not', async ({ page }) => {
  await page.goto('/us/index.html');
  const heading = page.locator('#home-title');
  await page.mouse.click(1050, 285);
  await page.mouse.down();
  await page.mouse.move(1038, 290);
  await page.mouse.up();
  await expect(heading).toHaveText('Make room for living.');
  await page.mouse.down();
  await page.mouse.move(825, 300, { steps: 6 });
  await expect(page.locator('.af-gallery')).toHaveAttribute('data-drag', '1');
  await page.mouse.up();
  await expect(page.locator('.af-gallery')).not.toHaveAttribute('data-drag');
  await expect(heading).toHaveText('Make room for a break.');
  expect(await page.evaluate(() => window.getSelection()?.isCollapsed)).toBe(true);
  await page.mouse.down();
  await page.mouse.move(1100, 305, { steps: 6 });
  await page.mouse.up();
  await expect(heading).toHaveText('Make room for living.');
});

test('a mouse previews a topic without changing the scene or starting navigation', async ({ page }) => {
  await page.goto('/');
  for (const link of await page.locator('.af-ribbon-link').all()) {
    await link.hover();
    await expect(link.locator('.af-ribbon-preview')).toHaveCSS('opacity', '1');
    await expect(link.locator('.af-ribbon-action')).toHaveCSS('opacity', '0');
    await page.mouse.move(2, 2);
    await expect(link.locator('.af-ribbon-action')).toHaveCSS('opacity', '1');
  }
  await expect(page.locator('#home-title')).toHaveText('Make room for living.');
});

test('the page shortcuts support Escape and close after a jump', async ({ page }) => {
  await page.goto('/');
  const jump = page.locator('.af-jump summary');
  await jump.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.locator('.af-jump a').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(jump).toBeFocused();
  await jump.press('Enter');
  await page.locator('.af-jump a[href="#glossary"]').press('Enter');
  await expect(page.locator('#glossary')).toBeInViewport();
  await expect(page.locator('.af-jump-list')).toBeHidden();
});

test('the page shortcuts open below the trigger when the header would cover them', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 600 });
  await page.goto('/');
  const toggle = page.locator('.af-jump summary');
  await toggle.evaluate(node => window.scrollBy(0, node.getBoundingClientRect().top - 160));
  await toggle.click();
  const links = page.locator('.af-jump-list a');
  await expect(links.first()).toBeInViewport({ ratio: 1 });
  await expect(links.last()).toBeInViewport({ ratio: 1 });
  const bounds = await toggle.boundingBox();
  expect((await links.first().boundingBox())!.y).toBeGreaterThan(bounds!.y + bounds!.height);
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
});

test('tabbing previews each topic and Enter follows the focused link', async ({ page }) => {
  await page.goto('/');
  const art = page.locator('.af-hero-art');
  await page.getByRole('link', { name: 'Browse the guides', exact: true }).first().focus();
  for (const topic of ['spending', 'saving', 'investing']) {
    const link = art.locator(`[data-ribbon-topic="${topic}"]`);
    await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
    await expect(link.locator('.af-ribbon-preview')).toHaveCSS('opacity', '1');
    await expect(link.locator('.af-ribbon-preview')).toBeVisible();
    await expect(link).toHaveAccessibleDescription(await link.locator('.af-ribbon-preview').innerText());
  }
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/start-here(?:\.html)?#investing$/);
  await expect(page.locator('#investing-title')).toBeInViewport();
});

test('reduced motion keeps keyboard navigation available with a stationary hero', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const hero = page.locator('.af-home-hero');
  await page.mouse.move(1090, 310);
  await expect(hero.locator('.af-frames')).toHaveCSS('scale', 'none');
  await expect(hero.locator('.af-frames')).toHaveCSS('translate', 'none');
  const art = page.locator('.af-hero-art');
  const next = page.getByRole('button', { name: 'Next goal' });
  await next.click();
  await expect(page.locator('#home-title')).toHaveText('Make room for a break.');
  await expect(page.locator('.af-frames .is-exiting')).toHaveCount(0);
  await expect(page.locator('.af-frames .is-current')).toHaveCSS('transform', 'none');
  await page.getByRole('button', { name: 'Previous goal' }).click();
  await expect(page.locator('#home-title')).toHaveText('Make room for living.');
  await expect(hero).not.toHaveAttribute('data-observed-entrance', 'true');
  await hero.getByRole('link', { name: 'Browse the guides' }).focus();
  await page.keyboard.press('Tab');
  await expect(art.getByRole('link', { name: /Spending/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#af-flow-title')).toBeInViewport();
});

for (const path of ['/', '/us/index.html']) {
  test('the two-line headline clears the paragraph and topic links on ' + path, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 375, 768, 832, 833, 1200, 1600, 1920, 2560]) {
      await page.setViewportSize({ width, height: 900 });
      const layout = await page.locator('#home-title').evaluate(title => {
        const size = parseFloat(getComputedStyle(title).fontSize);
        const lines = Array.from(title.children, line => line.getBoundingClientRect());
        const art = document.querySelector('.af-hero-art')!.getBoundingClientRect();
        const box = title.getBoundingClientRect();
        const buttons = Array.from(document.querySelectorAll('.hero-actions a'), link => link.getBoundingClientRect());
        return {
          singleLines: lines.every(line => line.height < size * 1.2),
          clearance: (title.nextElementSibling!.getBoundingClientRect().top - lines[1].bottom) / size,
          separate: box.right <= art.left || box.bottom <= art.top,
          buttonsAligned: buttons[0].top === buttons[1].top,
        };
      });
      expect(layout.singleLines, String(width)).toBe(true);
      expect(layout.clearance, String(width)).toBeGreaterThanOrEqual(.3);
      expect(layout.separate, String(width)).toBe(true);
      if (width >= 768) expect(layout.buttonsAligned, String(width)).toBe(true);
    }
  });
}

test('text and links are ready while the photograph is loading', async ({ page }) => {
  let releaseImage!: () => void;
  const gate = new Promise<void>(resolve => { releaseImage = resolve; });
  await page.route('**/cover-coast-*.webp', async route => {
    await gate;
    await route.continue();
  });
  const art = page.locator('.af-hero-art');
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.af-home-hero')).toHaveAttribute('data-observed-entrance', 'true');
    await expect(page.locator('.af-frames .is-current')).toBeAttached();
    const link = art.getByRole('link', { name: /Spending/ });
    await link.focus();
    await expect(link).toBeFocused();
  } finally {
    releaseImage();
  }
  await expect.poll(() => page.locator('.af-frames .is-current').evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
});

test('following a section link skips the intro even when scrolling back to the cover', async ({ page }) => {
  await page.goto('/#flow-example');
  await expect(page.locator('#af-flow-title')).toBeInViewport();
  const art = page.locator('.af-hero-art');
  await art.scrollIntoViewIfNeeded();
  await expect(art).toBeInViewport();
  await expect(page.locator('.af-home-hero')).not.toHaveClass(/\baf-hero-enter\b/);
});

test.describe('touchscreen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  for (const [path, destination] of [
    ['/', /\/start-here(?:\.html)?#investing$/],
    ['/us/index.html', /\/us\/fire(?:\.html)?#fire-planner$/],
  ] as const) {
    test('topic taps leave the photo clear on ' + path, async ({ page }) => {
      await page.goto(path);
      const links = page.locator('.af-ribbon-link');
      await expect(links).toHaveCount(3);
      const tapHighlight = await page.evaluate(() => CSS.supports('-webkit-tap-highlight-color', 'transparent'));
      for (const link of await links.all()) {
        await expect(link).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        if (tapHighlight) {
          await expect(link).toHaveCSS('-webkit-tap-highlight-color', 'rgba(0, 0, 0, 0)');
          await expect(link.locator('.af-ribbon-marker')).toHaveCSS('-webkit-tap-highlight-color', 'rgba(0, 0, 0, 0)');
        }
      }
      await page.locator('[data-ribbon-topic="investing"] .af-ribbon-marker').tap();
      await expect(page).toHaveURL(destination);
    });
  }

  test('an intentional horizontal swipe changes the goal, while scrolling leaves it alone', async ({ page }) => {
    await page.goto('/');
    const client = await page.context().newCDPSession(page);
    async function swipe(dx: number, dy: number) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 210, y: 400 }] });
      for (let i = 1; i <= 5; i++) {
        await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 210 + i * dx / 5, y: 400 + i * dy / 5 }] });
      }
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await swipe(-130, 10);
    await expect(page.locator('#home-title')).toHaveText('Make room for a break.');
    await swipe(120, 5);
    await expect(page.locator('#home-title')).toHaveText('Make room for living.');
    await swipe(5, -120);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
    await expect(page.locator('#home-title')).toHaveText('Make room for living.');
  });

  for (const path of ['/', '/us/index.html']) {
    test('French goals keep the controls stationary and the correct edition on ' + path, async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('accessibleFinanceLanguage', 'fr'));
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('lang', 'fr-CA');
      await page.evaluate(() => document.fonts.ready);
      const next = page.getByRole('button', { name: 'Objectif suivant' });
      const position = () => next.evaluate(node => Math.round(node.getBoundingClientRect().top));
      const origin = await position();
      await next.tap();
      await expect(page.locator('#home-title')).toHaveText('Faites place au repos.');
      expect(await position()).toBe(origin);
      const destination = page.locator('.af-home-hero').getByRole('link', { name: 'Faire mon budget' });
      await expect(destination).toHaveAttribute('href', new RegExp('edition=' + (path === '/' ? 'ca' : 'us') + '$'));
      await next.tap();
      await expect(page.locator('#home-title')).toHaveText('Faites place à l’avenir.');
      const fire = page.locator('.af-home-hero').getByRole('link', { name: 'Planificateur FIRE', exact: true });
      await expect(fire).toHaveAttribute('href', path === '/' ? 'fire.html#fire-calculator' : 'fire.html#fire-planner');
      await expect(page.locator('.af-story:not([hidden]) .hero-sub')).toContainText('indépendance financière');
      expect(await position()).toBe(origin);
      await next.tap();
      await expect(page.locator('#home-title')).toHaveText('Faites place à la vie.');
      expect(await position()).toBe(origin);
    });
  }

  test('the first tap on Spending opens the chart', async ({ page }) => {
    await page.goto('/');
    await page.locator('.af-hero-art').getByRole('link', { name: /Spending/ }).locator('strong').tap();
    await expect(page.locator('#af-flow-title')).toBeInViewport();
  });
});

test.describe('first visit', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('the entrance waits until the visitor dismisses the referral', async ({ page }) => {
    await page.goto('/');
    const hero = page.locator('.af-home-hero');
    const offer = page.getByRole('dialog', { name: 'New to Wealthsimple?' });
    await expect(offer).toBeVisible();
    await expect(hero).not.toHaveClass(/\baf-hero-enter\b/);
    await expect(hero).not.toHaveAttribute('data-observed-entrance', 'true');
    await offer.getByRole('button', { name: 'Continue to Accessible Finance' }).click();
    await expect(offer).toBeHidden();
    await expect(hero).toHaveAttribute('data-observed-entrance', 'true');
    await expect(hero.locator('.af-frames img.is-current')).toBeVisible();
    await expect(hero.getByRole('heading', { level: 1 })).toBeFocused();
  });
});
