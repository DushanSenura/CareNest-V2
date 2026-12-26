import { type Browser, expect, type Page, test } from '@playwright/test';
import {
  collectErrors,
  expectAccessibleLayout,
  openPage,
  type RoleName,
  signInAs,
  unique,
} from './support';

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

const facilityDay = (offset = 0) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(
    new Date(Date.now() + offset * 86_400_000),
  );

test('an activity is planned, attended and completed, honouring a restriction', async ({
  page,
  browser,
}) => {
  test.setTimeout(210_000);
  const errors = collectErrors(page);
  const title = `Test singing ${unique()}`;

  await signInAs(page, 'Activities Coordinator');
  await openPage(page, 'Activities');
  await page.getByRole('button', { name: 'Plan activity' }).click();
  await dialogOf(page).getByLabel('Title').fill(title);
  await dialogOf(page).getByLabel('Date').fill(facilityDay());
  await dialogOf(page).getByLabel('Places').fill('5');
  await submitDialog(page, 'Save activity');
  await page.getByLabel('Search by title').fill(title);
  await page.getByRole('link', { name: title }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();

  await page.getByRole('button', { name: 'Add resident' }).click();
  await chooseByText(page, 'Resident', 'Anoma');
  await submitDialog(page, 'Add to list');
  await page.getByRole('button', { name: 'Complete', exact: true }).click();
  await dialogOf(page).getByLabel('How it went').fill('Fictional outcome');
  await dialogOf(page).getByRole('button', { name: 'Confirm' }).click();
  await expect(dialogOf(page)).toContainText('Record who attended');
  await dialogOf(page).getByRole('button', { name: 'Cancel', exact: true }).click();

  await page.getByRole('button', { name: /^Record: Anoma/ }).click();
  await dialogOf(page).getByLabel('Participation').selectOption('ATTENDED');
  await dialogOf(page).getByLabel('Engagement').selectOption('HIGH');
  await submitDialog(page, 'Save record');
  await page.getByRole('button', { name: 'Complete', exact: true }).click();
  await dialogOf(page).getByLabel('How it went').fill('Fictional outcome');
  await submitDialog(page, 'Confirm');
  await expect(page.getByRole('list', { name: 'Participants' })).toContainText('High engagement');
  await expect(page.getByRole('button', { name: 'Add resident' })).toHaveCount(0);

  // Only clinical staff restrict; the coordinator can read the restriction.
  const reason = `Fictional restriction ${unique()}`;
  const manager = await as(browser, 'Care Manager');
  await openPage(manager, 'Residents');
  await manager.getByRole('searchbox', { name: /^Search by name/ }).fill('Anoma');
  await manager.getByRole('link', { name: /Anoma/ }).click();
  await manager.getByRole('tab', { name: 'Activities' }).click();
  await manager.getByRole('button', { name: 'Add restriction' }).click();
  await dialogOf(manager).getByLabel('Outing', { exact: true }).click();
  await expect(dialogOf(manager).getByLabel('Outing', { exact: true })).toBeChecked();
  await dialogOf(manager).getByLabel('Clinical reason').fill(reason);
  await submitDialog(manager, 'Add restriction');

  await openPage(page, 'Activities');
  await page.getByRole('tab', { name: 'Resident preferences' }).click();
  const option = page.getByLabel('Resident', { exact: true }).locator('option', {
    hasText: 'Anoma',
  });
  await page
    .getByLabel('Resident', { exact: true })
    .selectOption((await option.getAttribute('value'))!);
  await expect(page.getByRole('list', { name: 'Activity restrictions' })).toContainText(reason);
  await expect(page.getByRole('button', { name: 'Add restriction' })).toHaveCount(0);

  expect(errors.filter((message) => !message.includes('status of 409'))).toEqual([]);
  await manager.context().close();
});

test('a visit is booked, approved, checked in with a pass and checked out', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  const visitor = `Fictional Visitor ${unique()}`;

  await signInAs(page, 'Receptionist');
  await expect(page.getByRole('heading', { name: 'Visitors today' })).toBeVisible();
  await openPage(page, 'Visits');
  await page.getByRole('button', { name: 'Book visit' }).click();
  await chooseByText(page, 'Visiting', 'Kamala');
  await dialogOf(page).getByLabel('Visitor’s name').fill(visitor);
  await dialogOf(page).getByLabel('Purpose of the visit').fill('Family visit');
  await submitDialog(page, 'Save booking');

  await page.getByLabel('Search by visitor, resident or pass').fill(visitor);
  const row = page.getByRole('list', { name: 'Visits' }).locator(':scope > li');
  await expect(row).toHaveCount(1);
  await row.getByRole('button', { name: /^Approve/ }).click();
  await row.getByRole('button', { name: /^Check in/ }).click();
  await row.getByRole('button', { name: /^Show pass/ }).click();
  await expect(dialogOf(page)).toContainText('VIS-');
  await dialogOf(page).getByRole('button', { name: 'Close pass' }).click();
  await row.getByRole('button', { name: /^Check out/ }).click();
  await expect(row).toContainText('Checked out');

  await openPage(page, 'Visitors');
  await page.getByLabel('Search by name').fill(visitor);
  await page.getByRole('button', { name: `Edit profile: ${visitor}` }).click();
  await dialogOf(page).getByLabel('Agrees to contact details being kept').selectOption('true');
  await dialogOf(page).getByLabel('Phone').fill('0000000000');
  await submitDialog(page, 'Save profile');
  // The other browser project's visitor may still be listed until the search narrows the list.
  await expect(
    page
      .getByRole('list', { name: 'Visitors' })
      .locator(':scope > li')
      .filter({ hasText: visitor }),
  ).toContainText('Agreed to contact details being kept on');

  await openPage(page, 'Visits');
  await page.getByRole('link', { name: 'Visitor report' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Visitor reports' })).toBeVisible();
  await expect(page.getByText('Different visitors')).toBeVisible();

  await openPage(page, 'Deliveries');
  const parcel = `Test parcel ${unique()}`;
  await page.getByRole('button', { name: 'Record delivery' }).click();
  await dialogOf(page).getByLabel('Addressed to').fill('Fictional Recipient');
  await dialogOf(page).getByLabel('What arrived').fill(parcel);
  await submitDialog(page, 'Save delivery');
  await page.getByRole('button', { name: `Hand over: ${parcel}` }).click();
  await submitDialog(page, 'Confirm handover');
  await expect(page.getByRole('list', { name: 'Deliveries' })).toContainText('Handed to');
  expect(errors).toEqual([]);
});

test('transport is requested, assigned, driven and completed', async ({ page, browser }) => {
  test.setTimeout(210_000);
  const errors = collectErrors(page);
  const destination = `Test clinic ${unique()}`;
  // Each browser project uses its own hours, so the one van is never double booked.
  const [departs, returns] =
    test.info().project.name === 'mobile' ? ['14:00', '15:00'] : ['09:00', '10:00'];

  const desk = await as(browser, 'Receptionist');
  await openPage(desk, 'Trips');
  await desk.getByRole('button', { name: 'Request transport' }).click();
  await dialogOf(desk).getByLabel('Purpose').fill('Fictional check-up');
  await dialogOf(desk).getByLabel('Pick up from').fill('Lakeside House');
  await dialogOf(desk).getByLabel('Take to').fill(destination);
  await dialogOf(desk).getByLabel('Departs').fill(departs!);
  await dialogOf(desk).getByLabel('Expected back').fill(returns!);
  await dialogOf(desk).getByLabel('Date').fill(facilityDay());
  await submitDialog(desk, 'Send request');

  await signInAs(page, 'Transportation Coordinator');
  await openPage(page, 'Trips');
  await page.getByLabel('Search by reference, purpose or destination').fill(destination);
  await page.getByRole('link', { name: new RegExp(destination) }).click();
  await page.getByRole('button', { name: 'Approve request' }).click();
  await page.getByRole('button', { name: 'Set date and time' }).click();
  await submitDialog(page, 'Save schedule');
  await page.getByRole('button', { name: 'Assign vehicle and driver' }).click();
  await chooseByText(page, 'Vehicle', 'DEMO-VAN-1');
  await chooseByText(page, 'Driver', 'Fictional Driver');
  await submitDialog(page, 'Save assignment');
  await page.getByRole('button', { name: 'Start trip' }).click();
  await dialogOf(page).getByLabel('Odometer reading').fill('1000');
  await submitDialog(page, 'Record departure');
  await page.getByRole('button', { name: 'Complete trip' }).click();
  await dialogOf(page).getByLabel('Odometer reading').fill('1012');
  await dialogOf(page).getByLabel('How it went').fill('Fictional return');
  await submitDialog(page, 'Record return');
  const history = page.getByRole('list', { name: 'Trip history' });
  await expect(history).toContainText('Completed');
  await expect(page.getByText('1000 to 1012')).toBeVisible();

  await openPage(page, 'Fleet');
  await expect(page.getByRole('list', { name: 'Vehicles' })).toContainText('Service due on');
  await expect(page.getByRole('list', { name: 'Availability' })).toContainText('Fictional Driver');
  const fault = `Test fault ${unique()}`;
  await page.getByRole('button', { name: 'Report fault: DEMO-VAN-1' }).click();
  await dialogOf(page).getByLabel('Fault', { exact: true }).fill(fault);
  await dialogOf(page).getByLabel('What happens').fill('Fictional symptom');
  await submitDialog(page, 'Send to maintenance');
  await expect(page.getByRole('list', { name: 'Vehicles' })).toContainText(fault);
  expect(errors).toEqual([]);
  await desk.context().close();
});

const PAGES: [RoleName, string, [path: string, heading: string][]][] = [
  [
    'Activities Coordinator',
    'activities-coordinator',
    [
      ['activities', 'Activities'],
      ['activity-reports', 'Activity reports'],
    ],
  ],
  [
    'Receptionist',
    'receptionist',
    [
      ['visits', 'Visits'],
      ['visitors', 'Visitors'],
      ['calls', 'Calls and enquiries'],
      ['deliveries', 'Deliveries'],
      ['visitor-reports', 'Visitor reports'],
      ['trips', 'Trips'],
    ],
  ],
  [
    'Transportation Coordinator',
    'transportation-coordinator',
    [
      ['trips', 'Trips'],
      ['fleet', 'Fleet'],
      ['transport-reports', 'Transport reports'],
    ],
  ],
];

for (const [role, slug, pages] of PAGES) {
  test(`${role} pages are accessible and fit the screen`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);
    await signInAs(page, role);
    await expectAccessibleLayout(page);
    for (const [path, heading] of pages) {
      await page.goto(`/${slug}/${path}`);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expectAccessibleLayout(page);
    }
    expect(errors).toEqual([]);
  });
}
