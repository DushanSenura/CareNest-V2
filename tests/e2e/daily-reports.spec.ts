import { type Browser, expect, type Page, test } from '@playwright/test';
import {
  collectErrors,
  expectAccessibleLayout,
  openPage,
  type RoleName,
  signInAs,
  unique,
  pick,
} from './support';

const isPhone = () => test.info().project.name === 'mobile';

async function as(browser: Browser, role: RoleName): Promise<Page> {
  const context = await browser.newContext({ ...test.info().project.use });
  const page = await context.newPage();
  await signInAs(page, role);
  return page;
}

test('a caregiver records care in a round and the nurse reads it on the timeline', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  const note = `Enjoyed the garden ${unique()}`;
  await signInAs(page, 'Caregiver');
  await openPage(page, 'Daily care');
  await page.getByRole('tab', { name: 'Care rounds' }).click();
  // Each project writes about its own resident.
  await pick(page, 'Resident', { index: isPhone() ? 1 : 0 });
  await page
    .getByRole('group', { name: 'Care rounds' })
    .getByRole('button', { name: /^Afternoon/ })
    .click();
  await page.getByRole('button', { name: /^(Record|Record again): Lunch$/ }).click();
  const panel = page.getByRole('dialog', { name: 'Lunch' });
  await panel.getByRole('radio', { name: 'Some assistance' }).check();
  await panel.getByRole('radio', { name: 'More than half' }).check();
  await panel.getByLabel('Note (optional)').fill(note);
  // The time is set with the system's own menus.
  await panel.getByRole('button', { name: 'Now' }).click();
  await expect(
    panel.getByRole('button', { name: /^Time it happened \(optional\), hour/ }),
  ).not.toHaveText('--');
  await panel.getByRole('button', { name: 'Save record' }).click();
  await expect(panel).toHaveCount(0);
  const recorded = page.getByRole('list', { name: 'Round records' });
  await expect(recorded.getByText(note)).toBeVisible();
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);
  if (isPhone()) return;

  // The nurse finds it on the care timeline of the same resident.
  const nurse = await as(browser, 'Nurse');
  await nurse.goto(`/nurse/daily-care${new URL(page.url()).search}`);
  await nurse.getByRole('tab', { name: 'Care timeline' }).click();
  await expect(nurse.getByRole('list', { name: 'Care timeline' }).getByText(note)).toBeVisible();
  await nurse.context().close();
});

test('the report pages are accessible and fit every supported screen', async ({ page }) => {
  test.skip(isPhone(), 'Sizes are set explicitly; one browser is enough.');
  test.setTimeout(150_000);
  await signInAs(page, 'Caregiver');
  // A caregiver reads Daily reports too, and works in Daily care.
  await page.goto('/caregiver/daily-reports');
  await expect(page).toHaveURL(/\/caregiver\/daily-reports/);
  await expect(page.getByRole('heading', { level: 1, name: 'Daily reports' })).toBeVisible();
  await expectAccessibleLayout(page);
  await page.goto('/caregiver/daily-care');
  await page.getByRole('tab', { name: 'Care rounds' }).click();
  await expect(page.getByRole('group', { name: 'Care rounds' })).toBeVisible();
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

test('saved reports are a page of their own, and Daily reports lists the drafts', async ({
  page,
  browser,
}) => {
  test.skip(isPhone(), 'Sizes are set explicitly; one browser is enough.');
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await signInAs(page, 'Nurse');
  await openPage(page, 'Saved reports');
  await expect(page).toHaveURL(/\/nurse\/saved-reports/);
  await expect(page.getByRole('heading', { level: 1, name: 'Saved daily reports' })).toBeVisible();
  await expect(
    page.getByLabel('Search saved reports by resident, reference or report'),
  ).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  // The filters are the system's own menus, not the browser's.
  await pick(page, 'Show', 'Review required');
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await expectAccessibleLayout(page);

  // The Daily reports page lists the drafts, and is in the menu too.
  await openPage(page, 'Daily reports');
  await expect(page.getByRole('heading', { level: 1, name: 'Daily reports' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Draft daily reports' })).toBeVisible();
  await expect(
    page.getByLabel('Search draft reports by resident, reference or report'),
  ).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await expectAccessibleLayout(page);
  // There is no separate Draft reports page.
  await expect(
    page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Draft reports' }),
  ).toHaveCount(0);

  // A caregiver has Daily reports in the menu too.
  const caregiver = await as(browser, 'Caregiver');
  await openPage(caregiver, 'Daily reports');
  await expect(caregiver.getByRole('heading', { level: 1, name: 'Daily reports' })).toBeVisible();
  await expect(
    caregiver.getByRole('heading', { level: 2, name: 'Draft daily reports' }),
  ).toBeVisible();
  await caregiver.context().close();
  expect(errors).toEqual([]);
});
