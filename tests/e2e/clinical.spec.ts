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

test('a nurse records, escalates and a doctor responds and signs', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  const concern = `Fictional concern ${unique()}`;
  await signInAs(page, 'Nurse');
  await page.goto('/nurse/residents?q=RES-DEMO-001');
  await page.getByRole('link', { name: /^View Kamala/ }).click();
  await expect(page.getByText(/Allergies: Penicillin \(severe\)/)).toBeVisible();

  await page.getByRole('tab', { name: 'Vital signs' }).click();
  await page.getByRole('button', { name: 'Record vital signs' }).click();
  await dialogOf(page).getByRole('button', { name: 'Save measurements' }).click();
  await expect(dialogOf(page).getByText('Record at least one measurement')).toBeVisible();
  // The form moves to the first problem; typing waits until it has.
  await expect(dialogOf(page).getByLabel('Systolic pressure (mmHg)')).toBeFocused();
  await dialogOf(page).getByLabel('Heart rate (/min)').fill('130');
  await submitDialog(page, 'Save measurements');
  await expect(page.getByText(/heart rate 130, approved range 50 to 110/).first()).toBeVisible();
  await page
    .getByRole('button', { name: /^Escalate: Kamala/ })
    .first()
    .click();
  await dialogOf(page).getByLabel('What is the concern?').fill(concern);
  await submitDialog(page, 'Raise escalation');

  await page.getByRole('tab', { name: 'Clinical records' }).click();
  const heading = `Daily report ${unique()}`;
  await page.getByRole('button', { name: 'New record' }).click();
  await chooseByText(page, 'Type of record', 'Daily health report');
  await dialogOf(page).getByRole('button', { name: 'Continue' }).click();
  await dialogOf(page).getByLabel('Summary').fill(heading);
  for (const label of ['General health', 'Mood', 'Mobility', 'Nutrition', 'Hydration']) {
    await dialogOf(page).getByLabel(label, { exact: true }).selectOption('GOOD');
  }
  await dialogOf(page).getByLabel('Nursing observations').fill('Fictional observations');
  await dialogOf(page).getByLabel('Ask a doctor to review it').selectOption('true');
  await dialogOf(page).getByLabel('Save as').selectOption('DRAFT');
  await submitDialog(page, 'Save record');
  await page.getByRole('link', { name: heading }).click();
  await expect(page.getByText('This is a draft.')).toBeVisible();
  await page.getByRole('button', { name: 'Sign record' }).click();
  await submitDialog(page, 'Sign');
  await expect(page.getByText('Awaiting review')).toBeVisible();
  const recordPath = new URL(page.url()).pathname.replace('/nurse/', '/doctor/');

  const doctor = await as(browser, 'Doctor');
  await openPage(doctor, 'Escalations');
  await doctor.getByLabel('Search escalations').fill(concern);
  await doctor.getByRole('button', { name: new RegExp(`^Acknowledge: .*${concern}`) }).click();
  await dialogOf(doctor).getByLabel('Your response').fill('Will review today');
  await submitDialog(doctor, 'Acknowledge');
  await expect(doctor.getByText('acknowledged: Will review today')).toBeVisible();

  await doctor.goto(recordPath);
  await doctor.getByRole('button', { name: 'Review', exact: true }).click();
  await dialogOf(doctor).getByLabel('Review note').fill('Noted');
  await submitDialog(doctor, 'Sign review');
  await expect(doctor.getByText(/Reviewed by Demo Doctor/)).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Amend' }).click();
  await dialogOf(page).getByLabel('Nursing observations').fill('Corrected observations');
  await dialogOf(page).getByLabel('Reason for the amendment').fill('Added a detail');
  await submitDialog(page, 'Sign amendment');
  await expect(page.getByRole('list', { name: 'Earlier versions' })).toContainText(
    'Fictional observations',
  );
  expect(errors).toEqual([]);
  await doctor.context().close();
});

