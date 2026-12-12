import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('the eight-play demo plays on its own, and its menus have names', async ({ page }) => {
  await page.goto('/demo/');
  await expect(page.getByRole('button', { name: 'Play or pause' })).toContainText('pause');
  await page.getByRole('button', { name: 'options' }).click();
  await expect(page.getByLabel('choose which plays to run')).toBeVisible();
  await expect(page.getByLabel('choose a venue')).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag21a']).analyze()).violations).toEqual([]);
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the eight-play demo waits to be played, and its stick figures only fade', async ({ page }) => {
    await page.goto('/demo/');
    const play = page.getByRole('button', { name: 'Play or pause' });
    await expect(page.locator('#progress')).toContainText('1 /');
    await expect(play).toContainText('play');
    await page.getByRole('button', { name: 'restart' }).click();
    await expect(play).toContainText('play');
    // Step to the first line: the figure speaking neither grows nor slides.
    while (!await page.locator('.bard-bubble').count()) await page.getByRole('button', { name: 'next' }).click();
    const figures = await page.evaluate(() => document.getAnimations().filter(a => a.effect.target.closest('.bard-stage'))
      .map(a => a.animationName ?? a.transitionProperty));
    expect(figures).toContain('opacity');
    expect(figures.filter(what => !['opacity', 'filter', 'color'].includes(what))).toEqual([]);
  });
});
