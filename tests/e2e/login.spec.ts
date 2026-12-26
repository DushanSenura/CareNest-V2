import { expect, type Page, test } from '@playwright/test';
import { collectErrors, expectAccessibleLayout } from './support';

const VIEWPORTS = [
  [320, 568],
  [375, 667],
  [390, 844],
  [393, 852],
  [430, 932],
  [844, 390],
  [768, 1024],
  [820, 1180],
  [1024, 1366],
  [1024, 768],
  [1280, 720],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
  [2560, 1440],
  [2560, 1600],
] as const;

/** The two-column layout applies to wide, landscape screens that are tall enough. */
const isSplit = (width: number, height: number) => width >= 900 && height >= 560 && width >= height;

/** Where a point of the source photograph appears, given the `cover` crop in use. */
async function photographPoint(page: Page, x: number, y: number) {
  return page.getByRole('img', { name: /caregiver/i }).evaluate(
    (image: HTMLImageElement, [px, py]) => {
      const box = image.getBoundingClientRect();
      const [width, height] = [1672, 941];
      const scale = Math.max(box.width / width, box.height / height);
      const [focusX, focusY] = getComputedStyle(image)
        .objectPosition.split(' ')
        .map((value) => parseFloat(value) / 100) as [number, number];
      return {
        x: px * scale + (box.width - width * scale) * focusX,
        y: py * scale + (box.height - height * scale) * focusY,
        width: box.width,
        height: box.height,
      };
    },
    [x, y] as const,
  );
}

test.describe('sign-in layout', () => {
  // Viewports are set explicitly, so one browser project is enough.
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop');
  });

  for (const [width, height] of VIEWPORTS) {
    test(`fits ${width}×${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const errors = collectErrors(page);
      await page.goto('/login');
      const image = page.getByRole('img', { name: /caregiver/i });
      await expect
        .poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth))
        .toBeGreaterThan(0);
      await expectAccessibleLayout(page);

      // Both faces (their centres in the source photograph) stay inside the frame.
      for (const [x, y] of [
        [560, 190],
        [920, 360],
      ] as const) {
        const point = await photographPoint(page, x, y);
        expect(point.x).toBeGreaterThan(0);
        expect(point.x).toBeLessThan(point.width);
        expect(point.y).toBeGreaterThan(0);
        expect(point.y).toBeLessThan(point.height);
      }

      const card = (await page.getByRole('region', { name: 'Sign in' }).boundingBox())!;
      const hero = (await page.getByRole('region', { name: 'About CareNest' }).boundingBox())!;
      expect(card.x).toBeGreaterThanOrEqual(0);
      expect(card.x + card.width).toBeLessThanOrEqual(width);
      expect(card.width).toBeLessThanOrEqual(640);
      if (isSplit(width, height)) {
        expect(card.x).toBeGreaterThan(hero.x + hero.width);
        expect(hero.width / width).toBeGreaterThan(0.49);
        expect(hero.width / width).toBeLessThan(0.53);
        // The whole form is usable without scrolling.
        const button = (await page
          .getByRole('button', { name: 'Sign in', exact: true })
          .boundingBox())!;
        expect(button.y + button.height).toBeLessThanOrEqual(height);
      } else {
        // Stacked: the card overlaps the foot of the hero.
        expect(card.y).toBeLessThan(hero.y + hero.height);
        expect(card.y).toBeGreaterThan(hero.y);
      }

      // Hero text must not run under the photograph or past its column.
      const headline = (await page.getByText('Compassionate care,').boundingBox())!;
      expect(headline.x + headline.width).toBeLessThanOrEqual(hero.x + hero.width);

      for (const control of [
        page.getByLabel('Email'),
        page.getByLabel('Password', { exact: true }),
        page.getByRole('button', { name: 'Sign in', exact: true }),
        page.getByRole('button', { name: 'Show password' }),
        page.getByRole('link', { name: 'Forgot password?' }),
      ]) {
        await control.scrollIntoViewIfNeeded();
        // Allows for sub-pixel rounding at the edge of the viewport.
        await expect(control).toBeInViewport({ ratio: 0.98 });
        expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      expect(errors).toEqual([]);
    });
  }
});

test('offers no demonstration shortcut', async ({ page }) => {
  const requested: string[] = [];
  page.on('request', (request) => requested.push(request.url()));
  await page.goto('/login');
  await page.waitForLoadState('networkidle');
  await expect(page.getByText(/demo/i)).toHaveCount(0);
  await expect(page.getByRole('radio')).toHaveCount(0);
  expect(requested.filter((url) => url.includes('/auth/demo'))).toEqual([]);
});

test('works from the keyboard', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Light theme' })).toBeEnabled();
  await page.getByLabel('Email').focus();
  for (const next of [
    page.getByLabel('Password', { exact: true }),
    page.getByRole('button', { name: 'Show password' }),
    page.getByRole('checkbox', { name: 'Remember me' }),
    page.getByRole('link', { name: 'Forgot password?' }),
    page.getByRole('button', { name: 'Sign in', exact: true }),
  ]) {
    await page.keyboard.press('Tab');
    await expect(next).toBeFocused();
  }
  await page.keyboard.press('Enter');
  await expect(page.getByText('Enter a valid email address')).toBeVisible();
  await expect(page.getByLabel('Email')).toBeFocused();
});

test('does not contact the server while offline', async ({ page, context }) => {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Light theme' })).toBeEnabled();
  const attempts: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') attempts.push(request.url());
  });

  await context.setOffline(true);
  await expect(page.getByText('You are offline.')).toBeVisible();
  await page.getByLabel('Email').fill('someone@example.test');
  await page.getByLabel('Password', { exact: true }).fill('not-sent-anywhere');
  await page.getByLabel('Password', { exact: true }).press('Enter');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeDisabled();
  expect(attempts).toEqual([]);

  await context.setOffline(false);
  await expect(page.getByText('You are offline.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Sign-in failed' })).toBeVisible();
  expect(attempts).toHaveLength(1);
});

test('follows the system theme and remembers a choice', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/login');
  const card = page.getByRole('region', { name: 'Sign in' });
  await expect(card).toHaveCSS('background-color', 'rgb(16, 39, 45)');
  await page.getByRole('button', { name: 'Light theme' }).click();
  await expect(card).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await page.reload();
  await expect(card).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await page.getByRole('button', { name: 'System theme' }).click();
  await expect(card).toHaveCSS('background-color', 'rgb(16, 39, 45)');
});

test('shows content immediately when motion is reduced', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/login');
  await expect(page.getByRole('region', { name: 'Sign in' })).toHaveCSS('opacity', '1');
  await expect(page.getByLabel('Email').locator('xpath=ancestor::div[2]')).toHaveCSS(
    'animation-delay',
    '0s',
  );
});

test('a production build offers no development login', async ({ page, request }) => {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Development login' })).toHaveCount(0);
  expect((await request.get('/api/v1/auth/development-login')).status()).toBe(404);
});
