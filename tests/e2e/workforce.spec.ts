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

const localDate = (offset: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(
    new Date(Date.now() + offset * 86_400_000),
  );

test('a person clocks in and asks for leave, and HR approves it', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  // Each project acts for its own person: only one attendance entry may be open.
  const role: RoleName = isPhone() ? 'Kitchen Manager' : 'Inventory Officer';
  await signInAs(page, role);
  await openPage(page, 'My work');
  await page.getByRole('button', { name: 'Clock in', exact: true }).click();
  await expect(page.getByText(/^Clocked in since/)).toBeVisible();
  await page.getByRole('button', { name: 'Clock out', exact: true }).click();
  await expect(page.getByText('Not clocked in.')).toBeVisible();

  const reason = `Fictional leave ${unique()}`;
  const offset = 40 + Math.floor(Math.random() * 250);
  await page.getByRole('button', { name: 'Request leave' }).click();
  await dialogOf(page).getByLabel('First day').fill(localDate(offset));
  await dialogOf(page).getByLabel('Last day').fill(localDate(offset));
  await dialogOf(page).getByLabel('Reason').fill(reason);
  await submitDialog(page, 'Send request');
  await expect(page.getByRole('list', { name: 'My leave' })).toContainText('Pending');
  await page
    .getByRole('list', { name: 'My leave' })
    .getByRole('listitem')
    .filter({ hasText: 'Pending' })
    .first()
    .getByLabel('Add a supporting document')
    .setInputFiles({
      name: 'note.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 fictional note'),
    });
  await expect(page.getByText('Document attached.')).toBeVisible();
  await expect(page.getByRole('link', { name: /^Supporting document/ }).first()).toBeVisible();
  await expectAccessibleLayout(page);

  const hr = await as(browser, 'HR Manager');
  await openPage(hr, 'Leave requests');
  await hr.getByLabel('Search by name').fill(role);
  const entry = hr
    .getByRole('list', { name: 'Leave requests' })
    .getByRole('listitem')
    .filter({ hasText: reason });
  await expect(entry.getByRole('link', { name: /^Supporting document/ })).toBeVisible();
  await entry.getByRole('button', { name: /^Approve:/ }).click();
  await submitDialog(hr, 'Confirm');
  await page.reload();
  await expect(page.getByRole('list', { name: 'My leave' })).toContainText('Approved');
  expect(errors).toEqual([]);
  await hr.context().close();
});

test('HR sets a training requirement and reads the monthly summary', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  await signInAs(page, 'HR Manager');
  const name = `Fictional induction ${unique()}`;
  await page.goto('/hr-manager/credentials');
  await page.getByRole('tab', { name: 'Requirements', exact: true }).click();
  await page.getByRole('button', { name: 'Add requirement' }).click();
  await dialogOf(page).getByLabel('Name', { exact: true }).fill(name);
  await submitDialog(page, 'Save requirement');
  await expect(page.getByRole('list', { name: 'Mandatory requirements' })).toContainText(name);
  await expectAccessibleLayout(page);

  await page.getByRole('tab', { name: 'Outstanding', exact: true }).click();
  await expect(page.getByText(`${name}: Missing`).first()).toBeVisible();
  await expectAccessibleLayout(page);

  await page.getByRole('tab', { name: 'Requirements', exact: true }).click();
  await page.getByRole('button', { name: `Remove requirement: ${name}` }).click();
  await submitDialog(page, 'Remove requirement');
  await expect(page.getByText(name)).toHaveCount(0);

  await page.goto('/hr-manager/attendance');
  await page.getByRole('tab', { name: 'Monthly summary', exact: true }).click();
  await page.getByLabel('Search by name').fill('Nurse');
  await expect(page.getByRole('list', { name: 'Monthly summary' })).toContainText(
    'rostered shifts',
  );
  await expectAccessibleLayout(page);

  await page.goto('/hr-manager/staff');
  await page.getByRole('link', { name: /^Demo Nurse/ }).click();
  await expect(page.getByRole('heading', { name: 'Employment history' })).toBeVisible();
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);
});

