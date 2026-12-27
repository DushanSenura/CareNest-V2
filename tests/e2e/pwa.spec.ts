import { expect, type Page, test } from '@playwright/test';
import { collectErrors, expectAccessibleLayout, openPage, signInAs, unique } from './support';

const dialogOf = (page: Page) => page.getByRole('dialog');

async function submitDialog(page: Page, button: string) {
  await dialogOf(page).getByRole('button', { name: button, exact: true }).click();
  await expect(dialogOf(page)).toHaveCount(0);
}

/** Waits until the service worker controls the page. */
const controlled = (page: Page) =>
  page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }),
      );
    }
  });

test('the application can be installed', async ({ page }) => {
  await page.goto('/login');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await page.request.get(href!)).json();
  expect(manifest).toMatchObject({ display: 'standalone', start_url: '/', short_name: 'CareNest' });
  const sizes = manifest.icons.map((icon: { sizes: string; purpose?: string }) => icon.sizes);
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
  expect(manifest.icons.some((icon: { purpose?: string }) => icon.purpose === 'maskable')).toBe(
    true,
  );
  for (const icon of manifest.icons) {
    const response = await page.request.get(icon.src);
    expect(response.headers()['content-type'], icon.src).toBe('image/png');
  }
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
});

test('offline shows a clear page, and nothing private is stored', async ({ page, context }) => {
  const errors = collectErrors(page);
  await signInAs(page, 'Nurse');
  await controlled(page);
  await openPage(page, 'Residents');
  await expect(page.getByRole('heading', { level: 1, name: 'Residents' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Residents' })).toBeVisible();

  const stored: string[] = await page.evaluate(async () => {
    const found: string[] = [];
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) {
        found.push(new URL(request.url).pathname);
      }
    }
    return found;
  });
  expect(stored).toContain('/offline.html');
  expect(
    stored.filter(
      (path) =>
        !path.startsWith('/_next/static/') &&
        !['/offline.html', '/icons/icon-192.png'].includes(path),
    ),
  ).toEqual([]);
  expect(errors).toEqual([]);

  await context.setOffline(true);
  await expect(page.getByText('You are offline.', { exact: false })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'You are offline' })).toBeVisible();
  await expect(page.getByText('Fictional')).toHaveCount(0);
  await context.setOffline(false);
  await page.getByRole('link', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Residents' })).toBeVisible();
});

