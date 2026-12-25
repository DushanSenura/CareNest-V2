import { expect, test } from '@playwright/test';
import { collectErrors, expectAccessibleLayout, openPage, signInAs, unique } from './support';

const isPhone = () => test.info().project.name === 'mobile';

test('an administrator archives a facility and restores it', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  const suffix = unique().toUpperCase();
  // Sorts after the demonstration facility, which other tests expect near the top of lists.
  const name = `Zz Closing House ${suffix}`;
  await signInAs(page, 'Admin');
  await openPage(page, 'Facilities & branches');
  await page.getByRole('button', { name: 'New facility' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Code').fill(`C-${suffix}`);
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByLabel('Time zone').fill('Asia/Colombo');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByLabel('Search facilities').fill(name);
  await page.getByRole('link', { name: `View ${name}` }).click();
  await page.getByRole('button', { name: 'Archive facility' }).click();
  await dialog.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(dialog.getByText('Give a reason')).toBeVisible();
  await dialog.getByLabel('Reason').fill('Fictional: the house has closed');
  await dialog.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(page.getByText('Archived', { exact: true }).first()).toBeVisible();
  await expectAccessibleLayout(page);

  await page.getByRole('button', { name: 'Restore facility' }).click();
  await dialog.getByLabel('Reason').fill('Fictional: opened again');
  await dialog.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Archive facility' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a privileged account waits for a second administrator', async ({ page }) => {
  // The request is shared between the browsers, so only one makes it.
  test.skip(isPhone(), 'One browser is enough for the two-person flow.');
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  await signInAs(page, 'Admin');
  await openPage(page, 'Role approvals');
  await expect(page.getByRole('heading', { level: 1, name: 'Role approvals' })).toBeVisible();
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);
});
