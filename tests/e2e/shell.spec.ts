import { expect, test } from '@playwright/test';
import {
  activate,
  collectErrors,
  createAccount,
  expectAccessibleLayout,
  expectHome,
  openNavigation,
  openPage,
  signInAs,
} from './support';

const isPhone = () => test.info().project.name === 'mobile';

test('another portal’s address opens the same page in your own', async ({ page }) => {
  await signInAs(page, 'Nurse');
  await page.goto('/admin/account');
  await expect(page).toHaveURL(/\/nurse\/account$/);
  await expect(page.getByRole('heading', { level: 1, name: 'My account' })).toBeVisible();
  expect((await page.goto('/not-a-portal'))?.status()).toBeLessThan(500);
  await expect(page.getByText('Page not found')).toBeVisible();
});

test('home shows live counts that lead to their pages', async ({ page }) => {
  const errors = collectErrors(page);
  await signInAs(page, 'Admin');
  const overview = page.getByRole('region', { name: 'Overview' });
  await expect(overview.getByRole('link', { name: /Accounts \d+/ })).toBeVisible();
  await overview.getByRole('link', { name: /Facilities \d+/ }).click();
  await expect(page).toHaveURL(/\/admin\/facilities$/);
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText(
    'Facilities & branches',
  );
  expect(errors).toEqual([]);
});

test('search finds pages and permitted records', async ({ page }) => {
  await signInAs(page, 'Admin');
  if (isPhone()) await page.getByRole('button', { name: 'Search' }).click();
  else await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Search' });
  await dialog.getByRole('searchbox').fill('Lakeside');
  await dialog.getByRole('button', { name: /Lakeside House \(fictional\) Facility/ }).click();
  await expect(page).toHaveURL(/\/admin\/facilities\?q=Lakeside/);
  await expect(page.getByLabel('Search facilities')).toHaveValue(/Lakeside House/);
});

test('search offers no records to a role without that permission', async ({ page }) => {
  await signInAs(page, 'Nurse');
  const requests: string[] = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  await page.getByRole('button', { name: 'Search' }).click();
  const dialog = page.getByRole('dialog', { name: 'Search' });
  await dialog.getByRole('searchbox').fill('account');
  await expect(dialog.getByRole('list', { name: 'Search results' })).toHaveText(/My account/);
  await page.waitForTimeout(600);
  expect(requests.filter((path) => /\/api\/v1\/(users|facilities)/.test(path))).toEqual([]);
});

test('quick actions open the creation form', async ({ page }) => {
  await signInAs(page, 'Admin');
  await page.getByRole('button', { name: 'Quick actions' }).click();
  await page.getByRole('menuitem', { name: 'New account' }).click();
  await expect(page.getByRole('dialog', { name: 'New account' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(/\/admin\/users$/);
});

test('a second role can be added, used and removed', async ({ page, browser }) => {
  test.slow();
  const account = await createAccount(browser);
  const holder = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const person = await holder.newPage();
  await activate(person, account);

  await signInAs(page, 'Admin');
  await openPage(page, 'Accounts');
  await page.getByLabel('Search by name or email').fill(account.email);
  await expect(page.getByRole('list', { name: 'Accounts' }).getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: 'Manage Browser Test' }).click();
  await page.getByRole('button', { name: 'Additional roles' }).click();
  await page.getByRole('button', { name: 'Add a role' }).click();
  const form = page.getByRole('dialog', { name: 'Add a role' });
  await form.getByLabel('Role').selectOption({ label: 'Care Manager' });
  await form.getByRole('button', { name: 'Add role' }).click();
  await expect(
    page.getByRole('list', { name: 'Assigned roles' }).getByRole('listitem'),
  ).toHaveCount(2);

  await person.reload();
  await person.getByRole('button', { name: 'Account menu' }).click();
  await person.getByRole('menuitem', { name: 'Role and location' }).click();
  await person.getByRole('button', { name: /Switch to Care Manager/ }).click();
  await expect(person).toHaveURL(/\/care-manager$/);
  await expectHome(person);

  await page.getByRole('button', { name: 'Remove Care Manager' }).click();
  await expect(
    page.getByRole('list', { name: 'Assigned roles' }).getByRole('listitem'),
  ).toHaveCount(1);
  await person.reload();
  await expect(person).toHaveURL(/\/login/);
  await holder.close();
});

test('an administrator narrows the view to one facility', async ({ page }) => {
  await signInAs(page, 'Admin');
  const navigation = await openNavigation(page);
  await expect(navigation).toBeVisible();
  await page.getByRole('button', { name: 'Change role or location' }).click();
  const dialog = page.getByRole('dialog', { name: 'Role and location' });
  await dialog.getByLabel('View facility').selectOption({ label: 'Lakeside House (fictional)' });
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText(/Admin · Lakeside House/)).toBeVisible();
  await openPage(page, 'Facilities & branches');
  await expect(page.getByRole('list', { name: 'Facilities' }).getByRole('listitem')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'New facility' })).toHaveCount(0);
});

test('the sidebar collapses, keeps working and is remembered', async ({ page }) => {
  test.skip(isPhone());
  await signInAs(page, 'Admin');
  const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
  await expect(sidebar).toHaveCSS('width', '272px');
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await expect(sidebar).toHaveCSS('width', '72px');
  await sidebar.getByRole('button', { name: 'Users & roles' }).click();
  await page.getByRole('menuitem', { name: 'Accounts' }).click();
  await expect(page).toHaveURL(/\/admin\/users$/);
  await page.reload();
  await expect(sidebar).toHaveCSS('width', '72px');
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();

  const group = sidebar.getByRole('button', { name: 'Users & roles' });
  await group.click();
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  await expect(sidebar.getByRole('link', { name: 'Accounts' })).toBeHidden();
});

test('phones get a drawer and a bottom bar', async ({ page }) => {
  test.skip(!isPhone());
  await signInAs(page, 'Admin');
  await expect(page.getByRole('complementary', { name: 'Sidebar' })).toBeHidden();
  const bar = page.getByRole('navigation', { name: 'Quick navigation' });
  await expect(bar.getByRole('link')).toHaveCount(4);
  await bar.getByRole('button', { name: 'More' }).click();
  await expect(page.getByRole('dialog', { name: 'Navigation' })).toBeVisible();
  await page.keyboard.press('Escape');
  await bar.getByRole('link', { name: 'Residents' }).click();
  await expect(page).toHaveURL(/\/admin\/residents$/);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the shell and home are accessible in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await signInAs(page, 'Super Admin');
    await expect(page.getByRole('region', { name: 'Overview' })).toContainText(/\d/);
    await expectAccessibleLayout(page);
    await openPage(page, 'Roles & permissions');
    await expect(page.getByText('Transportation Coordinator').first()).toBeVisible();
    await expectAccessibleLayout(page);
    await openNavigation(page);
    await expectAccessibleLayout(page);
  });
}

test('pages fit every supported width', async ({ page }) => {
  test.skip(isPhone());
  test.setTimeout(120_000);
  await signInAs(page, 'Admin');
  for (const path of ['/admin', '/admin/users', '/admin/facilities', '/admin/account']) {
    await page.goto(path);
    for (const width of [320, 375, 430, 768, 1024, 1280, 1920, 2560]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${path} at ${width}px`).toBeLessThanOrEqual(0);
    }
  }
});
