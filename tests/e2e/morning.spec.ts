import { expect, type Page, test } from '@playwright/test';
import { collectErrors, expectAccessibleLayout, openPage, signInAs, unique } from './support';

const RESIDENT = 'Kamala Perera (fictional)';
const isPhone = () => test.info().project.name === 'mobile';

/** Opens a section from the side list, or from its own heading on a narrow screen. */
async function openSection(page: Page, title: string) {
  await expect(page.getByText(/Morning progress/)).toBeVisible();
  const heading = page.getByRole('button', { name: new RegExp(`^\\d+\\. ${title}`) });
  if (await heading.isVisible()) {
    if ((await heading.getAttribute('aria-expanded')) === 'false') await heading.click();
  } else {
    await page
      .getByRole('navigation', { name: 'Morning sections' })
      .getByRole('button', { name: new RegExp(`^${title}`) })
      .click();
  }
}

/** Daily care opens on the resident list; the morning is the first round of the care rounds. */
async function openMorning(page: Page) {
  const tab = page.getByRole('tab', { name: 'Care rounds' });
  if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
  const morning = page
    .getByRole('group', { name: 'Care rounds' })
    .getByRole('button', { name: /^Morning/ });
  if ((await morning.getAttribute('aria-pressed')) !== 'true') await morning.click();
}

const item = (page: Page, title: string) =>
  page.getByRole('listitem', { name: title, exact: true });

test('a caregiver works through the morning, keeps a draft and records it', async ({ page }) => {
  // The browser projects share one test caregiver and resident, so one of them writes.
  test.skip(isPhone(), 'The phone layout has its own test.');
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  const note = `Settled ${unique()}`;
  await signInAs(page, 'Caregiver');
  await openPage(page, 'Daily care');
  await page.getByRole('tab', { name: 'Care rounds' }).click();
  // Chosen by name: other tests may add residents while this one runs.
  await page.getByLabel('Resident', { exact: true }).selectOption({ label: RESIDENT });
  await page.waitForURL(/resident=/);
  await openMorning(page);
  await openSection(page, 'Bathing and personal hygiene');
  const face = item(page, 'Face washing');
  await face.getByRole('button', { name: /Record|Change my entry/ }).click();
  // Nothing is chosen for the caregiver.
  const before = await face.getByRole('radio', { checked: true }).count();
  expect(before === 0 || (await face.getByText(/Demo Caregiver/).count()) > 0).toBe(true);
  await face.getByRole('radio', { name: 'Completed', exact: true }).check();
  await face.getByLabel('Additional observations (optional)').fill(note);
  await expect(page.getByRole('status').filter({ hasText: 'Draft kept' })).toBeVisible();

  // The draft returns after a reload.
  await page.reload();
  await openMorning(page);
  await openSection(page, 'Bathing and personal hygiene');
  await expect(face.getByLabel('Additional observations (optional)')).toHaveValue(note);

  // Completed care without the help given is not accepted into the report.
  const save = page.getByRole('button', { name: 'Save Draft' });
  await face.getByRole('radio', { name: 'Completed', exact: true }).check();
  const independent = face.getByRole('radio', { name: 'Independent' });
  if (await independent.isChecked()) await independent.click();
  await save.click();
  await expect(face.getByText('Say what help was given for completed care')).toBeVisible();
  await face.getByRole('radio', { name: 'Some assistance' }).check();
  await save.click();
  await expect(
    page.getByRole('status').filter({ hasText: 'All changes saved to the report' }),
  ).toBeVisible();
  await expect(face.getByText('Completed', { exact: true }).first()).toBeVisible();

  await openSection(page, 'Breakfast and nutrition');
  await item(page, 'Breakfast').getByRole('button', { name: 'Record breakfast' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'Most of it (75%)' }).check();
  await dialog.getByRole('button', { name: 'Record in report' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(item(page, 'Breakfast').getByText(/75%/)).toBeVisible();

  await page.getByRole('button', { name: 'Add drink' }).click();
  await dialog.getByLabel('Drink').selectOption('WATER');
  await dialog.getByRole('button', { name: '150 ml' }).click();
  await dialog.getByRole('button', { name: 'Record in report' }).click();
  await expect(dialog).toHaveCount(0);

  await openSection(page, 'Toileting and continence');
  await page.getByRole('button', { name: 'Record bowel observation' }).click();
  await dialog.getByRole('radio', { name: /^BNO/ }).check();
  await dialog.getByRole('button', { name: 'Record in report' }).click();
  await expect(dialog).toHaveCount(0);

  for (const title of [
    'Wake-up and morning condition',
    'Medication and treatment',
    'Scheduled health checks',
    'Room and environmental safety',
    'Morning handover notes',
  ]) {
    await openSection(page, title);
  }
  await page.getByRole('button', { name: 'Previous section' }).click();
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);
});

test('on a phone the sections open one at a time and fit the screen', async ({ page }) => {
  test.skip(!isPhone(), 'For the phone project.');
  const errors = collectErrors(page);
  await signInAs(page, 'Caregiver');
  await openPage(page, 'Daily care');
  await openMorning(page);
  await openSection(page, 'Bathing and personal hygiene');
  await expect(page.getByRole('navigation', { name: 'Morning sections' })).toBeHidden();
  await expect(item(page, 'Face washing')).toBeVisible();
  await openSection(page, 'Oral and dental care');
  await expect(item(page, 'Face washing')).toHaveCount(0);
  await page.getByRole('button', { name: 'Next section' }).click();
  await expect(page.getByRole('button', { name: /^4\. Skin and eye care/ })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await page.getByRole('button', { name: /^Show summary/ }).click();
  await expect(page.getByRole('complementary', { name: 'Morning summary' })).toBeVisible();
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);
});

test('the morning form fits every supported screen in light and dark', async ({ page }) => {
  test.skip(isPhone(), 'Sizes are set explicitly; one browser is enough.');
  test.setTimeout(150_000);
  await signInAs(page, 'Caregiver');
  await page.goto('/caregiver/daily-care');
  await openMorning(page);
  await expect(page.getByText(/Morning progress/)).toBeVisible();
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [1440, 900],
    [2560, 1440],
  ] as const) {
    await page.setViewportSize({ width, height });
    await openSection(page, 'Bathing and personal hygiene');
    await expectAccessibleLayout(page);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectAccessibleLayout(page);
});

test('a nurse reads the same morning and sets a health check', async ({ page }) => {
  test.skip(isPhone(), 'One browser is enough.');
  await signInAs(page, 'Nurse');
  await page.goto('/nurse/daily-care');
  await openMorning(page);
  await page.getByRole('button', { name: 'Care schedule' }).click();
  const dialog = page.getByRole('dialog', { name: 'Morning care schedule' });
  await dialog
    .getByLabel('Activity or health check')
    .selectOption({ label: 'Health check: Body weight' });
  await dialog.getByLabel('Reason').fill('Weekly weighing');
  await expectAccessibleLayout(page);
  await dialog.getByRole('button', { name: 'Save setting' }).click();
  await expect(dialog.getByText('Body weight · 06:00').first()).toBeVisible();
  await dialog.getByRole('button', { name: 'End Body weight' }).first().click();
  await expect(dialog.getByRole('button', { name: 'End Body weight' })).toHaveCount(0);
});
