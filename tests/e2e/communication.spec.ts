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
  await expect(option.first()).toBeAttached();
  await select.selectOption((await option.first().getAttribute('value'))!);
}

const rowOf = (page: Page, list: string, text: string) =>
  page.getByRole('list', { name: list }).locator(':scope > li').filter({ hasText: text });

/** The linked resident of the seeded family account. */
async function openRelative(page: Page): Promise<string> {
  await openPage(page, 'My residents');
  const link = page.getByRole('list', { name: 'My residents' }).getByRole('link').first();
  const name = (await link.innerText()).trim();
  await link.click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  return name;
}

test('a family member sees published updates, asks to visit and gets a reply', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  const title = `Garden afternoon ${unique()}`;
  const subject = `Laundry question ${unique()}`;

  await signInAs(page, 'Guest / Family Member');
  const resident = await openRelative(page);
  await expect(page.getByRole('heading', { name: 'Settling in well' }).first()).toBeVisible();
  await expectAccessibleLayout(page);

  const nurse = await as(browser, 'Nurse');
  await openPage(nurse, 'Family updates');
  await nurse.getByRole('button', { name: 'Write update' }).click();
  await chooseByText(nurse, 'Resident', resident);
  await dialogOf(nurse).getByLabel('Title').fill(title);
  await dialogOf(nurse)
    .getByLabel('What the family will read')
    .fill('A fictional afternoon outside.');
  await submitDialog(nurse, 'Save draft');
  await nurse.getByLabel('Search by title').fill(title);
  // The author cannot publish their own words.
  await expect(rowOf(nurse, 'Updates', title)).toContainText('Draft');
  await expect(nurse.getByRole('button', { name: `Publish: ${title}` })).toHaveCount(0);

  const admin = await as(browser, 'Admin');
  await openPage(admin, 'Family updates');
  await admin.getByLabel('Search by title').fill(title);
  await admin.getByRole('button', { name: `Publish: ${title}` }).click();
  await expect(rowOf(admin, 'Updates', title)).toContainText('Published');
  await expectAccessibleLayout(admin);

  await page.reload();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();

  await page.getByRole('tab', { name: 'Visits' }).click();
  await page.getByRole('button', { name: 'Ask to visit' }).click();
  const day = new Date(Date.now() + (20 + Math.floor(Math.random() * 300)) * 86_400_000);
  const purpose = `Family visit ${unique()}`;
  await dialogOf(page).getByLabel('Date').fill(day.toISOString().slice(0, 10));
  await dialogOf(page).getByLabel('From').fill('14:00');
  await dialogOf(page).getByLabel('Until').fill('15:00');
  await dialogOf(page).getByLabel('Purpose of the visit').fill(purpose);
  await submitDialog(page, 'Send request');
  await expect(page.getByRole('list', { name: 'Your visits' })).toContainText('Requested');

  await openPage(page, 'Feedback and requests');
  await page.getByRole('button', { name: 'New request' }).click();
  await dialogOf(page).getByLabel('Subject').fill(subject);
  await dialogOf(page).getByLabel('Message').fill('Who looks after the laundry?');
  await submitDialog(page, 'Send');

  const desk = await as(browser, 'Receptionist');
  await openPage(desk, 'Family requests');
  await desk.getByLabel('Search by subject').fill(subject);
  await desk.getByRole('button', { name: `Reply to ${subject}` }).click();
  await dialogOf(desk).getByLabel('Reply').fill('Our housekeeping team does.');
  await dialogOf(desk).getByLabel('Then the request is').selectOption('RESOLVED');
  await submitDialog(desk, 'Send reply');

  await page.reload();
  await page.getByLabel('Search by subject').fill(subject);
  await expect(rowOf(page, 'Feedback and requests', subject)).toContainText(
    'Our housekeeping team does.',
  );
  await expectAccessibleLayout(page);
  await openPage(page, 'Notifications');
  await expect(page.getByRole('link', { name: 'Your request has a reply' }).first()).toBeVisible();
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);
});

