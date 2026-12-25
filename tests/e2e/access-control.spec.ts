import { expect, test } from '@playwright/test';
import {
  collectErrors,
  expectAccessibleLayout,
  openNavigation,
  openPage,
  signInAs,
} from './support';

const isPhone = () => test.info().project.name === 'mobile';

test('an administrator widens a role, sees it recorded and puts it back', async ({ page }) => {
  // One role is changed and restored, so only one browser does it.
  test.skip(isPhone(), 'The role is shared by both browsers.');
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  await signInAs(page, 'Admin');
  await openPage(page, 'Access control');
  await expect(page.getByRole('heading', { level: 1, name: 'Access control' })).toBeVisible();

  await page.getByRole('button', { name: /^Maintenance Officer/ }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Maintenance Officer role' }),
  ).toBeVisible();
  await expectAccessibleLayout(page);

  // Choosing a level is one click; the change is staged, not saved.
  const view = page.getByRole('radio', { name: 'Branches: View only' });
  await expect(page.getByRole('radio', { name: 'Branches: None' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await view.click();
  await expect(view).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('1 unsaved change: 1 to add, 0 to remove.')).toBeVisible();

  // The reason is required, so the change can be understood later.
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Say why, so the change can be understood later.')).toBeVisible();
  await page.getByLabel('Why is this changing?').fill('Fictional: needs the branch list');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Access changed.')).toBeVisible();
  await expect(
    page
      .getByRole('list', { name: 'Roles' })
      .getByRole('button', { name: /Maintenance Officer.*1 changed/ }),
  ).toBeVisible();
  await expect(page.getByText('1 change from the default are in force.')).toBeVisible();

  // Putting it back needs a reason too.
  await page.getByLabel('Why is this changing?').fill('Fictional: no longer needed');
  await page.getByRole('button', { name: 'Reset to default' }).click();
  await expect(
    page.getByRole('list', { name: 'Roles' }).getByRole('button', { name: /Maintenance Officer/ }),
  ).not.toContainText('changed');
  await expect(page.getByRole('radio', { name: 'Branches: None' })).toHaveAttribute(
    'aria-checked',
    'true',
  );

  // A person can be changed on their own, from the other tab.
  await page.getByRole('tab', { name: 'By member' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Members' })).toBeVisible();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);
});

test('only administrators have the page', async ({ page }) => {
  test.setTimeout(90_000);
  await signInAs(page, 'Care Manager');
  const navigation = await openNavigation(page);
  await expect(navigation.getByRole('link', { name: 'Access control' })).toHaveCount(0);
  await page.goto('/care-manager/access-control');
  await expect(page.getByText('You do not have access to this page')).toBeVisible();
});
