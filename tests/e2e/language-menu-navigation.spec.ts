import { expect, test } from '@playwright/test';

for (const width of [320, 1440]) {
  test(`language choices are one keyboard stop at ${width}px`, async ({ page, context, baseURL }) => {
    await context.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL!).origin
      ? route.continue() : route.abort());
    await page.setViewportSize({ width, height: 568 });
    await page.goto('/earn');
    const mobile = width === 320;
    const hamburger = page.locator('#hamburger');
    if (mobile) await hamburger.click();

    const menu = page.locator(mobile ? '#mobile-menu' : '.site-nav');
    const language = menu.locator('[data-language-button]');
    const choices = menu.getByRole('listbox', { name: 'Choose language' });
    const selected = choices.getByRole('option', { selected: true });
    await language.press('Enter');
    await expect(selected).toBeFocused();
    await page.keyboard.press('End');
    await expect(choices.locator('[data-language-option="zh-CN"]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(language).toBeFocused();
    await expect(choices).toBeHidden();

    await language.press('Space');
    await expect(selected).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(menu.getByRole('link', { name: 'Subscribe', exact: true })).toBeFocused();
    await expect(choices).toBeHidden();
    if (mobile) {
      await expect(hamburger).toHaveAttribute('aria-expanded', 'true');
      await page.keyboard.press('Escape');
      await expect(hamburger).toBeFocused();
    }
  });
}