test('colleagues message each other and an announcement is acknowledged', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  const text = `Linen delivery ${unique()}`;
  const title = `Fire drill ${unique()}`;

  await signInAs(page, 'Nurse');
  await openPage(page, 'Messages');
  await page.getByRole('button', { name: 'New message' }).click();
  await chooseByText(page, 'Colleague', 'Demo Care Manager');
  await dialogOf(page).getByLabel('Message', { exact: true }).fill(text);
  await submitDialog(page, 'Send');
  const log = page.getByRole('list', { name: 'Messages in this conversation' });
  await expect(log).toContainText(text);
  await expectAccessibleLayout(page);

  const manager = await as(browser, 'Care Manager');
  await openPage(manager, 'Messages');
  await manager.getByLabel('Search conversations and messages').fill(text);
  await manager.getByRole('link', { name: /Demo Nurse/ }).click();
  const theirs = manager.getByRole('list', { name: 'Messages in this conversation' });
  await expect(theirs).toContainText(text);
  await manager.getByLabel('Your message').fill(`Received: ${text}`);
  await manager.getByRole('button', { name: 'Send', exact: true }).click();
  // The open conversation refreshes on its own.
  await expect(log).toContainText(`Received: ${text}`, { timeout: 20_000 });

  const admin = await as(browser, 'Admin');
  await openPage(admin, 'Announcements');
  await admin.getByRole('tab', { name: 'Sent' }).click();
  await admin.getByRole('button', { name: 'New announcement' }).click();
  await dialogOf(admin).getByLabel('Title').fill(title);
  await dialogOf(admin).getByLabel('Announcement', { exact: true }).fill('A fictional drill.');
  await dialogOf(admin).getByLabel('Ask readers to acknowledge').selectOption('true');
  await submitDialog(admin, 'Publish');

  await openPage(page, 'Announcements');
  await page.getByLabel('Search by title').fill(title);
  await page.getByRole('button', { name: `Acknowledge: ${title}` }).click();
  await expect(rowOf(page, 'For you', title)).toContainText('Acknowledged');
  await expectAccessibleLayout(page);

  await admin.getByLabel('Search by title').fill(title);
  await admin.reload();
  await admin.getByRole('tab', { name: 'Sent' }).click();
  await admin.getByLabel('Search by title').fill(title);
  await expect(rowOf(admin, 'Sent announcements', title)).toContainText('acknowledged by 1');
  await admin.getByRole('button', { name: `Withdraw: ${title}` }).click();
  await expect(rowOf(admin, 'Sent announcements', title)).toContainText('Withdrawn');
  expect(errors).toEqual([]);
});

test('an administrator runs, exports and saves a report', async ({ page }) => {
  const errors = collectErrors(page);
  const name = `Census ${unique()}`;
  await signInAs(page, 'Admin');
  await openPage(page, 'Report centre');
  await page.getByLabel('Report', { exact: true }).selectOption('resident.census');
  const table = page.getByRole('region', { name: 'Resident census table' });
  await expect(table).toContainText('Lakeside House');
  await expectAccessibleLayout(page);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'PDF' }).click();
  expect((await download).suggestedFilename()).toMatch(/resident-census.*\.pdf$/);

  await page.getByRole('button', { name: 'Save report' }).click();
  await dialogOf(page).getByLabel('Name').fill(name);
  await submitDialog(page, 'Save report');
  await page.getByRole('tab', { name: 'Saved' }).click();
  await page.getByRole('button', { name: `Run now: ${name}` }).click();
  await expect(rowOf(page, 'Saved reports', name)).toContainText('Succeeded');
  const file = page.waitForEvent('download');
  await rowOf(page, 'Saved reports', name)
    .getByRole('button', { name: /^Download/ })
    .click();
  expect((await file).suggestedFilename()).toMatch(/\.csv$/);
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);
});

test('security staff review events, query the audit terminal and see backups', async ({ page }) => {
  const errors = collectErrors(page);
  await signInAs(page, 'Super Admin');
  await openPage(page, 'Audit logs');
  await page.getByRole('tab', { name: 'Terminal' }).click();
  const command = page.getByLabel('Command');
  const output = page.getByRole('log', { name: 'Audit terminal output' });
  await command.fill('tail 5');
  await command.press('Enter');
  await expect(output).toContainText(/(SUCCESS|FAILURE|DENIED) +[a-z_]+\.[a-z_]+/);
  // Other tests run alongside, so the sign-in need not be among the newest five.
  await command.fill('search auth.login');
  await command.press('Enter');
  await expect(output).toContainText('auth.login');
  await command.fill('cat .env');
  await command.press('Enter');
  await expect(output).toContainText('Unknown command');
  await expectAccessibleLayout(page);

  await openPage(page, 'Security events');
  await expect(page.getByRole('heading', { level: 1, name: 'Security events' })).toBeVisible();
  await expectAccessibleLayout(page);
  await openPage(page, 'Access reviews');
  await expect(page.getByRole('button', { name: 'Start review' })).toBeVisible();
  await expectAccessibleLayout(page);
  await openPage(page, 'Backups');
  await expect(page.getByText('cannot be started from here')).toBeVisible();
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);
});
