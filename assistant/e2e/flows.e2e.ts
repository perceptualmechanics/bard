import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';
import { SUGGESTED_PROMPTS } from '../src/app/chat/suggestions';

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

/** The scripted loop streams for several seconds before it asks. */
const LOOP_TIMEOUT = 30_000;

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target.join(' ')) }))).toEqual([]);
}

async function expectNoSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
}

async function askForTheScene(page: Page) {
  await page.goto('/');
  await expect(page.getByLabel('Message Claude')).toBeFocused();
  await page.getByRole('button', { name: SUGGESTED_PROMPTS[0] }).click();
  await expect(page.getByRole('button', { name: 'Apply', exact: true })).toBeFocused({ timeout: LOOP_TIMEOUT });
}

test('the agent writes, checks and previews a scene, and Enter on Apply makes it version 2', async ({ page }) => {
  await page.goto('/');
  await expectAccessible(page);

  await askForTheScene(page);
  const steps = page.getByRole('list', { name: 'Steps' }).getByRole('listitem');
  await expect(steps).toHaveText([
    /Read 3 example scenes/,
    /Not valid: 1 error/,
    /Valid: 2 figures, 7 beats/,
    /Previewing on stage/,
    /Waiting for your approval/,
  ]);
  await expect(page.locator('app-theater .preview-bar')).toContainText('Previewing a draft.');
  await expect(page.locator('app-theater .summary')).toContainText('Shared Umbrella');
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  await page.keyboard.press('Enter');
  await expect(page.getByText("It's on stage as version 2.")).toBeVisible();
  await expect(page.getByLabel('Message Claude')).toBeFocused();
  await expect(page.locator('app-theater .preview-bar')).toHaveText('');
  await expect(steps.last()).toHaveText(/Applied as version 2/);

  // Open what's collapsed, so axe sees it too.
  await page.getByText('Versions · 2').click();
  await page.locator('app-tool-step summary').nth(1).click();
  await expect(page.locator('app-version-list li[aria-current="true"]')).toContainText('Version 2');
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
});

test('Escape rejects with a reason, which the agent quotes back, and nothing changes', async ({ page }) => {
  await askForTheScene(page);
  await page.keyboard.press('Escape');
  const reason = page.getByLabel(/Why not\?/);
  await expect(reason).toBeFocused();
  await expectAccessible(page);

  await reason.fill('Make it sunnier.');
  await page.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(page.locator('li.assistant blockquote')).toHaveText('Make it sunnier.');
  await expect(page.getByLabel('Message Claude')).toBeFocused();
  await expect(page.getByRole('list', { name: 'Steps' }).getByRole('listitem').last()).toHaveText(/You rejected it/);
  await expect(page.locator('app-theater .summary')).toContainText('The Bridge');
  await expect(page.locator('app-theater .preview-bar')).toHaveText('');
});

test('Stop mid-stream keeps what arrived and hands the box back', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: SUGGESTED_PROMPTS[0] }).click();
  await expect(page.getByText(/Writing a draft…/)).toBeVisible({ timeout: LOOP_TIMEOUT });
  await page.getByRole('button', { name: 'Stop' }).click();

  await expect(page.locator('li.assistant .note')).toHaveText('Stopped.');
  await expect(page.getByText('Validation stopped')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send' })).toBeVisible();
  await expect(page.locator('app-approval-card')).toHaveCount(0);
  await expectAccessible(page);
});
