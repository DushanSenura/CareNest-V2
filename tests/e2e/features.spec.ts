import { expect, test } from '@playwright/test';
import { collectErrors, expectAccessibleLayout, openPage, signInAs } from './support';

// Nothing is switched here: the demonstration organization is shared by every other test.
for (const [role, panel] of [
  ['Admin', 'Features'],
  ['Super Admin', 'Across the platform'],
] as const) {
  test(`${role} sees which features are on and where that was decided`, async ({ page }) => {
    const errors = collectErrors(page);
    await signInAs(page, role);
    await openPage(page, 'Features');
    await expect(page.getByRole('heading', { level: 1, name: 'Features' })).toBeVisible();
    await expect(page.getByRole('heading', { name: panel, exact: true }).last()).toBeVisible();
    await expect(page.getByText('Meals and nutrition').first()).toBeVisible();
    await expectAccessibleLayout(page);
    expect(errors).toEqual([]);
  });
}
