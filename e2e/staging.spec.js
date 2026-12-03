import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';

// The demo loads Three.js from the CDN pinned in its import map, checked by
// hash. Here that URL is answered from node_modules, so the hash also proves
// the demo pins the same three that package.json tests against.
const CDN = 'https://cdn.jsdelivr.net/npm/three@0.187.0/build/';

test.beforeEach(async ({ page }) => {
  await page.route(`${CDN}*`, async route => {
    const file = route.request().url().slice(CDN.length);
    route.fulfill({
      body: await readFile(new URL(`../node_modules/three/build/${file}`, import.meta.url)),
      contentType: 'text/javascript',
      headers: { 'access-control-allow-origin': '*' },
    });
  });
});

async function open(page) {
  await page.goto('/demo/staging/');
  await page.waitForFunction(() => window.bardDemo);
  return page.evaluate(() => { window.bardDemo.player.pause(); return window.bardDemo.kind; });
}

/** Go to the beat whose words are `text` (the first after `after`, if given) and wait until nothing is moving. */
async function beat(page, text, after) {
  await page.evaluate(([t, a]) => {
    const { player, script } = window.bardDemo;
    const from = a ? script.timeline.findIndex(({ event }) => event.text === a) : 0;
    player.goTo(script.timeline.findIndex(({ event }, i) => i >= from && event.text === t));
  }, [text, after]);
  // Settled means the 3D stage's own moves and any CSS fade in the page alike.
  await expect.poll(() => page.evaluate(() => (window.bardDemo.renderer.snapshot?.().animating ?? false)
    || document.getAnimations().some(a => a.playState === 'running'))).toBe(false);
}

/**
 * The frame as drawn: mean brightness (0-255), the share of pixels near a
 * colour, and the share of dark pixels enclosed along their row by that
 * colour: the features of a face (eyes, a nose) on a head of it. A blank ball
 * has none; its edge always runs out to the background.
 */
function measure(page, near) {
  return page.evaluate(hex => {
    const { renderer } = window.bardDemo;
    renderer.render(); // draw now, so the copy below reads this frame, not a cleared buffer
    const src = renderer.canvas;
    const copy = document.createElement('canvas');
    copy.width = src.width; copy.height = src.height;
    const ctx = copy.getContext('2d');
    ctx.drawImage(src, 0, 0);
    const { data } = ctx.getImageData(0, 0, copy.width, copy.height);
    const want = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    let sum = 0, close = 0, enclosed = 0;
    const isNear = new Uint8Array(data.length / 4);
    const isDark = new Uint8Array(data.length / 4);
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      sum += lum;
      // Lit or shaded, the figure keeps its hue: compare direction in colour space.
      const len = Math.hypot(data[i], data[i + 1], data[i + 2]);
      const dot = (data[i] * want[0] + data[i + 1] * want[1] + data[i + 2] * want[2]) / (len * Math.hypot(...want) || 1);
      if (len > 40 && dot > 0.995) { close++; isNear[i / 4] = 1; }
      if (lum < 30) isDark[i / 4] = 1;
    }
    for (let y = 0; y < copy.height; y++) {
      let lastNear = -1, run = 0;
      for (let x = 0; x < copy.width; x++) {
        const p = y * copy.width + x;
        if (isNear[p]) { if (lastNear >= 0) enclosed += run; lastNear = x; run = 0; }
        else run = isDark[p] ? run + 1 : 0;
      }
    }
    const pixels = data.length / 4;
    return { brightness: sum / pixels, share: close / pixels, features: enclosed / pixels };
  }, near);
}

test('the 3D stage plays the writer\'s shots: wide, close on a face, a turn, a mask, spot, blackout', async ({ page }, info) => {
  expect(await open(page)).toBe('three');
  const IDA = '#c9a227';
  const QUEEN = '#eee4cf';
  const shot = async name => page.screenshot({ path: info.outputPath(`${name}.png`) });

  await beat(page, 'IDA crosses downstage center');
  const wide = await measure(page, IDA);
  await shot('1-wide');
  await beat(page, 'CLOSE ON IDA');
  const close = await measure(page, IDA);
  await shot('2-close');
  // A close shot fills the frame with her, and shows her face; the wide holds her small on the stage.
  expect(close.share).toBeGreaterThan(0.15);
  expect(close.features).toBeGreaterThan(0.001);
  expect(wide.share).toBeLessThan(0.05);
  expect(wide.share).toBeGreaterThan(0);

  await beat(page, 'Long live the queen.');
  await expect(page.locator('.bard3d-line')).toContainText('Long live the queen.');
  await shot('3-dialogue');

  await beat(page, 'IDA turns to BEN');
  await shot('4-turn');

  await beat(page, 'SPOT ON IDA');
  const spot = await measure(page, IDA);
  await shot('5-spot');

  await beat(page, 'CLOSE ON IDA', 'IDA puts on the queen mask');
  const masked = await measure(page, QUEEN);
  await shot('6-mask');
  expect(masked.share).toBeGreaterThan(0.05);

  await beat(page, 'BLACKOUT');
  const black = await measure(page, IDA);
  await shot('7-blackout');
  expect(wide.brightness).toBeGreaterThan(8);
  expect(spot.brightness).toBeLessThan(wide.brightness);
  expect(black.brightness).toBeLessThan(0.5);
  // The words survive the dark.
  await expect(page.locator('.bard3d-text')).toBeVisible();
});

test('dialogue is real text in the page, and the page is axe-clean on both renderers', async ({ page }, info) => {
  expect(await open(page)).toBe('three');
  await beat(page, 'Long live the queen.');
  await expect(page.locator('.bard3d-line')).toContainText('Long live the queen.');
  await expect(page.locator('.bard3d-live')).toHaveAttribute('aria-live', 'polite');
  const axe = () => new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect((await axe()).violations).toEqual([]);
  // A chorus line too, so the caption is on screen when checked.
  await beat(page, 'A bare stage. One ghost light, and a house of empty seats.');
  await expect(page.locator('.bard3d-caption')).toBeVisible();
  expect((await axe()).violations).toEqual([]);

  await page.getByLabel('text').check();
  await page.waitForFunction(() => window.bardDemo.kind === 'dom');
  await page.evaluate(() => window.bardDemo.player.pause());
  await beat(page, 'Long live the queen.');
  await expect(page.locator('.bard-sr-live')).toHaveText('Ida: Long live the queen.');
  await page.screenshot({ path: info.outputPath('8-text-renderer.png') });
  expect((await axe()).violations).toEqual([]);
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('nothing glides: moves and crosses are cuts, and the reel waits to be played', async ({ page }) => {
    await page.goto('/demo/staging/');
    await page.waitForFunction(() => window.bardDemo);
    expect(await page.evaluate(() => window.bardDemo.player.playing)).toBe(false);
    for (const text of ['PUSH IN', 'PAN TO BEN', 'PULL BACK', 'BEN crosses to IDA']) {
      const moving = await page.evaluate(t => {
        const { player, script, renderer } = window.bardDemo;
        const i = script.timeline.findIndex(({ event }) => event.text === t);
        player.goTo(i - 1);
        player.next();
        return [...renderer.tweens.items.keys()].filter(k => k === 'camera' || k.startsWith('place:'));
      }, text);
      expect(moving, text).toEqual([]);
    }
  });
});
