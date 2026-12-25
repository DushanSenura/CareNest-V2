import { expect, type Page, test } from '@playwright/test';
import { collectErrors, expectAccessibleLayout, openPage, signInAs, unique } from './support';

const isPhone = () => test.info().project.name === 'mobile';

async function goToStep(page: Page, title: string) {
  if (isPhone()) {
    const picker = page.getByLabel('Go to step');
    const label = (await picker.locator('option').allTextContents()).find((text) =>
      text.includes(title),
    )!;
    await picker.selectOption({ label });
  } else {
    await page
      .getByRole('navigation', { name: 'Registration steps' })
      .getByRole('button', { name: title })
      .click();
  }
  await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
}

test('a care manager starts, saves, resumes and submits a registration', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  const surname = `Register-${unique()}`;

  await signInAs(page, 'Care Manager');
  await openPage(page, 'Register resident');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Register new resident' }),
  ).toBeVisible();
  await page.getByLabel('First name *').fill('Amara');
  await page.getByLabel('Last name *').fill(surname);
  await page.getByLabel('Date of birth *').fill('1941-03-09');
  await expect(page.getByText(/^Age: \d+ years$/)).toBeVisible();
  await expectAccessibleLayout(page);

  await goToStep(page, 'Guardian & Family Details');
  await page.getByRole('button', { name: 'Add guardian' }).click();
  const guardian = page.getByRole('group', { name: 'Guardians 1' });
  await guardian.getByLabel('Full name *').fill('Nimal Fictional');
  await guardian.getByLabel('Relationship to resident *').selectOption('SON');
  await guardian.getByLabel('Phone number').fill('+94 11 000 0003');
  await guardian.getByLabel('Create a family login').check();
  await expect(page.getByRole('heading', { name: 'Family login accounts' })).toBeVisible();
  await expectAccessibleLayout(page);

  await goToStep(page, 'Admission Details');
  await page.getByLabel('Admission type *').selectOption('PERMANENT_RESIDENCE');
  await page.getByLabel('Expected admission date *').fill('2030-01-15');

  await goToStep(page, 'Medical History & Reports');
  await expect(page.getByLabel('Medical conditions *')).toHaveValue('');
  await page.getByLabel('Medical conditions *').selectOption('HISTORY_UNKNOWN');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'one.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\none\n') },
    { name: 'two.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a document') },
  ]);
  const uploads = page.getByRole('list', { name: 'Uploads' });
  await expect(uploads.getByRole('listitem').first()).toContainText('Done');
  await expect(uploads.getByRole('button', { name: 'Retry' })).toHaveCount(1);
  await expect(page.getByRole('list', { name: 'Documents' })).toContainText('one');
  await expectAccessibleLayout(page);

  await goToStep(page, 'Medication & Allergies');
  await page.getByLabel('Allergy information *').selectOption('NO_KNOWN_ALLERGIES');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText(/^Saved .*\d{4}/)).toBeVisible();

  // Leaving and coming back finds everything where it was.
  await page.getByRole('button', { name: 'Save & exit' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Residents' })).toBeVisible();
  await openPage(page, 'Admissions');
  await page.getByLabel('Search by name or reference').fill(surname);
  await page.getByRole('listitem').filter({ hasText: surname }).getByRole('link').click();
  await page.getByRole('link', { name: 'Registration form' }).click();
  await expect(page.getByLabel('Date of birth *')).toHaveValue('1941-03-09');

  await goToStep(page, 'Review & Registration');
  await expect(page.getByRole('button', { name: 'Approve admission' })).toHaveCount(0);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF' }).click();
  expect((await download).suggestedFilename()).toMatch(/^ADM-.*\.pdf$/);
  await expectAccessibleLayout(page);
  await page.getByRole('button', { name: 'Submit for review' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Submit registration' }).click();
  await expect(page.getByText('Awaiting a clinical or care assessment')).toBeVisible();

  expect(errors.filter((message) => !message.includes('status of 400'))).toEqual([]);
});