test('pay is prepared, approved and authorized by three people', async ({ page, browser }) => {
  test.setTimeout(210_000);
  const errors = collectErrors(page);
  // Periods may not overlap, so each project pays a different month.
  const back = isPhone() ? 2 : 1;
  const now = new Date();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
  const to = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 0));
  const label = `Browser pay ${unique()}`;
  await signInAs(page, 'HR Manager');
  await openPage(page, 'Payroll');
  await page.getByRole('button', { name: 'New pay run' }).click();
  await dialogOf(page).getByLabel('Name of the run').fill(label);
  await dialogOf(page).getByLabel('First day').fill(from.toISOString().slice(0, 10));
  await dialogOf(page).getByLabel('Last day').fill(to.toISOString().slice(0, 10));
  await submitDialog(page, 'Prepare run');
  await expect(page.getByRole('heading', { level: 1, name: label })).toBeVisible();
  await page.getByRole('button', { name: 'Adjust pay: Demo Nurse' }).click();
  await dialogOf(page).getByLabel('Overtime hours').fill('2');
  await dialogOf(page).getByLabel('Bonuses and other earnings').fill('Bonus');
  await dialogOf(page).getByRole('button', { name: 'Save and recalculate' }).click();
  await expect(dialogOf(page).getByText('Write each line as')).toBeVisible();
  await dialogOf(page).getByLabel('Bonuses and other earnings').fill('Bonus = 1000 = Fictional');
  await submitDialog(page, 'Save and recalculate');
  const nurseLine = page
    .getByRole('list', { name: 'Pay lines' })
    .getByRole('listitem')
    .filter({ hasText: 'Demo Nurse' })
    .first();
  // 100000 basic + 5000 allowance + 1200 overtime + 1000 bonus, less 5% of basic.
  await expect(nurseLine).toContainText('LKR 102200.00');
  await page.getByRole('button', { name: 'Submit for approval' }).click();
  await submitDialog(page, 'Submit');
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
  const path = new URL(page.url()).pathname;

  const finance = await as(browser, 'Finance Officer');
  await finance.goto(path.replace('/hr-manager/', '/finance-officer/'));
  await finance.getByRole('button', { name: 'Approve', exact: true }).click();
  await submitDialog(finance, 'Approve run');
  await expect(finance.getByRole('button', { name: 'Authorize payment' })).toHaveCount(0);

  const admin = await as(browser, 'Admin');
  await admin.goto(path.replace('/hr-manager/', '/admin/'));
  await admin.getByRole('button', { name: 'Authorize payment' }).click();
  await dialogOf(admin).getByLabel('Payment reference').fill('FICTIONAL-REF');
  await submitDialog(admin, 'Record authorization');
  await expect(admin.getByText('Paid', { exact: true })).toBeVisible();

  const nurse = await as(browser, 'Nurse');
  await openPage(nurse, 'My work');
  await nurse.getByRole('link', { name: label }).click();
  // The list already shows the amount, so wait for the payslip itself.
  await expect(nurse.getByRole('heading', { level: 1, name: 'Payslip' })).toBeVisible();
  await expect(nurse.getByText('LKR 102200.00')).toBeVisible();
  await expectAccessibleLayout(nurse);
  expect(errors).toEqual([]);
  for (const other of [finance, admin, nurse]) await other.context().close();
});

test('a shift is rostered, offered, accepted and approved', async ({ page, browser }) => {
  test.setTimeout(210_000);
  const [giver, taker]: [RoleName, RoleName] = isPhone()
    ? ['Nutritionist', 'Activities Coordinator']
    : ['Physiotherapist', 'Pharmacist'];
  const offset = 9 + Math.floor(Math.random() * 20);
  const day = localDate(offset);
  const hour = String(1 + Math.floor(Math.random() * 20)).padStart(2, '0');
  await signInAs(page, 'Admin');
  await openPage(page, 'Shifts');
  await page.getByRole('button', { name: 'Roster shifts' }).click();
  // Other tests add facilities, so the demonstration facility is chosen by name.
  await chooseByText(page, 'Facility', 'Lakeside House');
  await dialogOf(page).getByLabel('Start time').fill(`${hour}:00`);
  await dialogOf(page).getByLabel('End time').fill(`${hour}:45`);
  await dialogOf(page).getByLabel('First day').fill(day);
  await dialogOf(page).getByLabel('Repeat until').fill(day);
  await dialogOf(page).getByLabel(`Demo ${giver}`, { exact: true }).check();
  await submitDialog(page, 'Create shifts');

  const first = await as(browser, giver);
  await openPage(first, 'Shifts');
  const offer = first.getByRole('button', {
    name: new RegExp(`^Offer swap: Demo ${giver}, ${hour}:00`),
  });
  // Each week is counted only once it has loaded.
  for (let week = 0; week < 6; week += 1) {
    await expect(first.getByRole('heading', { level: 2, name: /day/ }).first()).toBeVisible();
    await first.waitForLoadState('networkidle');
    if ((await offer.count()) > 0) break;
    await first.getByRole('button', { name: 'Next week' }).click();
  }
  await offer.first().click();
  await chooseByText(first, 'Colleague', `Demo ${taker}`);
  await submitDialog(first, 'Send offer');

  const second = await as(browser, taker);
  await openPage(second, 'Shifts');
  await second
    .getByRole('button', { name: new RegExp(`^Accept: Demo ${giver} to Demo ${taker}`) })
    .first()
    .click();
  await expect(second.getByRole('list', { name: 'Shift swaps' })).toContainText('Pending approval');

  await page.reload();
  await page
    .getByRole('button', { name: new RegExp(`^Approve: Demo ${giver} to Demo ${taker}`) })
    .first()
    .click();
  await submitDialog(page, 'Confirm');
  await expect(page.getByRole('list', { name: 'Shift swaps' })).toContainText('Approved');
  await first.context().close();
  await second.context().close();
});

