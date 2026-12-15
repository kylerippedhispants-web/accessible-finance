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

test('the returning visitor sees the entrance and the ribbon follows and releases the pointer', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.af-home-hero')).toHaveAttribute('data-observed-entrance', 'true');
  const art = page.locator('.af-hero-art');
  const image = art.locator(':scope > img');
  await page.mouse.move(2, 2);
  const restingPosition = await image.evaluate((node) => getComputedStyle(node).translate);
  await art.locator('.af-ribbon-marker').last().hover();
  await expect(art).toHaveClass(/\baf-art-following\b/);
  const loupe = art.locator('.af-ribbon-loupe');
  await expect(loupe).toHaveCSS('pointer-events', 'none');
  await expect.poll(() => loupe.evaluate((node) => Number(getComputedStyle(node).opacity))).toBeGreaterThan(0);
  await expect.poll(() => image.evaluate((node) => getComputedStyle(node).translate)).not.toBe(restingPosition);
  await page.mouse.move(2, 2);
  await expect(art).not.toHaveClass(/\baf-art-following\b/);
  await expect.poll(() => image.evaluate((node) => getComputedStyle(node).translate)).toBe(restingPosition);

  await art.locator('.af-ribbon-marker').last().hover();
  await expect(art).toHaveClass(/\baf-art-following\b/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(art).not.toHaveClass(/\baf-art-following\b/);
  await expect(art).not.toHaveAttribute('data-ribbon-active', /.+/);
  await expect.poll(() => image.evaluate((node) => node.getAnimations().length)).toBe(0);
});

test('moving across the ribbon reveals each destination and steers the highlight within a topic', async ({ page }) => {
  await page.goto('/');
  const art = page.locator('.af-hero-art');
  const light = art.locator('.af-ribbon-hover-light');
  const spending = art.locator('[data-ribbon-topic="spending"]');
  const box = await spending.boundingBox();
  if (!box) throw new Error('Missing spending link bounds');
  const y = box.y + box.height * .65;
  const progress = () => art.evaluate(element =>
    Number.parseFloat(getComputedStyle(element).getPropertyValue('--ribbon-position')));
  await page.mouse.move(box.x + box.width * .2, y);
  await expect(art).toHaveAttribute('data-ribbon-active', 'spending');
  await expect.poll(() => light.evaluate(element => Number(getComputedStyle(element).opacity))).toBeGreaterThan(0);
  const start = await progress();
  await page.mouse.move(box.x + box.width * .8, y);
  await expect.poll(async () => Math.abs(await progress() - start)).toBeGreaterThan(.002);
  await expect(art).toHaveAttribute('data-ribbon-active', 'spending');

  for (const topic of ['spending', 'saving', 'investing']) {
    const link = art.locator(`[data-ribbon-topic="${topic}"]`);
    await link.locator('strong').hover();
    await expect(art).toHaveAttribute('data-ribbon-active', topic);
    await expect(link.locator('.af-ribbon-preview')).toBeVisible();
    await expect(link.locator('.af-ribbon-preview')).toHaveText(/\S/);
  }
  await page.mouse.move(2, 2);
  await expect(art).not.toHaveAttribute('data-ribbon-active', /.+/);
  await expect.poll(() => light.evaluate(element => Number(getComputedStyle(element).opacity))).toBe(0);

  await spending.hover();
  await expect(art).toHaveAttribute('data-ribbon-active', 'spending');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(art).not.toHaveAttribute('data-ribbon-active', /.+/);
});

