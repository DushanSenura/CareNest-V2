import { expect, test } from '@playwright/test';
import {
  collectErrors,
  expectAccessibleLayout,
  openPage,
  signInAs,
  signOut,
  unique,
} from './support';

test('a nurse asks for help and an administrator answers', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  const subject = `Calendar stays blank ${unique()}`;

  await signInAs(page, 'Nurse');
  await openPage(page, 'Help');
  await page.getByText('I forgot my password. What do I do?').click();
  await expectAccessibleLayout(page);
  await openPage(page, 'Support');
  await page.getByRole('button', { name: 'New request' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Subject').fill(subject);
  await dialog.getByLabel('What happened').fill('Nothing appears after opening it.');
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('link', { name: subject })).toBeVisible();
  await expectAccessibleLayout(page);
  await signOut(page);

  await signInAs(page, 'Admin');
  await openPage(page, 'Support');
  await page.getByLabel('Search by subject').fill(subject);
  await page.getByRole('link', { name: subject }).click();
  await page.getByRole('button', { name: 'Reply' }).click();
  await dialog.getByLabel('Message').fill('Please update the browser.');
  await dialog.getByRole('button', { name: 'Send reply' }).click();
  await expect(page.getByRole('list', { name: 'History' })).toContainText(
    'Please update the browser.',
  );
  await page.getByRole('button', { name: 'Change status or owner' }).click();
  await dialog.getByLabel('Status').selectOption({ label: 'Resolved' });
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('list', { name: 'History' })).toContainText('OPEN to RESOLVED');
  await expectAccessibleLayout(page);
  await signOut(page);

  await signInAs(page, 'Nurse');
  await openPage(page, 'Support');
  await page.getByRole('link', { name: subject }).click();
  await expect(page.getByRole('list', { name: 'History' })).toContainText(
    'Please update the browser.',
  );
  await page.getByRole('button', { name: 'Close request' }).click();
  await expect(page.getByRole('button', { name: 'Reply' })).toHaveCount(0);
  expect(errors).toEqual([]);
});
