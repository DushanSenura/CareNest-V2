import { expect, type Page, test } from '@playwright/test';
import { collectErrors, expectAccessibleLayout, openNavigation, signInAs } from './support';

async function roleSelector(page: Page) {
  await openNavigation(page);
  await page.getByRole('button', { name: /Change role or location/ }).click();
  return page.getByRole('dialog', { name: 'Role and location' });
}

// Both layouts would change the same account, so they run on one.
test('the Super Admin adds a role, opens its dashboard and comes back', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop');
  const errors = collectErrors(page);
  await signInAs(page, 'Super Admin');
  const selector = await roleSelector(page);
  await selector.getByRole('link', { name: 'Add roles and locations' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Roles and locations' })).toBeVisible();
  const clear = page.getByRole('button', { name: 'Remove all' });
  await expect(page.getByRole('button', { name: 'Add role and location' })).toBeVisible();
  if (await clear.isVisible()) await clear.click();

  await page.getByRole('button', { name: 'Add role and location' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Role').selectOption('NURSE');
  await dialog.getByLabel('Organization').selectOption({ label: 'Demo Care Group (fictional)' });
  await dialog.getByLabel('Facility').selectOption({ label: 'Lakeside House (fictional)' });
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expectAccessibleLayout(page);

  const again = await roleSelector(page);
  await again.getByRole('button', { name: /^Switch to Nurse/ }).click();
  await expect(page).toHaveURL(/\/nurse$/);
  await expect(page.getByRole('heading', { level: 1, name: /^Welcome back/ })).toBeVisible();

  const back = await roleSelector(page);
  await expect(back.getByRole('link', { name: 'Add roles and locations' })).toHaveCount(0);
  await back.getByRole('button', { name: /^Switch to Super Admin/ }).click();
  await expect(page).toHaveURL(/\/super-admin$/);

  await page.goto('/super-admin/test-roles');
  await page.getByRole('button', { name: 'Remove all' }).click();
  await expect(page.getByText('No test roles yet')).toBeVisible();
  expect(errors).toEqual([]);
});

test('no other role is offered role testing', async ({ page }) => {
  await signInAs(page, 'Admin');
  await page.goto('/admin/test-roles');
  await expect(page.getByText('You do not have access to this page')).toBeVisible();
});
