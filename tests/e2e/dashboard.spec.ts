import { expect, test } from '@playwright/test';
import { collectErrors, openNavigation, signInAs } from './support';

const isPhone = () => test.info().project.name === 'mobile';

/** The listed sizes, then 1366×768 and 1920×1080 as CSS pixels at 125% and 150% zoom. */
const VIEWPORTS = [
  [320, 568],
  [390, 844],
  [430, 932],
  [768, 1024],
  [1024, 768],
  [1280, 720],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
  [2560, 1440],
  [2560, 1600],
  [1093, 614],
  [911, 512],
  [1536, 864],
] as const;

test('the dashboard fits every size without clipping or nested scrolling', async ({ page }) => {
  test.skip(isPhone(), 'Sizes are set explicitly; one browser is enough.');
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  await signInAs(page, 'Super Admin');
  await expect(page.getByRole('list', { name: 'Service status' })).toBeVisible();

  for (const [width, height] of VIEWPORTS) {
    await page.setViewportSize({ width, height });
    const size = `${width}×${height}`;
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const problems: string[] = [];
            const root = document.documentElement;
            if (root.scrollWidth > root.clientWidth) problems.push('page scrolls sideways');
            for (const element of document.querySelectorAll<HTMLElement>('main *')) {
              const style = getComputedStyle(element);
              const name = `${element.tagName} ${element.getAttribute('aria-label') ?? ''}`;
              // Anything that scrolls inside the page is a second scrollbar.
              if (
                /auto|scroll/.test(style.overflowY) &&
                element.scrollHeight > element.clientHeight + 1
              ) {
                problems.push(`nested scrolling: ${name}`);
              }
              const box = element.getBoundingClientRect();
              if (
                box.width > 1 &&
                !element.closest('svg, .recharts-wrapper') &&
                (box.right > root.clientWidth + 1 || box.left < -1) &&
                !element.closest('[class*="overflow-hidden"]')
              ) {
                problems.push(`outside the screen: ${name}`);
              }
            }
            return problems.slice(0, 5);
          }),
        { message: size },
      )
      .toEqual([]);

    const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
    if (width >= 1024) {
      const nav = (await sidebar.getByRole('navigation', { name: 'Main' }).boundingBox())!;
      const footer = (await sidebar
        .getByRole('button', { name: 'Change role or location' })
        .boundingBox())!;
      expect(footer.y, `footer below navigation at ${size}`).toBeGreaterThanOrEqual(
        nav.y + nav.height,
      );
      expect(footer.y + footer.height, `footer on screen at ${size}`).toBeLessThanOrEqual(height);
    } else {
      await expect(sidebar).toBeHidden();
    }
  }
  expect(errors).toEqual([]);
});

test('every navigation item stays reachable in a short window', async ({ page }) => {
  await page.setViewportSize(
    isPhone() ? { width: 390, height: 420 } : { width: 1280, height: 420 },
  );
  await signInAs(page, 'Super Admin');
  const navigation = await openNavigation(page);
  await navigation.getByRole('button', { name: 'System management' }).click();
  await navigation.getByRole('button', { name: 'Users & roles' }).click();
  await navigation.getByRole('button', { name: 'Settings' }).click();
  const last = navigation.getByRole('link', { name: 'My account' });
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
});

test('navigation groups open for the current page and remember choices', async ({ page }) => {
  test.skip(isPhone(), 'The drawer shares the same component.');
  await signInAs(page, 'Super Admin');
  const navigation = page.getByRole('navigation', { name: 'Main' });
  const users = navigation.getByRole('button', { name: 'Users & roles' });
  const system = navigation.getByRole('button', { name: 'System management' });
  await expect(users).toHaveAttribute('aria-expanded', 'false');

  // Keyboard operation, with more than one group open.
  await users.press('Enter');
  await system.press('Space');
  await expect(users).toHaveAttribute('aria-expanded', 'true');
  await expect(system).toHaveAttribute('aria-expanded', 'true');
  await page.reload();
  await expect(users).toHaveAttribute('aria-expanded', 'true');
  await users.click();
  await system.click();

  // A page's own group opens by itself and can still be closed.
  await page.goto('/super-admin/sessions');
  await expect(users).toHaveAttribute('aria-expanded', 'true');
  await expect(navigation.getByRole('link', { name: 'Active sessions' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await users.click();
  await expect(users).toHaveAttribute('aria-expanded', 'false');
});

test('the dashboard explains itself with real figures', async ({ page }) => {
  await signInAs(page, 'Super Admin');
  await expect(page.getByText('You are managing the entire CareNest platform.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Largest roles' })).toContainText('%');
  await page.getByRole('button', { name: 'View all roles' }).click();
  await expect(
    page.getByRole('list', { name: 'Accounts by role' }).getByRole('listitem'),
  ).toHaveCount(20);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('list', { name: 'Facilities preview' })).toContainText(
    'Lakeside House',
  );
  await page.getByRole('button', { name: 'Refresh system health' }).click();
  await expect(page.getByRole('list', { name: 'Service status' })).toContainText('Operational');
  await page.getByRole('link', { name: 'Platform settings' }).last().click();
  await expect(page).toHaveURL(/\/super-admin\/platform-settings$/);
});
