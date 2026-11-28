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

/** A second person, in their own browser. */
async function as(browser: Browser, role: RoleName): Promise<Page> {
  const context = await browser.newContext({ ...test.info().project.use });
  const page = await context.newPage();
  await signInAs(page, role);
  return page;
}

const dialogOf = (page: Page) => page.getByRole('dialog');

async function submitDialog(page: Page, button: string) {
  await dialogOf(page).getByRole('button', { name: button }).click();
  await expect(dialogOf(page)).toHaveCount(0);
}

test('from enquiry to discharge, each step by the responsible role', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  const surname = `Journey-${unique()}`;
  const name = `Amara ${surname}`;

  // Reception takes the enquiry and starts the application.
  const reception = await as(browser, 'Receptionist');
  await openPage(reception, 'Enquiries');
  await reception.getByRole('button', { name: 'New enquiry' }).click();
  await dialogOf(reception).getByLabel('Name of the prospective resident').fill(name);
  await dialogOf(reception).getByLabel('Person enquiring').fill('Fictional Relative');
  await dialogOf(reception).getByRole('button', { name: 'Save enquiry' }).click();
  await expect(dialogOf(reception).getByText('Give a phone number or an email')).toBeVisible();
  await dialogOf(reception).getByLabel('Phone').fill('+94 11 000 0002');
  await submitDialog(reception, 'Save enquiry');

  await reception.getByLabel('Search by name or reference').fill(surname);
  await expect(
    reception.getByRole('list', { name: 'Admission enquiries' }).getByRole('listitem'),
  ).toHaveCount(1);
  await reception.getByRole('button', { name: /^Start application for/ }).click();
  await submitDialog(reception, 'Save draft');
  await expect(reception.getByRole('heading', { level: 1, name })).toBeVisible();
  const applicationPath = new URL(reception.url()).pathname.split('/receptionist')[1]!;

  await reception.getByRole('button', { name: 'Edit draft' }).click();
  await expect(dialogOf(reception).getByLabel('Care requirements')).toHaveCount(0);
  await dialogOf(reception).getByLabel('Date of birth').fill('1940-02-01');
  await submitDialog(reception, 'Save draft');
  await reception.getByRole('button', { name: 'Submit', exact: true }).click();
  await submitDialog(reception, 'Submit application');
  await expect(reception.getByRole('button', { name: 'Approve' })).toHaveCount(0);

  // The care manager assesses.
  const manager = await as(browser, 'Care Manager');
  await manager.goto(`/care-manager${applicationPath}`);
  await manager.getByRole('button', { name: 'Record assessment' }).click();
  await dialogOf(manager).getByLabel('Findings').fill('Fictional assessment findings');
  await submitDialog(manager, 'Save assessment');
  await expect(manager.getByRole('list', { name: 'Assessments' })).toContainText('Accept');

  // The administrator approves, attaches a document, records consent and admits.
  await signInAs(page, 'Admin');
  await page.goto(`/admin${applicationPath}`);
  await page.getByRole('button', { name: 'Upload document' }).click();
  await dialogOf(page).getByLabel('Title').fill('Application form');
  await dialogOf(page)
    .getByLabel('File')
    .setInputFiles({
      name: 'form.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7\nfictional\n'),
    });
  await submitDialog(page, 'Upload');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download Application form' }).click();
  expect((await download).suggestedFilename()).toBe('form.pdf');

  await page.getByRole('button', { name: 'Approve' }).click();
  await submitDialog(page, 'Approve application');
  await page.getByRole('button', { name: 'Confirm admission' }).click();
  await dialogOf(page).getByRole('button', { name: 'Admit resident' }).click();
  await expect(dialogOf(page).getByRole('alert')).toContainText('consent');
  await dialogOf(page).getByRole('button', { name: 'Cancel' }).click();

  await page.getByRole('link', { name: 'Open resident record' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await page.getByRole('tab', { name: 'Consent' }).click();
  await page.getByRole('button', { name: 'Record consent' }).click();
  await submitDialog(page, 'Record decision');
  await expect(page.getByRole('list', { name: 'Consent decisions' })).toContainText('Granted');
  await page.getByRole('tab', { name: 'Overview' }).click();
  await page.getByRole('link', { name: /^Admission ADM-/ }).click();
  await page.getByRole('button', { name: 'Confirm admission' }).click();
  await submitDialog(page, 'Admit resident');
  await expect(page.getByRole('list', { name: 'Admission history' })).toContainText('Admitted');

  await page.getByRole('link', { name: 'Open resident record' }).click();
  await expect(page.getByText('Active', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Care team' }).click();
  await page.getByRole('button', { name: 'Assign staff' }).click();
  await dialogOf(page)
    .getByLabel('Staff member')
    .selectOption({ label: 'Demo Caregiver · Caregiver' });
  await submitDialog(page, 'Assign');

  // The caregiver now sees this person, on their own screen size.
  const caregiver = await as(browser, 'Caregiver');
  await openPage(caregiver, 'Residents');
  await caregiver.getByRole('link', { name: `View ${name}` }).click();
  await expect(caregiver.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(caregiver.getByRole('button', { name: 'Discharge' })).toHaveCount(0);
  await expect(caregiver.getByRole('tab', { name: 'Documents' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Discharge' }).click();
  await dialogOf(page).getByLabel('Destination').fill('Home');
  await dialogOf(page).getByLabel('Reason').fill('Fictional recovery');
  await submitDialog(page, 'Confirm discharge');
  await expect(page.getByText('Discharged', { exact: true }).first()).toBeVisible();
  await page.getByRole('tab', { name: 'Timeline', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Timeline' })).toContainText('Status: Discharged');

  await caregiver.reload();
  await expect(caregiver.getByText('Resident not found.')).toBeVisible();
  // The one refused admission, before consent was recorded, is expected.
  expect(errors.filter((error) => !error.includes('status of 409'))).toEqual([]);
  for (const other of [reception, manager, caregiver]) await other.context().close();
});

test('reception sees the directory but no profile', async ({ page }) => {
  await signInAs(page, 'Receptionist');
  await openPage(page, 'Residents');
  await expect(page.getByRole('list', { name: 'Residents' })).toContainText('Perera');
  await expect(page.getByRole('link', { name: /^View / })).toHaveCount(0);
  await page.goto('/receptionist/residents/0b0f7d43-3f0e-4b8e-9d35-4a0f2f1b6a11');
  await expect(page.getByText('You do not have access to this page')).toBeVisible();
});

test('a facility manager runs departments, services and settings', async ({ page }) => {
  test.slow();
  const errors = collectErrors(page);
  const suffix = unique();
  await signInAs(page, 'Facility Manager');
  await expect(page.getByRole('list', { name: 'Capacity by facility' })).toContainText(
    'places taken',
  );

  await openPage(page, 'Departments');
  await page.getByRole('button', { name: 'New department' }).click();
  await dialogOf(page).getByLabel('Code').fill(`D-${suffix}`);
  await dialogOf(page).getByLabel('Name').fill(`Department ${suffix}`);
  await dialogOf(page).getByLabel('Head of department').selectOption({ label: 'Demo Nurse' });
  await submitDialog(page, 'Create department');
  await page.getByLabel('Search departments').fill(suffix);
  await expect(page.getByRole('list', { name: 'Departments' })).toContainText('Head: Demo Nurse');

  await openPage(page, 'Facility services');
  await page.getByRole('button', { name: 'New service' }).click();
  await dialogOf(page).getByLabel('Name').fill(`Service ${suffix}`);
  await submitDialog(page, 'Add service');

  await openPage(page, 'Facilities & branches');
  await page.getByRole('link', { name: 'View Lakeside House (fictional)' }).click();
  await page.getByRole('button', { name: 'Edit settings' }).click();
  await dialogOf(page).getByLabel('Visiting from').fill('09:00');
  await dialogOf(page).getByLabel('Visiting until').fill('18:00');
  await submitDialog(page, 'Save settings');
  await expect(page.getByText('09:00 to 18:00')).toBeVisible();
  expect(errors).toEqual([]);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`resident and facility pages are accessible in ${colorScheme} mode`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = collectErrors(page);
    await page.emulateMedia({ colorScheme });
    await signInAs(page, 'Admin');
    await expectAccessibleLayout(page);
    for (const [path, heading] of [
      ['residents', 'Residents'],
      ['admissions', 'Admission applications'],
      ['enquiries', 'Admission enquiries'],
      ['departments', 'Departments'],
      ['services', 'Facility services'],
      ['capacity', 'Capacity overview'],
      ['organization', 'Organization profile'],
    ] as const) {
      await page.goto(`/admin/${path}`);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expectAccessibleLayout(page);
    }
    await page.goto('/admin/residents?q=RES-DEMO-001');
    await page.getByRole('link', { name: /^View Kamala/ }).click();
    for (const tab of ['Overview', 'Family and contacts', 'Consent', 'Documents', 'Timeline']) {
      await page.getByRole('tab', { name: tab, exact: true }).click();
      await expectAccessibleLayout(page);
    }
    expect(errors).toEqual([]);
  });
}

test('new pages fit every supported width', async ({ page }) => {
  test.skip(isPhone(), 'Sizes are set explicitly; one browser is enough.');
  test.setTimeout(150_000);
  await signInAs(page, 'Admin');
  await page.goto('/admin/residents?q=RES-DEMO-001');
  const profile = await page.getByRole('link', { name: /^View Kamala/ }).getAttribute('href');
  for (const path of [
    '/admin',
    '/admin/residents',
    profile!,
    '/admin/enquiries',
    '/admin/capacity',
  ]) {
    await page.goto(path);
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