test('an appointment is booked, rescheduled and shown on the calendar', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  const person = isPhone() ? 'Anoma' : 'Sunil';
  const title = `Check-up ${unique()}`;
  const day = localDate(5 + Math.floor(Math.random() * 18));
  const hour = String(1 + Math.floor(Math.random() * 20)).padStart(2, '0');
  await signInAs(page, 'Doctor');
  await openPage(page, 'Appointments');
  await page.getByRole('button', { name: 'New appointment' }).click();
  await chooseByText(page, 'Resident', person);
  await dialogOf(page).getByLabel('Title').fill(title);
  await dialogOf(page).getByLabel('Date').fill(day);
  await dialogOf(page).getByLabel('Starts').fill(`${hour}:00`);
  await dialogOf(page).getByLabel('Ends').fill(`${hour}:20`);
  await submitDialog(page, 'Book appointment');
  await page.getByLabel('Search by title').fill(title);
  await page.getByRole('link', { name: title }).click();
  await page.getByRole('button', { name: 'Change or reschedule' }).click();
  await dialogOf(page).getByLabel('Starts').fill(`${hour}:25`);
  await dialogOf(page).getByLabel('Ends').fill(`${hour}:45`);
  await dialogOf(page).getByRole('button', { name: 'Save appointment' }).click();
  await expect(dialogOf(page).getByText('Say why it is rescheduled.').first()).toBeVisible();
  await dialogOf(page).getByLabel('Reason, if the time changes').fill('Clinic moved');
  await submitDialog(page, 'Save appointment');
  await expect(page.getByRole('list', { name: 'Appointment history' })).toContainText(
    'Clinic moved',
  );

  await openPage(page, 'Calendar');
  await page.getByRole('button', { name: 'Agenda' }).click();
  await expect(page.getByRole('link', { name: new RegExp(title) })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export my events' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.ics$/);
  expect(errors).toEqual([]);
});

test('a task moves across the board and keeps its discussion', async ({ page }) => {
  test.setTimeout(150_000);
  const title = `Board task ${unique()}`;
  await signInAs(page, 'Care Manager');
  await openPage(page, 'Tasks');
  await page.getByRole('button', { name: 'New task' }).click();
  await dialogOf(page).getByLabel('Task', { exact: true }).fill(title);
  await submitDialog(page, 'Create task');
  await page.getByRole('button', { name: 'Board', exact: true }).click();
  const todo = page.getByRole('region', { name: 'To do' });
  await todo.getByRole('button', { name: `Start: ${title}` }).click();
  const doing = page.getByRole('region', { name: 'In progress' });
  await expect(doing.getByRole('link', { name: title })).toBeVisible();
  await doing.getByRole('link', { name: title }).click();
  await page.getByRole('button', { name: 'Add item' }).click();
  await dialogOf(page).getByLabel('Item').fill('First step');
  await submitDialog(page, 'Save item');
  await page.getByLabel('First step').click();
  await expect(page.getByLabel('First step')).toBeChecked();
  await page.getByRole('button', { name: 'Add comment' }).click();
  await dialogOf(page).getByLabel('Comment').fill('Under way');
  await submitDialog(page, 'Save comment');
  await expect(page.getByRole('list', { name: 'Comments' })).toContainText('Under way');
  await expect(page.getByRole('list', { name: 'Task history' })).toContainText('Commented');
});

