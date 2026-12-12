import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function open(page, { script = 'sketch' } = {}) {
  await page.goto('/demo/staging/');
  await page.waitForFunction(() => window.bardDemo);
  if (script !== 'sketch') {
    await page.getByLabel(script).check();
    await page.waitForFunction(s => window.bardDemo.script.meta.title.endsWith(s), script);
  }
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(() => { window.bardDemo.player.pause(); return window.bardDemo.kind; });
}

const indexOf = (page, text, after) => page.evaluate(([t, a]) => {
  const { timeline } = window.bardDemo.script;
  const from = a ? timeline.findIndex(({ event }) => event.text === a) : 0;
  return timeline.findIndex(({ event }, i) => i >= from && event.text === t);
}, [text, after]);

/**
 * Play the beat whose words are `text` as playing would (from the beat
 * before), then hold every animation at `ms` into it: the same frame on
 * every run, mid-move.
 */
async function moment(page, text, ms, after) {
  const i = await indexOf(page, text, after);
  await page.evaluate(([at, t]) => {
    const { player } = window.bardDemo;
    player.goTo(at - 1);
    player.next();
    for (const a of document.getAnimations()) { a.pause(); a.currentTime = t; }
  }, [i, ms]);
}

const style = (page, selector, prop) => page.locator(selector).first().evaluate((node, p) => getComputedStyle(node)[p], prop);

test('the motion renderer plays the sketch\'s script as type, shot by shot', async ({ page }, info) => {
  expect(await open(page)).toBe('motion');
  const shot = name => page.screenshot({ path: info.outputPath(`${name}.png`) });

  // IDA enters: her name arrives large from deep in the frame, on its way to a label.
  await moment(page, 'IDA enters', 900);
  expect(parseFloat(await style(page, '.bardm-block[data-key="ida"] .bardm-name', 'fontSize'))).toBeGreaterThan(80);
  await shot('01-enter');

  // A line is real text, whole, in her face; the question lifts its last word.
  await moment(page, 'Is anyone here?', 1600);
  await expect(page.locator('.bardm-line.is-current')).toHaveText('Is anyone here?');
  expect(await style(page, '.bardm-line.is-current .bardm-w:last-child', 'transform')).not.toBe('none');
  await shot('02-line');

  // Tomas answers in mono, emphasis underlined, not glowing.
  await moment(page, 'Only me. And the ghost light.', 1200);
  expect(await style(page, '.bardm-block[data-key="tomas"] .bardm-em', 'textDecorationLine')).toBe('underline');
  await shot('03-emphasis');

  // Ida crosses: her block glides; Tomas steps back into the dark.
  await moment(page, 'IDA crosses to center', 1000);
  expect(Number(await style(page, '.bardm-block[data-key="tomas"]', 'opacity'))).toBeLessThan(0.5);
  await shot('04-cross');

  // Close on Ida, and a trailing line: after the hold, the last word's letters are gone.
  await moment(page, 'She isn\'t coming back...', 3900);
  const letters = await page.locator('.bardm-line.is-current .bardm-l').evaluateAll(ls => ls.map(l => Number(getComputedStyle(l).opacity)));
  expect(letters.length).toBe('back…'.length);
  expect(Math.max(...letters)).toBeLessThan(0.2);
  await shot('05-close-trail');

  // Cut off: the interrupting line slides in on a slab across the frame.
  await moment(page, 'They\'re yours now.', 400);
  const frame = await page.locator('.bardm').boundingBox();
  const slab = await page.locator('.bardm-slab').boundingBox();
  expect(Math.abs(slab.x - frame.x)).toBeLessThan(2);
  expect(slab.width).toBeGreaterThan(frame.width - 2);
  await expect(page.locator('.bardm-slab')).toHaveText('They\'re yours now.');
  await shot('06-slab');

  // The mask: her name sinks back as the mask's comes forward through it.
  await moment(page, 'IDA puts on the queen mask', 1500);
  await expect(page.locator('.bardm-block[data-key="ida"] .bardm-name')).toHaveText('The Queen');
  expect(parseFloat(await style(page, '.bardm-block[data-key="ida"] .bardm-name', 'fontSize'))).toBeGreaterThan(60);
  await shot('07-mask');

  // The spot: a hard-edged circle; outside it, black.
  await moment(page, 'SPOT ON IDA', 3000);
  expect(await style(page, '.bardm-iris', 'opacity')).toBe('1');
  await shot('08-spot');

  // MY LORDS!: punched in from in front of the camera, with a soft flash.
  await moment(page, 'MY LORDS!', 120);
  expect(Number(await style(page, '.bardm-flash', 'opacity'))).toBeGreaterThan(0.1);
  await moment(page, 'MY LORDS!', 900);
  await shot('09-punch');

  // The queen is dead: a word to a shot.
  await moment(page, 'The queen is dead.', 1000 + 400);
  const words = await page.locator('.bardm-moment').evaluateAll(ws => ws.map(w => [w.textContent, Number(getComputedStyle(w).opacity)]));
  expect(words.filter(([, o]) => o > 0.9).map(([w]) => w)).toEqual(['queen']);
  await shot('10-word-shot');

  // Blackout: hard to black, but the last word lingers.
  await moment(page, 'BLACKOUT', 600);
  expect(await style(page, '.bardm-field', 'opacity')).toBe('0');
  await expect(page.locator('.bardm-slug')).toHaveCSS('opacity', '0');
  const ghost = await page.locator('.bardm > .bardm-moment').first().evaluate(n => [n.textContent, Number(getComputedStyle(n).opacity)]);
  expect(ghost[0]).toBe('queen.');
  expect(ghost[1]).toBeGreaterThan(0.3);
  await shot('11-blackout');
});

