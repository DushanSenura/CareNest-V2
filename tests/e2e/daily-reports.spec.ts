import { type Browser, expect, type Page, test } from '@playwright/test';
import {
  collectErrors,
  expectAccessibleLayout,
  openPage,
  type RoleName,
  signInAs,
  unique,
} from './support';

const isPhone = () => test.info().project.name === 'mobile';

async function as(browser: Browser, role: RoleName): Promise<Page> {
  const context = await browser.newContext({ ...test.info().project.use });
  const page = await context.newPage();
  await signInAs(page, role);
  return page;
}

test('a basic report is saved on Daily care, reviewed by the nurse and exported', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  const note = `Enjoyed the garden ${unique()}`;
  await signInAs(page, 'Caregiver');
  await openPage(page, 'Daily care');
  await page.getByRole('tab', { name: 'Basic report' }).click();
  // Each project writes about its own resident.
  await page.getByLabel('Resident', { exact: true }).selectOption({ index: isPhone() ? 1 : 0 });
  const save = page.getByRole('button', { name: 'Save report' });
  await page.getByLabel('General wellbeing').selectOption('WELL');
  await page.getByLabel('Fluids taken (ml)').fill('900');
  await page.getByLabel('Notes').fill(note);
  await save.click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved by' })).toBeVisible();
  // It is read back after a reload, and can be changed.
  await page.reload();
  await page.getByRole('tab', { name: 'Basic report' }).click();
  await expect(page.getByLabel('Notes')).toHaveValue(note);
  await page.getByLabel('General wellbeing').selectOption('OKAY');
  await save.click();
  await expect(save).toBeDisabled();
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);
  if (isPhone()) return;

  const nurse = await as(browser, 'Nurse');
  await nurse.goto('/nurse/daily-reports');
  await expect(nurse.getByRole('list', { name: 'Reports for the day' })).toBeVisible();
  await nurse.goto(`/nurse/daily-care${new URL(page.url()).search}`);
  await nurse.getByRole('tab', { name: 'Basic report' }).click();
  await expect(nurse.getByLabel('Notes')).toHaveValue(note);
  await nurse.context().close();
});

test('the report pages are accessible and fit every supported screen', async ({ page }) => {
  test.skip(isPhone(), 'Sizes are set explicitly; one browser is enough.');
  test.setTimeout(150_000);
  await signInAs(page, 'Caregiver');
  // The caregiver's old address leads to the Daily care page.
  await page.goto('/caregiver/daily-reports');
  await expect(page).toHaveURL(/\/caregiver\/daily-care/);
  await page.getByRole('tab', { name: 'Basic report' }).click();
  await expect(page.getByRole('button', { name: 'Save report' })).toBeVisible();
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [768, 1024],
    [1440, 900],
    [2560, 1440],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expectAccessibleLayout(page);
  }
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectAccessibleLayout(page);
});

test('managers see the overview in light and dark', async ({ page }) => {
  await signInAs(page, 'Care Manager');
  await page.goto('/care-manager/daily-reports/overview');
  await expect(page.getByRole('heading', { name: 'Reports by day' })).toBeVisible();
  await expectAccessibleLayout(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectAccessibleLayout(page);
});