test('an incident is reported, followed up and resolved', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const place = `Lounge ${unique()}`;
  await signInAs(page, 'Nurse');
  await openPage(page, 'Incidents');
  await page.getByRole('button', { name: 'Report incident' }).click();
  await chooseByText(page, 'Resident involved', 'Kamala');
  await dialogOf(page).getByLabel('Category').selectOption('FALL');
  await dialogOf(page).getByLabel('Severity').selectOption('MODERATE');
  await dialogOf(page).getByLabel('Where it happened').fill(place);
  await dialogOf(page).getByLabel('What happened').fill('Fictional fall');
  await submitDialog(page, 'Submit report');
  await expect(page.getByRole('heading', { level: 1, name: /^INC-/ })).toBeVisible();
  const path = new URL(page.url()).pathname.replace('/nurse/', '/care-manager/');

  const manager = await as(browser, 'Care Manager');
  await manager.goto(path);
  await manager.getByRole('button', { name: 'Start review' }).click();
  await dialogOf(manager).getByLabel('Review note').fill('Looking into it');
  await submitDialog(manager, 'Save review');
  await manager.getByRole('button', { name: 'Add action' }).click();
  await dialogOf(manager).getByLabel('What needs doing').fill('Check the floor');
  await submitDialog(manager, 'Save action');
  await manager.getByRole('button', { name: 'Complete: Check the floor' }).click();
  await dialogOf(manager).getByLabel('What was done').fill('Floor checked');
  await submitDialog(manager, 'Mark complete');
  await manager.getByRole('button', { name: 'Resolve', exact: true }).click();
  await dialogOf(manager).getByLabel('Resolution').fill('No hazard remains');
  await submitDialog(manager, 'Resolve incident');
  await expect(manager.getByRole('list', { name: 'Incident timeline' })).toContainText(
    'No hazard remains',
  );
  await manager.context().close();
});

