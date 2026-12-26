import { type Browser, expect, type Page, test } from '@playwright/test';
import {
  collectErrors,
  expectAccessibleLayout,
  openPage,
  type RoleName,
  signInAs,
} from './support';

async function as(browser: Browser, role: RoleName): Promise<Page> {
  const context = await browser.newContext({ ...test.info().project.use });
  const page = await context.newPage();
  await signInAs(page, role);
  return page;
}

const ruleOf = (page: Page, label: string) =>
  page.getByRole('list', { name: 'Alert rules' }).locator(':scope > li').filter({ hasText: label });

test('a clinical alert waits for a doctor to approve it', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  // Each project sets its own rule, so the two do not edit the same record.
  const label = test.info().project.name.includes('mobile')
    ? 'Missed daily care check'
    : 'Incident awaiting review';

  await signInAs(page, 'Admin');
  await openPage(page, 'Work alerts');
  await page.getByRole('button', { name: `Set rule: ${label}` }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Alert', { exact: true }).selectOption('yes');
  const threshold = dialog.getByLabel('Minutes without review');
  if (await threshold.count()) await threshold.fill('120');
  await dialog.getByRole('button', { name: 'Save rule' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(ruleOf(page, label)).toContainText('Waiting for approval');
  await expectAccessibleLayout(page);

  const doctor = await as(browser, 'Doctor');
  await openPage(doctor, 'Work alerts');
  await doctor.getByRole('button', { name: `Approve: ${label}` }).click();
  await expect(ruleOf(doctor, label)).toContainText('Approved by');
  await expectAccessibleLayout(doctor);

  expect(errors).toEqual([]);
});
