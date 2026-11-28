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

/** The time now at the demonstration facility, so the new dose is due at once. */
const facilityTime = () =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Colombo',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date());

test('a medicine is stocked, prescribed, verified, dispensed and given', async ({
  page,
  browser,
}) => {
  test.setTimeout(210_000);
  const errors = collectErrors(page);
  // The allergen in the name matches the demonstration resident's recorded allergy.
  const name = `Penicillin-test ${unique()}`;
  const person = 'Kamala';

  await signInAs(page, 'Pharmacist');
  await expect(page.getByRole('heading', { name: 'Medication stock' })).toBeVisible();
  await openPage(page, 'Medication catalogue');
  await page.getByRole('button', { name: 'Add medicine' }).click();
  await dialogOf(page).getByLabel('Medication name').fill(name);
  await dialogOf(page).getByLabel('Strength').fill('250 mg');
  await dialogOf(page).getByLabel('Measurement unit').fill('capsule');
  await dialogOf(page).getByLabel('Active ingredients').fill('Penicillin');
  await submitDialog(page, 'Save medicine');

  await openPage(page, 'Medication stock');
  await page.getByRole('button', { name: 'Receive stock' }).click();
  await chooseByText(page, 'Medicine', name);
  await dialogOf(page).getByLabel('Batch number').fill('E2E-1');
  await dialogOf(page)
    .getByLabel('Expiry date')
    .fill(new Date(Date.now() + 200 * 86_400_000).toISOString().slice(0, 10));
  await dialogOf(page).getByLabel('Quantity received').fill('40');
  await submitDialog(page, 'Record receipt');
  await page.getByLabel('Search by medicine or batch number').fill(name);
  await expect(page.getByRole('list', { name: 'Medication stock' })).toContainText('40 × capsule');

  const doctor = await as(browser, 'Doctor');
  await openPage(doctor, 'Prescriptions');
  await doctor.getByRole('button', { name: 'New prescription' }).click();
  await chooseByText(doctor, 'Resident', person);
  await chooseByText(doctor, 'Medicine', name);
  await dialogOf(doctor).getByLabel('Dose, in the medicine’s unit').fill('1');
  await dialogOf(doctor).getByLabel('Times').fill(facilityTime());
  await dialogOf(doctor).getByRole('button', { name: 'Sign prescription' }).click();
  await expect(dialogOf(doctor).getByText('Recorded allergy: Penicillin').first()).toBeVisible();
  await dialogOf(doctor)
    .getByLabel('Reason to prescribe despite an allergy')
    .fill('Fictional specialist advice');
  await submitDialog(doctor, 'Sign prescription');
  await expect(doctor.getByRole('heading', { level: 1, name: new RegExp(name) })).toBeVisible();
  await expect(doctor.getByText(/Matches a recorded allergy/)).toBeVisible();
  const path = new URL(doctor.url()).pathname.replace('/doctor/', '/pharmacist/');

  await page.goto(path);
  await page.getByRole('button', { name: 'Verify', exact: true }).click();
  await submitDialog(page, 'Confirm verification');
  await page.getByRole('button', { name: 'Dispense', exact: true }).click();
  await chooseByText(page, 'Batch', 'E2E-1');
  await dialogOf(page).getByLabel('Quantity (capsule)').fill('10');
  await submitDialog(page, 'Dispense');
  await expect(page.getByText('10 × capsule')).toBeVisible();

  const nurse = await as(browser, 'Nurse');
  await openPage(nurse, 'Medication schedule');
  const list = nurse.getByRole('list', { name: new RegExp(`^Medication for ${person}`) });
  const slot = list.getByRole('listitem').filter({ hasText: name });
  await nurse.getByRole('button', { name: new RegExp(`^Given: ${name}`) }).click();
  await expect(dialogOf(nurse)).toContainText('1 × capsule');
  await submitDialog(nurse, 'Confirm given');
  await expect(slot).toContainText('Administered');
  await expect(nurse.getByRole('button', { name: new RegExp(`^Given: ${name}`) })).toHaveCount(0);

  await nurse.getByRole('button', { name: new RegExp(`^Correct: ${name}`) }).click();
  await dialogOf(nurse).getByLabel('Outcome').selectOption('REFUSED');
  await dialogOf(nurse).getByLabel('Reason, if not given in full').fill('Changed their mind');
  await dialogOf(nurse).getByLabel('Reason for the correction').fill('Recorded too soon');
  await submitDialog(nurse, 'Save correction');
  await expect(slot).toContainText('Refused');
  await expect(slot).toContainText('corrected: Recorded too soon');

  expect(errors).toEqual([]);
  await doctor.context().close();
  await nurse.context().close();
});

const PAGES: [RoleName, string, [path: string, heading: string][]][] = [
  [
    'Nurse',
    'nurse',
    [
      ['medication-schedule', 'Medication schedule'],
      ['prescriptions', 'Prescriptions'],
      ['administrations', 'Administration records'],
    ],
  ],
  [
    'Pharmacist',
    'pharmacist',
    [
      ['dispensing', 'Dispensing requests'],
      ['medicines', 'Medication catalogue'],
      ['medication-stock', 'Medication stock'],
      ['stock-movements', 'Stock movements'],
      ['medication-reports', 'Medication reports'],
    ],
  ],
];

for (const colorScheme of ['light', 'dark'] as const) {
  for (const [role, slug, pages] of PAGES) {
    test(`${slug} medication pages are accessible in ${colorScheme} mode`, async ({ page }) => {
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
      await page.goto(`/${slug}/prescriptions?`);
      await page
        .getByRole('link', { name: /^Exampline/ })
        .first()
        .click();
      await expect(page.getByRole('list', { name: 'Prescription history' })).toBeVisible();
      await expectAccessibleLayout(page);
      expect(errors).toEqual([]);
    });
  }
}

test('medication pages fit narrow and wide screens', async ({ page }) => {
  test.skip(isPhone(), 'Sizes are set explicitly; one browser is enough.');
  test.setTimeout(180_000);
  await signInAs(page, 'Pharmacist');
  for (const path of [
    '',
    '/prescriptions',
    '/dispensing',
    '/medicines',
    '/medication-stock',
    '/medication-schedule',
  ]) {
    await page.goto(`/pharmacist${path}`);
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