test('an emergency alert is seen everywhere and acknowledged', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const place = `Garden ${unique()}`;
  const nurse = await as(browser, 'Nurse');
  await signInAs(page, 'Caregiver');
  await openPage(page, 'Emergency alerts');
  await expect(page.getByText(/do not contact an ambulance/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Raise emergency alert' }).click();
  await dialogOf(page).getByLabel('Where?').fill(place);
  await submitDialog(page, 'Raise alert now');
  await expect(page.getByRole('heading', { level: 1, name: new RegExp(place) })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Acknowledge' })).toHaveCount(0);

  await nurse.reload();
  await nurse.getByRole('link', { name: new RegExp(`^Open alert: .*${place}`) }).click();
  await nurse.getByRole('button', { name: 'Acknowledge' }).click();
  await expect(nurse.getByRole('list', { name: 'Response team' })).toContainText('Demo Nurse');
  await nurse.getByRole('button', { name: 'Resolve', exact: true }).click();
  await dialogOf(nurse).getByLabel('Outcome').fill('Everyone is safe');
  await submitDialog(nurse, 'Confirm');
  await expect(
    nurse.getByRole('link', { name: new RegExp(`^Open alert: .*${place}`) }),
  ).toHaveCount(0);
  await nurse.context().close();
});

test('a physiotherapist plans, books and records therapy', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  // Each project works with its own resident: one plan may be in force at a time.
  const person = isPhone() ? 'Anoma' : 'Sunil';
  const title = `Mobility ${unique()}`;
  await signInAs(page, 'Physiotherapist');
  await expect(page.getByRole('heading', { name: 'Rehabilitation overview' })).toBeVisible();
  await openPage(page, 'Rehabilitation plans');
  await page.getByRole('button', { name: 'New plan' }).click();
  await chooseByText(page, 'Resident', person);
  await dialogOf(page).getByLabel('Plan title').fill(title);
  await submitDialog(page, 'Create draft');
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await page.getByRole('button', { name: 'Add goal' }).click();
  await dialogOf(page).getByLabel('Goal').fill('Stands for one minute');
  await submitDialog(page, 'Save goal');
  await page.getByRole('button', { name: 'Start plan' }).click();
  await submitDialog(page, 'Start');
  await page.getByRole('button', { name: 'Record progress for goal 1' }).click();
  await dialogOf(page).getByLabel('Notes').fill('Managed well');
  await submitDialog(page, 'Save progress');
  await expect(page.getByRole('list', { name: 'Goals' })).toContainText('Managed well');

  await openPage(page, 'Therapy sessions');
  await page.getByRole('button', { name: 'Book session' }).click();
  await chooseByText(page, 'Resident', person);
  await dialogOf(page)
    .getByLabel('Start time')
    .fill(isPhone() ? '08:00' : '09:00');
  await dialogOf(page).getByLabel('Purpose').fill(title);
  await submitDialog(page, 'Book session');
  await page.getByLabel('Search by resident').fill(person);
  const booked = page
    .getByRole('list', { name: 'Therapy sessions' })
    .getByRole('listitem')
    .filter({ hasText: title });
  await booked.getByRole('button', { name: /^Record outcome/ }).click();
  await dialogOf(page).getByLabel('Outcome').selectOption('ATTENDED');
  await dialogOf(page).getByLabel('Session notes').fill('Worked hard');
  await dialogOf(page).getByLabel('Pain before (0 to 10)').fill('3');
  await submitDialog(page, 'Save outcome');
  await expect(booked).toContainText('Attended');

  await openPage(page, 'Rehabilitation plans');
  await page.getByLabel('Search by resident').fill(person);
  await page.getByRole('link', { name: new RegExp(title) }).click();
  await page.getByRole('button', { name: 'Close plan' }).click();
  await dialogOf(page).getByLabel('Closing note').fill('Browser test finished');
  await submitDialog(page, 'Close plan now');
  await expect(page.getByText('Completed', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

const PAGES: [RoleName, string, [path: string, heading: string][]][] = [
  [
    'Nurse',
    'nurse',
    [
      ['records', 'Clinical records'],
      ['vitals', 'Vital signs'],
      ['alert-limits', 'Alert limits'],
      ['escalations', 'Escalations'],
      ['laboratory', 'Laboratory records'],
      ['clinical-reports', 'Clinical reports'],
      ['incidents', 'Incidents'],
      ['emergencies', 'Emergency alerts'],
    ],
  ],
  [
    'Physiotherapist',
    'physiotherapist',
    [
      ['rehab-plans', 'Rehabilitation plans'],
      ['therapy-sessions', 'Therapy sessions'],
      ['equipment', 'Assistive equipment'],
    ],
  ],
];

for (const colorScheme of ['light', 'dark'] as const) {
  for (const [role, slug, pages] of PAGES) {
    test(`${slug} clinical pages are accessible in ${colorScheme} mode`, async ({ page }) => {
      test.setTimeout(180_000);
      const errors = collectErrors(page);
      await page.emulateMedia({ colorScheme });
      await signInAs(page, role);
      await expectAccessibleLayout(page);
      for (const [path, heading] of pages) {
        await page.goto(`/${slug}/${path}`);
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
        await expectAccessibleLayout(page);
      }
      await page.goto(`/${slug}/residents?q=RES-DEMO-001`);
      await page.getByRole('link', { name: /^View Kamala/ }).click();
      const tabs =
        role === 'Nurse'
          ? ['Allergies', 'Clinical records', 'Vital signs', 'Rehabilitation', 'Health timeline']
          : ['Allergies', 'Rehabilitation', 'Incidents'];
      for (const tab of tabs) {
        await page.getByRole('tab', { name: tab }).click();
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
        await expectAccessibleLayout(page);
      }
      expect(errors).toEqual([]);
    });
  }
}

test('clinical pages fit narrow and wide screens', async ({ page }) => {
  test.skip(isPhone(), 'Sizes are set explicitly; one browser is enough.');
  test.setTimeout(180_000);
  await signInAs(page, 'Doctor');
  for (const path of ['', '/records', '/vitals', '/alert-limits', '/laboratory', '/incidents']) {
    await page.goto(`/doctor${path}`);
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
});
