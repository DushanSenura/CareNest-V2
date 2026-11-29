/**
 * A sweep of every page each role can open: it loads, is accessible, and fits the narrowest
 * supported phone. Then the home page across every supported screen size.
 */
import { expect, type Page, test } from '@playwright/test';
import {
  collectErrors,
  expandNavigation,
  expectAccessibleLayout,
  openNavigation,
  ROLES,
  signInAs,
} from './support';

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function pagesOf(page: Page): Promise<string[]> {
  const navigation = await openNavigation(page);
  await expandNavigation(navigation);
  return navigation
    .getByRole('link')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')!));
}

// The sweep sets its own sizes, so one browser project is enough.
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop'));

for (const role of ROLES) {
  test(`every ${role} page is accessible and fits a small phone`, async ({ page }) => {
    test.setTimeout(420_000);
    const errors = collectErrors(page);
    // Names the page and address of any refused or missing request.
    const refused: string[] = [];
    await signInAs(page, role);
    page.on('response', (response) => {
      if (response.status() >= 400) {
        const at = new URL(page.url()).pathname;
        refused.push(`${at}: ${response.status()} ${new URL(response.url()).pathname}`);
      }
    });
    const paths = await pagesOf(page);
    expect(paths.length).toBeGreaterThan(2);
    await page.setViewportSize({ width: 320, height: 568 });
    for (const path of paths) {
      await test.step(path, async () => {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
        // Lists and panels have finished loading.
        await expect(page.locator('main .animate-pulse')).toHaveCount(0, { timeout: 15_000 });
        await expect.soft(page.getByText('Could not load'), path).toHaveCount(0);
        await expectAccessibleLayout(page);
      });
    }
    expect([...new Set(refused)]).toEqual([]);
    expect(errors).toEqual([]);
  });
}

const SIZES: [number, number][] = [
  [320, 568],
  [375, 667],
  [390, 844],
  [393, 852],
  [430, 932],
  [768, 1024],
  [820, 1180],
  [1024, 1366],
  [1280, 720],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
  [2560, 1440],
  [2560, 1600],
  [3440, 1440],
];

for (const role of ['Super Admin', 'Admin', 'Nurse', 'Guest / Family Member'] as const) {
  test(`${role} home fits every supported screen`, async ({ page }) => {
    await signInAs(page, role);
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await overflow(page), `${width}x${height}`).toBeLessThanOrEqual(0);
    }
  });
}

test('motion is reduced when asked for', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInAs(page, 'Admin');
  const moving = await page.evaluate(
    () =>
      document
        .getAnimations()
        .filter((animation) => Number(animation.effect?.getComputedTiming().duration) > 20).length,
  );
  expect(moving).toBe(0);
});

test('the keyboard reaches the content first', async ({ page }) => {
  await signInAs(page, 'Admin');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#content')).toBeFocused();
});
