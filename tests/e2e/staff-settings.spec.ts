import { expect, test } from '@playwright/test';
import { collectErrors, expectAccessibleLayout, signInAs, unique } from './support';

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

test('HR adds a leave type and keeps a colleague’s contact details and photograph', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  // Each project edits its own colleague, so the two cannot collide.
  const colleague = test.info().project.name === 'mobile' ? 'Demo Caregiver' : 'Demo Nurse';
  await signInAs(page, 'HR Manager');
  const dialog = page.getByRole('dialog');

  await page.goto('/hr-manager/leave');
  const name = `Study ${unique()}`
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .slice(0, 40)
    .trim();
  await page.getByRole('button', { name: 'Add leave type' }).click();
  await dialog.getByLabel('Name', { exact: true }).fill(name);
  await dialog.getByLabel('Days a year, if the same for all').fill('2');
  await dialog.getByRole('button', { name: 'Save leave type' }).click();
  await expect(dialog).toHaveCount(0);
  const shown = new RegExp(`${name.replace(/ +/g, ' ')}: 2 days a year`, 'i');
  await expect(page.getByRole('list', { name: 'Leave types' })).toContainText(shown);
  await expectAccessibleLayout(page);

  await page.goto('/hr-manager/staff');
  await page.getByRole('link', { name: new RegExp(`^${colleague}`) }).click();
  const phone = `011 ${Date.now().toString().slice(-7)}`;
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await dialog.getByLabel('Phone', { exact: true }).fill(phone);
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(phone)).toBeVisible();

  const picture = page.getByRole('img', { name: `Photograph of ${colleague}` });
  await page
    .getByLabel(/photograph \(PNG or JPEG\)/)
    .setInputFiles({ name: 'face.png', mimeType: 'image/png', buffer: PIXEL });
  await expect(picture).toBeVisible();
  await expectAccessibleLayout(page);
  await page.getByRole('button', { name: 'Remove photograph' }).click();
  await expect(picture).toHaveCount(0);
  expect(errors).toEqual([]);
});