test('tabbing previews each ribbon topic and Enter follows the focused link', async ({ page }) => {
  await page.goto('/');
  const art = page.locator('.af-hero-art');
  await page.getByRole('link', { name: 'Browse the guides', exact: true }).first().focus();
  for (const topic of ['spending', 'saving', 'investing']) {
    const link = art.locator(`[data-ribbon-topic="${topic}"]`);
    await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
    await expect(art).toHaveAttribute('data-ribbon-active', topic);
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
  const art = hero.locator('.af-hero-art');
  const image = art.locator(':scope > img');
  const restingPosition = await image.evaluate((node) => getComputedStyle(node).translate);
  await art.locator('.af-ribbon-marker').last().hover();
  await expect(art).not.toHaveClass(/\baf-art-following\b/);
  await expect(art).not.toHaveClass(/\baf-art-enter\b/);
  await expect(image).toHaveCSS('translate', restingPosition);
  await expect(hero).not.toHaveAttribute('data-observed-entrance', 'true');
  await hero.getByRole('link', { name: 'Browse the guides' }).focus();
  await page.keyboard.press('Tab');
  await expect(art.getByRole('link', { name: /Spending/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#af-flow-title')).toBeInViewport();
});

test('the moving reflection follows the photograph crop on both sides of the layout change', async ({ page }) => {
  await page.goto('/');
  const art = page.locator('.af-hero-art');
  await expect(art).toHaveClass(/af-art-enter/);
  for (const width of [390, 833, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const cropError = await art.evaluate(element => {
      const photo = element.querySelector('img')!;
      const frame = photo.getBoundingClientRect();
      const trace = element.querySelector('.af-ribbon-light svg')!.getBoundingClientRect();
      const scale = Math.max(frame.width / photo.naturalWidth, frame.height / photo.naturalHeight);
      const cropWidth = photo.naturalWidth * scale;
      const cropHeight = photo.naturalHeight * scale;
      const [x, y] = getComputedStyle(photo).objectPosition.split(' ').map(value => parseFloat(value) / 100);
      return Math.max(
        Math.abs(trace.x - (frame.x + (frame.width - cropWidth) * x)),
        Math.abs(trace.y - (frame.y + (frame.height - cropHeight) * y)),
        Math.abs(trace.width - cropWidth), Math.abs(trace.height - cropHeight),
      );
    });
    expect(cropError, `ribbon reflection at ${width}px`).toBeLessThan(1.5);
  }
});

for (const path of ['/', '/us/index.html']) {
  test('the two-line headline clears the paragraph and interactive ribbon on ' + path, async ({ page }) => {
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
  await page.route('**/editorial-hero*.webp', async route => {
    await gate;
    await route.continue();
  });
  const art = page.locator('.af-hero-art');
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.af-home-hero')).toHaveAttribute('data-observed-entrance', 'true');
    await expect(art).not.toHaveClass(/\baf-art-enter\b/);
    const link = art.getByRole('link', { name: /Spending/ });
    await link.focus();
    await expect(link).toBeFocused();
  } finally {
    releaseImage();
  }
  await expect(art).toHaveClass(/\baf-art-enter\b/);
});

test('following a section link skips the intro even when scrolling back to the cover', async ({ page }) => {
  await page.goto('/#flow-example');
  await expect(page.locator('#af-flow-title')).toBeInViewport();
  const art = page.locator('.af-hero-art');
  await art.scrollIntoViewIfNeeded();
  await expect(art).toBeInViewport();
  await expect(page.locator('.af-home-hero')).not.toHaveClass(/\baf-hero-enter\b/);
  await expect(art).not.toHaveClass(/\baf-art-enter\b/);
});

test.describe('touchscreen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  for (const [path, destination] of [
    ['/', /\/start-here(?:\.html)?#investing$/],
    ['/us/index.html', /\/us\/fire(?:\.html)?#fire-planner$/],
  ] as const) {
    test('ribbon taps leave the photo clear on ' + path, async ({ page }) => {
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

  test('a short viewport plays the artwork when it scrolls into view', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 360 });
    await page.goto('/');
    const art = page.locator('.af-hero-art');
    await expect(art).not.toBeInViewport();
    await expect(art).not.toHaveClass(/\baf-art-enter\b/);
    await art.scrollIntoViewIfNeeded();
    await expect(art).toHaveClass(/\baf-art-enter\b/);
  });

  test('the first tap opens a ribbon topic without activating the lens', async ({ page }) => {
    await page.goto('/');
    const art = page.locator('.af-hero-art');
    await art.getByRole('link', { name: /Spending/ }).locator('strong').tap();
    await expect(page.locator('#af-flow-title')).toBeInViewport();
    await expect(art).not.toHaveClass(/\baf-art-following\b/);
    await expect(art).not.toHaveAttribute('data-ribbon-active', /.+/);
    const activeLenses = await art.locator('.af-ribbon-loupe').evaluateAll((lenses) => lenses.filter((lens) => {
      const style = getComputedStyle(lens);
      return style.display !== 'none' && style.visibility === 'visible' && Number(style.opacity) > 0;
    }).length);
    expect(activeLenses).toBe(0);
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
    await expect(hero.locator('.af-hero-art')).not.toHaveClass(/\baf-art-enter\b/);
    await expect(hero).not.toHaveAttribute('data-observed-entrance', 'true');
    await offer.getByRole('button', { name: 'Continue to Accessible Finance' }).click();
    await expect(offer).toBeHidden();
    await expect(hero).toHaveAttribute('data-observed-entrance', 'true');
    await expect(hero.locator('.af-hero-art')).toHaveClass(/\baf-art-enter\b/);
    await expect(hero.getByRole('heading', { level: 1 })).toBeFocused();
  });
});
