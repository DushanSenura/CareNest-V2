import { expect, test } from '@playwright/test';
import { openNavigation, signInAs } from './support';

/**
 * Regenerates the dashboard screenshots from the fictional seed data. Run on its own, so that
 * records created by other tests do not appear:
 *
 *   CAPTURE_SCREENSHOTS=1 pnpm test:e2e tests/e2e/screenshots.spec.ts --project=desktop
 */
const SHOTS = [
  { name: 'dashboard-1920x1080-light', width: 1920, height: 1080, scheme: 'light' },
  { name: 'dashboard-1366x768-light', width: 1366, height: 768, scheme: 'light' },
  { name: 'dashboard-1366x768-dark', width: 1366, height: 768, scheme: 'dark' },
  { name: 'dashboard-768x1024-light', width: 768, height: 1024, scheme: 'light' },
  { name: 'dashboard-390x844-light', width: 390, height: 844, scheme: 'light' },
  { name: 'dashboard-390x844-dark', width: 390, height: 844, scheme: 'dark' },
] as const;

test.skip(!process.env.CAPTURE_SCREENSHOTS, 'Only when screenshots are requested.');

for (const shot of SHOTS) {
  test(shot.name, async ({ page }) => {
    await page.setViewportSize({ width: shot.width, height: shot.height });
    await page.emulateMedia({ colorScheme: shot.scheme, reducedMotion: 'reduce' });
    await signInAs(page, 'Super Admin');
    await expect(page.getByRole('list', { name: 'Service status' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Facilities preview' })).toBeVisible();
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    await page.waitForTimeout(600);
    const folder = 'docs/screenshots/phase-4';
    await page.screenshot({ path: `${folder}/${shot.name}.png` });
    // A tall window gives the whole page without the fixed bars landing in the middle of it.
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: shot.width, height });
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${folder}/${shot.name}-full.png` });
    if (shot.width === 390 && shot.scheme === 'light') {
      await page.setViewportSize({ width: shot.width, height: shot.height });
      await openNavigation(page);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${folder}/navigation-390x844.png` });
    }
  });
}
