import { expect, test } from '@playwright/test';
import {
  activate,
  collectErrors,
  createAccount,
  expectAccessibleLayout,
  signInAs,
  openPage,
  unique,
} from './support';

test('Super Admin creates and edits an organization', async ({ page }) => {
  const errors = collectErrors(page);
  const name = `Browser Care ${unique()}`;
  await signInAs(page, 'Super Admin');
  await openPage(page, 'Organizations');
  await page.getByRole('button', { name: 'New organization' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog.getByText('Enter at least 2 characters')).toBeVisible();
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByLabel('Short identifier').fill(name.toLowerCase().replaceAll(' ', '-'));
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByLabel('Search organizations').fill(name);
  await expect(page.getByRole('list', { name: 'Organizations' }).getByRole('listitem')).toHaveCount(
    1,
  );
  await page.getByRole('button', { name: `Edit ${name}` }).click();
  await dialog.getByLabel('Status').selectOption('INACTIVE');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(
    page.getByRole('list', { name: 'Organizations' }).getByText('Inactive'),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test('Admin creates a facility and a branch', async ({ page }) => {
  const errors = collectErrors(page);
  const suffix = unique().toUpperCase();
  const facility = `Garden House ${suffix}`;
  await signInAs(page, 'Admin');
  await openPage(page, 'Facilities & branches');
  const dialog = page.getByRole('dialog');

  await page.getByRole('button', { name: 'New facility' }).click();
  await dialog.getByLabel('Code').fill(`G-${suffix}`);
  await dialog.getByLabel('Name').fill(facility);
  await dialog.getByLabel('Time zone').fill('Asia/Colombo');
  await dialog.getByLabel('Resident capacity').fill('18');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByRole('button', { name: 'New branch' }).click();
  await dialog.getByLabel('Facility').selectOption({ label: facility });
  await dialog.getByLabel('Code').fill('EAST');
  await dialog.getByLabel('Name').fill(`East ${suffix}`);
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByLabel('Search facilities').fill(facility);
  const row = page
    .getByRole('list', { name: 'Facilities' })
    .getByRole('listitem')
    .filter({ hasText: facility });
  await expect(row).toContainText('1 branches · 0 role assignments · capacity 18');
  await page.getByRole('button', { name: `Edit ${facility}` }).click();
  await dialog.getByLabel('Resident capacity').fill('');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toContainText('0 role assignments');
  await expect(row).not.toContainText('capacity');
  expect(errors).toEqual([]);
});

test('Admin edits, suspends and reactivates an account', async ({ page, browser }) => {
  test.slow();
  const account = await createAccount(browser);
  const holder = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const holderPage = await holder.newPage();
  await activate(holderPage, account);

  await signInAs(page, 'Admin');
  await openPage(page, 'Accounts');
  await page.getByLabel('Search by name or email').fill(account.email);
  const list = page.getByRole('list', { name: 'Accounts' });
  await expect(list.getByRole('listitem')).toHaveCount(1);
  const dialog = page.getByRole('dialog');

  await page.getByRole('button', { name: 'Manage Browser Test' }).click();
  await dialog.getByRole('button', { name: 'Edit details' }).click();
  await dialog.getByLabel('Last name').fill('Renamed');
  await dialog.getByRole('button', { name: 'Save changes' }).click();

  await page.getByRole('button', { name: 'Manage Browser Renamed' }).click();
  await dialog.getByRole('button', { name: 'Change primary role' }).click();
  await dialog.getByLabel('Role').selectOption({ label: 'Caregiver' });
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(list.getByText(/Caregiver · Lakeside/)).toBeVisible();

  await page.getByRole('button', { name: 'Manage Browser Renamed' }).click();
  await dialog.getByRole('button', { name: 'Suspend account' }).click();
  await dialog.getByRole('button', { name: 'Confirm' }).click();
  await expect(list.getByText('Suspended')).toBeVisible();

  // The suspended person is signed out at their next action.
  await holderPage.reload();
  await expect(holderPage).toHaveURL(/\/login/);

  await page.getByRole('button', { name: 'Manage Browser Renamed' }).click();
  await dialog.getByRole('button', { name: 'Reactivate account' }).click();
  await dialog.getByRole('button', { name: 'Confirm' }).click();
  await expect(list.getByText('Active', { exact: true })).toBeVisible();
  await holder.close();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`signed-in pages are accessible in ${colorScheme} mode`, async ({ page }) => {
    // Several full accessibility scans, the first of a home page with many panels.
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme });
    await page.goto('/login');
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
    await expectAccessibleLayout(page);

    await signInAs(page, 'Admin');
    await expectAccessibleLayout(page);
    for (const [link, text] of [
      ['Facilities & branches', 'Lakeside House (fictional)'],
      ['Accounts', '@carenest.com'],
    ] as const) {
      await openPage(page, link);
      await expect(page.getByText(text).first()).toBeVisible();
      await expectAccessibleLayout(page);
    }
    await page.getByRole('button', { name: 'New account' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expectAccessibleLayout(page);
  });
}