test('a task waits for another, is escalated, and its work is checked', async ({
  page,
  browser,
}) => {
  test.setTimeout(210_000);
  const errors = collectErrors(page);
  const first = `Prepare room ${unique()}`;
  const second = `Admit to room ${unique()}`;
  await signInAs(page, 'Care Manager');
  await openPage(page, 'Tasks');
  for (const title of [first, second]) {
    await page.getByRole('button', { name: 'New task' }).click();
    await dialogOf(page).getByLabel('Task', { exact: true }).fill(title);
    await dialogOf(page).getByLabel('Category').selectOption('HOUSEKEEPING');
    await chooseByText(page, 'Assigned to', 'Demo Caregiver');
    await dialogOf(page).getByLabel('Someone else checks it when done').selectOption('true');
    await submitDialog(page, 'Create task');
  }
  await page.getByLabel('Search tasks').fill(second);
  await page.getByRole('link', { name: second }).click();
  const waits = page.getByLabel('Add a task to wait for');
  const option = waits.locator('option', { hasText: first });
  await expect(option).toHaveCount(1);
  await waits.selectOption((await option.getAttribute('value'))!);
  await expect(page.getByRole('list', { name: 'Waits for' })).toContainText('Not finished');
  await page.getByRole('button', { name: 'Escalate' }).click();
  await dialogOf(page).getByLabel('Reason').fill('Arrival brought forward');
  await submitDialog(page, 'Escalate task');
  await expect(page.getByRole('list', { name: 'Task history' })).toContainText(
    'Arrival brought forward',
  );
  await expectAccessibleLayout(page);

  const caregiver = await as(browser, 'Caregiver');
  await openPage(caregiver, 'Tasks');
  await caregiver.getByLabel('Search tasks').fill(first);
  await caregiver.getByRole('button', { name: `Done: ${first}` }).click();
  await submitDialog(caregiver, 'Mark as done');

  await openPage(page, 'Tasks');
  await page.getByLabel('Search tasks').fill(first);
  await page.getByLabel('Show').selectOption('awaiting');
  await page.getByRole('link', { name: first }).click();
  await page.getByRole('button', { name: 'Accept work' }).click();
  await submitDialog(page, 'Confirm');
  await expect(page.getByText('Checked by')).toBeVisible();
  expect(errors).toEqual([]);
  await caregiver.context().close();
});

test('a manager reads the month’s roster, workload and who is free', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await signInAs(page, 'Admin');
  await openPage(page, 'Shifts');
  await page.getByLabel('Schedule length').selectOption('month');
  await expect(page.getByRole('button', { name: 'Next month' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Workload' })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await expectAccessibleLayout(page);

  await openPage(page, 'Appointments');
  await expect(page.getByRole('list', { name: 'Colleague availability' })).toBeVisible();
  // Other tests add facilities, which may sort ahead of the one the demonstration staff work at.
  const facility = page.getByLabel('At facility');
  if (await facility.count()) await facility.selectOption({ label: 'Lakeside House (fictional)' });
  await expect(page.getByRole('list', { name: 'Colleague availability' })).toContainText(
    'Demo Nurse',
  );
  await expectAccessibleLayout(page);

  await openPage(page, 'Calendar');
  await page.getByLabel('Kind of event').selectOption('MAINTENANCE');
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);
});

const PAGES: [RoleName, string, [path: string, heading: string | RegExp][]][] = [
  [
    'HR Manager',
    'hr-manager',
    [
      ['staff', 'Employees'],
      ['attendance', 'Attendance'],
      ['leave', 'Leave requests'],
      ['credentials', 'Training and certifications'],
      ['payroll', 'Payroll'],
      ['hr-reports', 'Workforce reports'],
    ],
  ],
  [
    'Nurse',
    'nurse',
    [
      ['my-work', 'My work'],
      ['shifts', 'Shifts'],
      ['appointments', 'Appointments'],
      ['calendar', 'Calendar'],
    ],
  ],
];

for (const colorScheme of ['light', 'dark'] as const) {
  for (const [role, slug, pages] of PAGES) {
    test(`${slug} work pages are accessible in ${colorScheme} mode`, async ({ page }) => {
      test.setTimeout(180_000);
      const errors = collectErrors(page);
      await page.emulateMedia({ colorScheme });
      await signInAs(page, role);
      await expectAccessibleLayout(page);
      for (const [path, heading] of pages) {
        await page.goto(`/${slug}/${path}`);
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
        await page.waitForLoadState('networkidle');
        await expectAccessibleLayout(page);
      }
      if (role === 'HR Manager') {
        await page.goto('/hr-manager/staff?');
        await page.getByRole('link', { name: /^Demo Nurse/ }).click();
        for (const tab of ['Overview', 'Documents', 'Reviews', 'Pay', 'Leave']) {
          await page.getByRole('tab', { name: tab, exact: true }).click();
          await page.waitForLoadState('networkidle');
          await expectAccessibleLayout(page);
        }
      } else {
        await page.goto('/nurse/calendar');
        await page.getByRole('button', { name: 'Month' }).click();
        await page.waitForLoadState('networkidle');
        await expectAccessibleLayout(page);
      }
      expect(errors).toEqual([]);
    });
  }
}

test('work pages fit narrow and wide screens', async ({ page }) => {
  test.skip(isPhone(), 'Sizes are set explicitly; one browser is enough.');
  test.setTimeout(180_000);
  await signInAs(page, 'Admin');
  for (const path of [
    '',
    '/shifts',
    '/calendar',
    '/staff',
    '/payroll',
    '/appointments',
    '/tasks',
  ]) {
    await page.goto(`/admin${path}`);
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