test('the account page explains installation and push', async ({ page }) => {
  const errors = collectErrors(page);
  await signInAs(page, 'Caregiver');
  await openPage(page, 'My account');
  await expect(page.getByRole('heading', { name: 'This application' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove stored files' })).toBeVisible();
  await expectAccessibleLayout(page);
  await openPage(page, 'Notifications');
  await page.getByRole('tab', { name: 'Preferences' }).click();
  await expect(page.getByText(/Push messages say only|not set up/)).toBeVisible();
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);
});

test('a consultation is scheduled, consented, held and written up', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  const reason = `Review ${unique()}`;
  await signInAs(page, 'Nurse');
  await openPage(page, 'Consultations');
  await page.getByRole('button', { name: 'Schedule consultation' }).click();
  await dialogOf(page).getByLabel('Resident').selectOption({ index: 1 });
  await dialogOf(page).getByLabel('Clinician').selectOption({ label: 'Demo Doctor' });
  // A slot of its own, so the two layouts never book the doctor twice.
  const day = new Date(Date.now() + (20 + Math.floor(Math.random() * 900)) * 86_400_000);
  await dialogOf(page).getByLabel('Date').fill(day.toISOString().slice(0, 10));
  await dialogOf(page).getByLabel('Reason').fill(reason);
  await submitDialog(page, 'Schedule');
  await page.getByLabel('Search by reason or surname').fill(reason);
  await page.getByRole('button', { name: `Record consent: ${reason}` }).click();
  await submitDialog(page, 'Save consent');
  await page.getByRole('button', { name: `Patient waiting: ${reason}` }).click();
  await expectAccessibleLayout(page);

  const context = await browser.newContext({ ...test.info().project.use });
  const doctor = await context.newPage();
  await signInAs(doctor, 'Doctor');
  await openPage(doctor, 'Consultations');
  await doctor.getByLabel('Search by reason or surname').fill(reason);
  await doctor.getByRole('button', { name: `Start: ${reason}` }).click();
  await doctor.getByRole('button', { name: `Complete: ${reason}` }).click();
  await dialogOf(doctor).getByLabel('Consultation notes').fill('Fictional consultation notes.');
  await submitDialog(doctor, 'Complete consultation');
  await expect(doctor.getByRole('list', { name: 'Consultations' })).toContainText('Completed');
  expect(errors).toEqual([]);
});

test('a device is registered, sends a reading and shows it', async ({ page }) => {
  const errors = collectErrors(page);
  const serial = `SN-${unique()}`;
  await signInAs(page, 'Nurse');
  await openPage(page, 'Health devices');
  await page.getByRole('button', { name: 'Register device' }).click();
  await dialogOf(page).getByLabel('Name used here').fill(`Band ${serial}`);
  await dialogOf(page).getByLabel('Make and model').fill('Fictional Band');
  await dialogOf(page).getByLabel('Serial number').fill(serial);
  await dialogOf(page).getByRole('button', { name: 'Register', exact: true }).click();
  const key = (await dialogOf(page).getByText(/^cnd_/).innerText()).trim();
  await dialogOf(page).getByRole('button', { name: 'Done' }).click();
  // Not assigned, so nothing is collected.
  const response = await page.request.post('/api/v1/device-readings', {
    headers: { authorization: `Bearer ${key}` },
    data: { readings: [] },
  });
  expect(response.status()).toBe(403);
  await page.getByLabel('Search by name or serial number').fill(serial);
  await page.getByRole('link', { name: `Band ${serial}` }).click();
  await expect(page.getByRole('list', { name: 'Device history' })).toContainText('Registered');
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);
});

test('AI assistance says plainly that it is unavailable', async ({ page }) => {
  const errors = collectErrors(page);
  await signInAs(page, 'Care Manager');
  await openPage(page, 'AI drafts');
  await expect(
    page.getByText('No AI provider is connected', { exact: false }).first(),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ask for a draft' })).toHaveCount(0);
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);
});

test('a round tick made without a connection is kept and sent later', async ({ page, browser }) => {
  test.skip(test.info().project.name === 'mobile', 'The organization setting is shared.');
  test.slow();
  const errors: string[] = [];
  const context = await browser.newContext({ ...test.info().project.use });
  const admin = await context.newPage();
  await signInAs(admin, 'Admin');
  await admin.goto('/admin/organization');
  const allow = admin.getByLabel('Allow offline care drafts on staff devices');
  const save = async (on: boolean) => {
    await allow.setChecked(on);
    await admin.getByRole('button', { name: 'Save settings' }).click();
    await expect(admin.getByText('Settings saved.').first()).toBeVisible();
  };
  await expectAccessibleLayout(admin);
  await save(true);
  try {
    page.on('pageerror', (error) => errors.push(error.message));
    await signInAs(page, 'Caregiver');
    await page.goto('/caregiver/daily-care');
    await page.getByRole('tab', { name: 'Care rounds' }).click();
    await expect(page.getByRole('group', { name: 'Care rounds' })).toBeVisible();
    await page
      .getByRole('button', { name: /^Record( again)?: / })
      .first()
      .click();
    await page.context().setOffline(true);
    await page.getByRole('button', { name: 'Save record' }).click();
    const waiting = page.getByRole('region', { name: 'Offline entries' });
    await expect(waiting).toContainText('1 entry is waiting');
    // The first attempt after reconnecting gets no answer, as on a connection still settling.
    let dropped = false;
    await page.route('**/api/v1/daily-reports/rounds/**', async (route) => {
      if (dropped || route.request().method() !== 'POST') return route.fallback();
      dropped = true;
      await route.abort('connectionfailed');
    });
    await page.context().setOffline(false);
    await expect(page.getByText('1 offline entry sent.')).toBeVisible();
    expect(dropped).toBe(true);
    await expect(waiting).toHaveCount(0);
  } finally {
    await save(false);
    await context.close();
  }
  expect(errors).toEqual([]);
});
