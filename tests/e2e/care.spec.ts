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
const dialogOf = (page: Page) => page.getByRole('dialog');

async function submitDialog(page: Page, button: string) {
  await dialogOf(page).getByRole('button', { name: button, exact: true }).click();
  await expect(dialogOf(page)).toHaveCount(0);
}

async function as(browser: Browser, role: RoleName): Promise<Page> {
  const context = await browser.newContext({ ...test.info().project.use });
  const page = await context.newPage();
  await signInAs(page, role);
  return page;
}

async function chooseByText(page: Page, label: string, text: string) {
  const select = dialogOf(page).getByLabel(label, { exact: true });
  const option = select.locator('option', { hasText: text });
  await expect(option).toHaveCount(1);
  await select.selectOption((await option.getAttribute('value'))!);
}

test('a plan is written, approved, carried out and reported', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  // Each project plans for its own resident: only one plan may be in preparation.
  const person = isPhone() ? 'Anoma Jayasinghe' : 'Sunil Fernando';
  const goal = `Drinks enough ${unique()}`;

  await signInAs(page, 'Care Manager');
  // Give the demonstration caregiver this resident.
  await page.goto(`/care-manager/residents?q=${isPhone() ? 'RES-DEMO-003' : 'RES-DEMO-002'}`);
  await page.getByRole('link', { name: new RegExp(`^View ${person}`) }).click();
  await page.getByRole('tab', { name: 'Care team' }).click();
  await page.getByRole('button', { name: 'Assign staff' }).click();
  await chooseByText(page, 'Staff member', 'Demo Caregiver');
  await submitDialog(page, 'Assign');

  await page.getByRole('tab', { name: 'Assessments' }).click();
  await page.getByRole('button', { name: 'New assessment' }).click();
  await dialogOf(page).getByLabel('Findings').fill('Fictional assessment');
  await submitDialog(page, 'Save assessment');

  await page.getByRole('tab', { name: 'Care plans' }).click();
  await page.getByRole('button', { name: 'New care plan' }).click();
  await submitDialog(page, 'Create draft');
  await expect(page.getByText('Draft', { exact: true }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Add goal' }).click();
  await dialogOf(page).getByLabel('Goal').fill(goal);
  await submitDialog(page, 'Save goal');
  await page.getByRole('button', { name: 'Add activity' }).click();
  await dialogOf(page).getByLabel('Activity', { exact: true }).fill('Offer water');
  await dialogOf(page).getByLabel('Times').fill('8 oclock');
  await dialogOf(page).getByRole('button', { name: 'Save activity' }).click();
  await expect(dialogOf(page).getByText('Use 24-hour times')).toBeVisible();
  await dialogOf(page).getByLabel('Times').fill('00:00, 23:59');
  await submitDialog(page, 'Save activity');

  await page.getByRole('button', { name: 'Submit for approval' }).click();
  await submitDialog(page, 'Submit');
  await page.getByRole('button', { name: 'Approve plan' }).click();
  await submitDialog(page, 'Approve');
  await expect(page.getByRole('button', { name: 'Record review' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add activity' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Record progress for goal 1' }).click();
  await dialogOf(page).getByLabel('Notes').fill('Good start');
  await submitDialog(page, 'Save progress');
  await expect(page.getByRole('list', { name: 'Goals' })).toContainText('Good start');

  await openPage(page, 'Care reports');
  await expect(page.getByRole('region', { name: 'By resident' })).toContainText(person);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  expect((await download).suggestedFilename()).toMatch(/^care-.*\.csv$/);

  expect(errors).toEqual([]);
});

test('tasks and handover pass between manager and caregiver', async ({ page, browser }) => {
  test.slow();
  const title = `Fictional task ${unique()}`;
  await signInAs(page, 'Care Manager');
  await openPage(page, 'Tasks');
  await page.getByRole('button', { name: 'New task' }).click();
  await dialogOf(page).getByLabel('Task', { exact: true }).fill(title);
  await chooseByText(page, 'Assigned to', 'Demo Caregiver');
  await submitDialog(page, 'Create task');

  const caregiver = await as(browser, 'Caregiver');
  await openPage(caregiver, 'Tasks');
  await caregiver.getByLabel('Search tasks').fill(title);
  await caregiver.getByRole('button', { name: `Done: ${title}` }).click();
  await submitDialog(caregiver, 'Mark as done');
  await expect(caregiver.getByText('Nothing matches your search')).toBeVisible();

  const summary = `Shift summary ${unique()}`;
  await openPage(caregiver, 'Shift handover');
  await caregiver.getByRole('button', { name: 'New handover' }).click();
  await dialogOf(caregiver).getByLabel('Summary of the shift').fill(summary);
  await dialogOf(caregiver).getByRole('button', { name: 'Add resident note' }).click();
  await chooseByText(caregiver, 'Resident', 'Kamala');
  await dialogOf(caregiver).getByLabel('Note', { exact: true }).fill('Ate well');
  await submitDialog(caregiver, 'Save handover');

  await openPage(page, 'Shift handover');
  await page.getByLabel('Search handover summaries').fill(summary);
  await expect(
    page.getByRole('list', { name: 'Shift handover' }).getByRole('listitem').first(),
  ).toContainText('Ate well');
  await page.getByRole('button', { name: /^Mark as read: .* handover by Demo Caregiver$/ }).click();
  await expect(page.getByText('Read by Demo Care Manager')).toBeVisible();
  await caregiver.context().close();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`care pages are accessible in ${colorScheme} mode`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = collectErrors(page);
    await page.emulateMedia({ colorScheme });
    await signInAs(page, 'Care Manager');
    await expectAccessibleLayout(page);
    for (const [path, heading] of [
      ['daily-care', 'Daily care'],
      ['care-plans', 'Care plans'],
      ['care-plans/support-plan', 'Interim support plan'],
      ['care-templates', 'Care plan templates'],
      ['tasks', 'Tasks'],
      ['handover', 'Shift handover'],
      ['care-reports', 'Care reports'],
    ] as const) {
      await page.goto(`/care-manager/${path}`);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      if (path === 'daily-care') {
        // The report arrives after the page does, and fades in.
        await expect(page.getByRole('button', { name: 'Save report' })).toBeVisible();
      }
      if (path === 'care-reports') {
        await expect(page.getByText('of due care was fully done')).toBeVisible();
      }
      await expectAccessibleLayout(page);
    }
    await page.goto('/care-manager/care-plans');
    await page.getByLabel('Search by resident or title').fill('Everyday care');
    await page
      .getByRole('link', { name: /^Open plan of Kamala/ })
      .first()
      .click();
    await expect(page.getByRole('list', { name: 'Care activities' })).toBeVisible();
    await expectAccessibleLayout(page);
    expect(errors).toEqual([]);
  });
}

test('an interim support plan is written and approved', async ({ page, browser }) => {
  test.skip(test.info().project.name === 'mobile', 'One plan for each resident is written once.');
  const errors = collectErrors(page);
  const service = `Prefers the morning ${unique()}`;
  await signInAs(page, 'Care Manager');
  await page.goto('/care-manager/care-plans/support-plan');
  await page.getByLabel('Resident', { exact: true }).selectOption({ index: 1 });
  await page.getByRole('button', { name: /^(Write plan|Revise plan|Edit draft)$/ }).click();
  await page.getByLabel('Review on').fill('2099-01-01');
  await page.getByLabel('Service to be provided: showering / dressing').fill(service);
  await expectAccessibleLayout(page);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft not yet approved')).toBeVisible();
  await page.getByRole('button', { name: 'Approve plan' }).click();
  await expect(page.getByText(`Service to be provided: ${service}`)).toBeVisible();
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);

  // Someone who only reads care plans is offered nothing to change.
  const context = await browser.newContext({ ...test.info().project.use });
  const carer = await context.newPage();
  await signInAs(carer, 'Caregiver');
  await carer.goto('/caregiver/care-plans/support-plan');
  await carer.getByLabel('Resident', { exact: true }).selectOption({ index: 1 });
  await expect(carer.getByRole('heading', { name: 'Plan in force' })).toBeVisible();
  await expect(carer.getByRole('button', { name: /plan|draft/i })).toHaveCount(0);
  await context.close();
});

test('the caregiver’s pages fit small and large screens', async ({ page }) => {
  test.skip(isPhone(), 'Sizes are set explicitly; one browser is enough.');
  test.setTimeout(150_000);
  await signInAs(page, 'Caregiver');
  for (const path of ['', '/residents', '/daily-care', '/tasks', '/handover', '/care-plans']) {
    await page.goto(`/caregiver${path}`);
    for (const width of [320, 390, 768, 1024, 1366, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      await expect
        .poll(
          () =>
            page.evaluate(
              () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
            ),
          { message: `${path} at ${width}px` },
        )
        .toBeLessThanOrEqual(0);
    }
  }
  // A phone's bottom bar leads straight to today's care.
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole('navigation', { name: 'Quick navigation' })
    .getByRole('link', { name: 'Care' })
    .click();
  await expect(page).toHaveURL(/\/caregiver\/daily-care$/);
});