test('stepping mid-move lands exactly where a jump lands, and pause holds a move still', async ({ page }) => {
  await open(page);
  const mismatches = await page.evaluate(() => {
    const { player, script, renderer } = window.bardDemo;
    const resting = () => { const { animating, ...rest } = renderer.snapshot(); return JSON.stringify(rest); };
    const out = [];
    for (let i = 1; i < script.timeline.length; i++) {
      player.goTo(i - 1);
      player.next(); // its moves are running...
      player.next(); // ...and a step lands them
      const stepped = resting();
      player.goTo(0);
      player.goTo(i + 1 < script.timeline.length ? i + 1 : i);
      if (i + 1 < script.timeline.length && resting() !== stepped) out.push(script.timeline[i + 1].event.text);
    }
    return out;
  });
  expect(mismatches).toEqual([]);

  await moment(page, 'IDA crosses to center', 0);
  await page.evaluate(() => { for (const a of document.getAnimations()) a.play(); window.bardDemo.player.play(); window.bardDemo.player.pause(); });
  const before = await page.evaluate(() => document.getAnimations().map(a => a.currentTime));
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => document.getAnimations().map(a => a.currentTime));
  expect(after).toEqual(before);
});

test('dialogue is real text, the live region carries it once, and the page is axe-clean on both renderers', async ({ page }, info) => {
  await open(page);
  const axe = () => new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  await moment(page, 'A single ghost light burns.', 2000);
  await expect(page.locator('.bardm-live')).toHaveText('A single ghost light burns.');
  await expect(page.locator('.bardm-live')).toHaveAttribute('aria-live', 'polite');
  expect((await axe()).violations).toEqual([]);
  await moment(page, 'They\'re yours now.', 2000);
  await expect(page.locator('.bardm-live')).toHaveText('Tomas: They\'re yours now.');
  expect((await axe()).violations).toEqual([]);

  await page.getByLabel('stick figures').check();
  await page.waitForFunction(() => window.bardDemo.kind === 'dom');
  await page.evaluate(() => window.bardDemo.player.pause());
  // The stick figures fade in their own way: let them finish, rather than hold them mid-fade.
  await page.evaluate(i => window.bardDemo.player.goTo(i), await indexOf(page, 'Is anyone here?'));
  await expect.poll(() => page.evaluate(() => document.getAnimations().some(a => a.playState === 'running'))).toBe(false);
  await expect(page.locator('.bard-sr-live')).toHaveText('Ida: Is anyone here?');
  await page.screenshot({ path: info.outputPath('12-stick-figures.png') });
  expect((await axe()).violations).toEqual([]);
});

test('a renderer chosen while another is still loading is the only one that runs', async ({ page }) => {
  let arrive;
  const asked = new Promise(resolve => { arrive = resolve; });
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route('**/MotionRenderer.js', async route => { arrive(); await held; await route.continue(); });
  await page.goto('/demo/staging/');
  await asked;
  await page.getByLabel('stick figures').check();
  await page.waitForFunction(() => window.bardDemo?.kind === 'dom');
  const loaded = page.waitForResponse('**/motion/sound.js');
  release();
  await loaded;
  await page.evaluate(() => import('bardjs/renderers/motion')); // the late one has had its turn
  expect(await page.evaluate(() => [window.bardDemo.kind, document.querySelectorAll('.bardm').length, document.querySelectorAll('.bard-stage').length]))
    .toEqual(['dom', 0, 1]);

  // Once both are loaded, flicking between them keeps the place and goes on playing.
  const at = await page.evaluate(async () => {
    const { player } = window.bardDemo;
    player.goTo(5);
    const pick = value => document.querySelector(`input[value="${value}"]`).click();
    pick('motion'); pick('dom'); pick('motion');
    return player.index;
  });
  await page.waitForFunction(() => window.bardDemo.kind === 'motion');
  expect(await page.evaluate(() => [window.bardDemo.player.index, window.bardDemo.player.playing, document.querySelector('#stage').children.length]))
    .toEqual([at, true, 1]);
});

test('sound is off until the viewer turns it on, from the keyboard too', async ({ page }) => {
  await page.addInitScript(() => {
    const Real = window.AudioContext;
    window.audioContexts = 0;
    window.AudioContext = class extends Real { constructor(...a) { super(...a); window.audioContexts++; } };
  });
  await open(page);
  await page.evaluate(() => window.bardDemo.player.play());
  await page.waitForTimeout(500);
  const button = page.getByRole('button', { name: 'Sound off' });
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => window.audioContexts)).toBe(0);
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Sound on' })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.audioContexts)).toBe(1);
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('only fades and cuts: nothing moves, blurs or grows, and the reel waits to be played', async ({ page }) => {
    await page.goto('/demo/staging/');
    await page.waitForFunction(() => window.bardDemo);
    expect(await page.evaluate(() => window.bardDemo.player.playing)).toBe(false);
    const found = await page.evaluate(() => {
      const { player, script } = window.bardDemo;
      let fades = 0;
      const moving = [];
      for (let i = 0; i < script.timeline.length; i++) {
        player.goTo(i);
        for (const a of document.getAnimations()) {
          const frames = a.effect.getKeyframes();
          if (frames.some(f => 'transform' in f || 'filter' in f || 'fontSize' in f)) moving.push(script.timeline[i].event.text);
          if (frames.some(f => 'opacity' in f)) fades++;
        }
      }
      return { fades, moving };
    });
    expect(found.moving).toEqual([]);
    expect(found.fades).toBeGreaterThan(10);
  });
});
