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

/** Opens the first resident's report of today, starting it if nobody has. */
async function openReport(page: Page) {
  const list = page.getByRole('list', { name: 'Reports for the day' });
  const row = list.getByRole('listitem').first();
  const start = row.getByRole('button', { name: /^Start report/ });
  const open = row.getByRole('link', { name: /^Open report/ });
  await expect(start.or(open)).toBeVisible();
  if (await start.isVisible()) await start.click();
  else await open.click();
  await expect(page).toHaveURL(/\/daily-reports\/[0-9a-f-]{36}$/);
}

const section = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Report sections' }).getByRole('button', { name });

test('a day is recorded by the caregiver, reviewed by the nurse and exported', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  const note = `Enjoyed it ${unique()}`;

  await signInAs(page, 'Caregiver');
  await openPage(page, 'Daily reports');
  await openReport(page);
  const url = new URL(page.url()).pathname;
  await expect(page.getByText(/Locks at midnight/)).toBeVisible();

  // Both projects write to the same report at once, each in its own section: a person has one
  // draft for each section.
  const target = isPhone()
    ? { name: 'Handover notes', form: 'Add to handover notes' }
    : { name: 'Hydration', form: 'Add to hydration' };
  await section(page, target.name).click();
  const form = page.getByRole('form', { name: target.form });
  if (isPhone()) {
    await form.getByLabel('For the next shift').fill('Settled this morning');
  } else {
    await form.getByLabel('Drink', { exact: true }).selectOption('TEA');
    await form.getByLabel('Amount taken (ml)').fill('180');
  }
  await form.getByLabel('Time observed').fill('00:00');
  await form.getByLabel('Note (optional)').fill(note);
  await expect(form.getByRole('status')).toHaveText(
    'All changes saved. Not yet part of the report.',
  );
  // The draft lives on the server, not in the browser.
  const stored = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
  );
  expect(stored).not.toContain(note);
  await page.reload();
  await section(page, target.name).click();
  await expect(form.getByLabel('Note (optional)')).toHaveValue(note);
  await form.getByRole('button', { name: 'Record in report' }).click();
  const records = page.getByRole('list', { name: `${target.name}: records` });
  await expect(records.getByText(note)).toBeVisible();
  await expect(form.getByLabel('Note (optional)')).toHaveValue('');

  if (!isPhone()) {
    await section(page, 'Toileting and elimination').click();
    const toileting = page.getByRole('form', { name: 'Add to toileting and elimination' });
    await toileting.getByRole('radio', { name: 'Bowel', exact: true }).check();
    await toileting.getByLabel('Time observed').fill('00:00');
    await toileting.getByRole('button', { name: 'Record in report' }).click();
    await expect(toileting.getByText('Choose the stool type')).toBeVisible();
    await toileting.getByRole('radio', { name: /Smooth and soft/ }).check();
    await toileting.getByRole('button', { name: 'Record in report' }).click();
    await expect(
      page.getByRole('list', { name: 'Toileting and elimination: records' }),
    ).toBeVisible();
  }
  for (const button of await page.getByRole('button', { name: 'Record in report' }).all()) {
    await expect(button).toBeEnabled();
  }
  await expectAccessibleLayout(page);

  await section(page, 'Summary').click();
  await expect(page.getByRole('heading', { name: 'Summary of the day' })).toBeVisible();
  await expect(page.getByText('Nothing recorded.').first()).toBeVisible();
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);
  // Reviewing while the other project writes would be refused as out of date.
  if (isPhone()) return;

  const nurse = await as(browser, 'Nurse');
  await nurse.goto(url.replace('/caregiver/', '/nurse/'));
  await nurse.getByRole('button', { name: 'Review', exact: true }).click();
  await nurse.getByRole('dialog').getByRole('button', { name: 'Save review' }).click();
  await expect(nurse.getByRole('dialog')).toHaveCount(0);
  await expect(nurse.getByText('Reviewed', { exact: true }).first()).toBeVisible();
  const download = nurse.waitForEvent('download');
  await nurse.getByRole('button', { name: 'Export PDF' }).click();
  expect((await download).suggestedFilename()).toMatch(/^DRR-.*\.pdf$/);
  await nurse.context().close();

  // A manager sees care detail, and clinical sections only in outline.
  const manager = await as(browser, 'Facility Manager');
  await manager.goto(url.replace('/caregiver/', '/facility-manager/'));
  await expect(section(manager, 'Hydration')).toBeVisible();
  await expect(section(manager, 'Toileting and elimination')).toHaveCount(0);
  await manager.context().close();
});

test('the report pages are accessible and fit every supported screen', async ({ page }) => {
  test.skip(isPhone(), 'Sizes are set explicitly; one browser is enough.');
  test.setTimeout(150_000);
  await signInAs(page, 'Nurse');
  await page.goto('/nurse/daily-reports');
  await expect(page.getByRole('list', { name: 'Reports for the day' })).toBeVisible();
  const caregiver = await page
    .context()
    .browser()!
    .newContext({ ...test.info().project.use });
  const other = await caregiver.newPage();
  await signInAs(other, 'Caregiver');
  await other.goto('/caregiver/daily-reports');
  await openReport(other);
  const report = new URL(other.url()).pathname.replace('/caregiver/', '/nurse/');
  await caregiver.close();

  const paths = ['/nurse/daily-reports', report, '/nurse/daily-reports/corrections'];
  for (const path of paths) {
    await page.goto(path);
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [430, 932],
      [768, 1024],
      [1366, 768],
      [1440, 900],
      [1920, 1080],
      [2560, 1440],
      [2560, 1600],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('main .animate-pulse')).toHaveCount(0);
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
    await page.setViewportSize({ width: 390, height: 844 });
    await expectAccessibleLayout(page);
  }
  // Every form, on a small phone.
  await page.goto(report);
  const sections = page.getByRole('navigation', { name: 'Report sections' }).getByRole('button');
  await expect(sections.first()).toBeVisible();
  for (let index = 0; index < (await sections.count()); index += 1) {
    await sections.nth(index).click();
    await expectAccessibleLayout(page);
  }
});

test('managers see the overview in light and dark', async ({ page }) => {
  await signInAs(page, 'Care Manager');
  await page.goto('/care-manager/daily-reports/overview');
  await expect(page.getByRole('heading', { name: 'Reports by day' })).toBeVisible();
  await expectAccessibleLayout(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectAccessibleLayout(page);
});
