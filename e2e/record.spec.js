import { test } from '@playwright/test';

// The demo plays "The Understudy, in type" from the top as it loads; this
// waits out every beat, at the motion renderer's own pace, then the last.
test('The Understudy, in type, in the motion renderer', async ({ page }) => {
  await page.goto('/demo/staging/');
  await page.waitForFunction(() => window.bardDemo?.kind === 'motion');
  const total = await page.evaluate(async () => {
    await document.fonts.ready;
    const { player, script, renderer } = window.bardDemo;
    player.restart(undefined, { autoplay: true });
    return script.timeline.reduce((sum, { event }) => sum + (renderer.dwell(event) ?? 0), 0);
  });
  await page.waitForTimeout(total + 2500);
});
