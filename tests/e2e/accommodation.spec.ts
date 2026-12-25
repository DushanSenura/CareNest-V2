import { expect, type Page, test } from '@playwright/test';
import { collectErrors, expectAccessibleLayout, openPage, signInAs, unique } from './support';

const isPhone = () => test.info().project.name === 'mobile';
const dialogOf = (page: Page) => page.getByRole('dialog');

async function submitDialog(page: Page, button: string) {
  await dialogOf(page).getByRole('button', { name: button }).click();
  await expect(dialogOf(page)).toHaveCount(0);
}

/** Other tests add facilities, so the demonstration facility is chosen by name. */
async function chooseLakeside(page: Page) {
  // The picker exists only when there is more than one active facility, and other tests add and
  // archive facilities while this one runs: look again until the page and the list agree.
  await expect(async () => {
    const places = await (await page.request.get('/api/v1/operations/places')).json();
    if (places.data.length < 2) return;
    await page.reload();
    await page
      .getByRole('combobox', { name: 'Facility', exact: true })
      .selectOption({ label: 'Lakeside House (fictional)' }, { timeout: 5_000 });
  }).toPass({ timeout: 45_000 });
}

const localDate = (offset = 0) => {
  const date = new Date(Date.now() + offset * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(date);
};

test('a room is set up, reserved, occupied and freed', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  const suffix = unique().slice(0, 6).toUpperCase();
  const number = `T${suffix}`;
  await signInAs(page, 'Admin');

  await openPage(page, 'Buildings & categories');
  await expect(page.getByRole('button', { name: 'New building' })).toBeVisible();
  await chooseLakeside(page);
  await page.getByRole('button', { name: 'New building' }).click();
  await dialogOf(page).getByLabel('Code').fill(`B-${suffix}`);
  await dialogOf(page).getByLabel('Name').fill(`Annex ${suffix}`);
  await submitDialog(page, 'Create building');
  await page.getByRole('button', { name: `Add floor to Annex ${suffix}` }).click();
  await dialogOf(page).getByLabel('Name').fill('Ground floor');
  await submitDialog(page, 'Add floor');

  await openPage(page, 'Rooms & beds');
  await chooseLakeside(page);
  await page.getByRole('button', { name: `Add room to Annex ${suffix}, Ground floor` }).click();
  await dialogOf(page).getByLabel('Room number').fill(number);
  await dialogOf(page).getByLabel('Number of beds').fill('2');
  await dialogOf(page).getByLabel('Ensuite').check();
  await submitDialog(page, 'Create room');
  await page.getByLabel('Search by room number').fill(number);
  await page.getByRole('link', { name: `Room ${number}` }).click();
  await expect(page.getByRole('heading', { level: 1, name: `Room ${number}` })).toBeVisible();
  await expect(page.getByText('Ensuite')).toBeVisible();

  // A resident without a bed. Each project moves its own, as both run at once.
  const person = isPhone() ? 'Anoma' : 'Sunil';
  const beds = page.getByRole('list', { name: 'Beds' });
  const first = beds.getByRole('listitem').filter({ hasText: 'Bed A' });
  await page.getByRole('button', { name: 'Allocate, bed A' }).click();
  const option = dialogOf(page).locator('option', { hasText: person });
  await expect(option).toHaveCount(1);
  await dialogOf(page)
    .getByLabel('Resident')
    .selectOption((await option.getAttribute('value'))!);
  await submitDialog(page, 'Allocate bed');
  await expect(first).toContainText('Occupied');
  await expect(page.getByRole('button', { name: 'Change condition, bed A' })).toHaveCount(0);

  await page.getByRole('button', { name: 'End stay, bed A' }).click();
  await dialogOf(page).getByLabel('Reason').fill('Browser test finished');
  await submitDialog(page, 'End stay');
  await expect(first).toContainText('Available');
  await expect(page.getByText('Needs cleaning', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Reserve, bed B' }).click();
  const resident = dialogOf(page).locator('option', { hasText: person });
  await expect(resident).toHaveCount(1);
  await dialogOf(page)
    .getByLabel('Resident')
    .selectOption((await resident.getAttribute('value'))!);
  const start = 10;
  await dialogOf(page).getByLabel('First day').fill(localDate(start));
  await dialogOf(page)
    .getByLabel('Last day')
    .fill(localDate(start + 3));
  await submitDialog(page, 'Reserve bed');

  await openPage(page, 'Reservations');
  await page.getByLabel('Search by room number').fill(number);
  const list = page.getByRole('list', { name: 'Bed reservations' });
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: `Cancel reservation of room ${number}, bed B` }).click();
  await dialogOf(page).getByLabel('Reason').fill('Browser test finished');
  await submitDialog(page, 'Cancel reservation');
  expect(errors).toEqual([]);
});

test('occupancy shows the calendar and exports it', async ({ page }) => {
  const errors = collectErrors(page);
  await signInAs(page, 'Facility Manager');
  await openPage(page, 'Occupancy');
  await expect(page.getByText('of beds in service are occupied')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Availability calendar' })).toContainText('101 A');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  expect((await download).suggestedFilename()).toMatch(/^occupancy-.*\.csv$/);
  expect(errors).toEqual([]);
});

test('a resident record shows where they sleep', async ({ page }) => {
  await signInAs(page, 'Nurse');
  await page.goto('/nurse/residents?q=RES-DEMO-001');
  await page.getByRole('link', { name: /^View Kamala/ }).click();
  await page.getByRole('tab', { name: 'Accommodation' }).click();
  await expect(page.getByText(/Room 101, bed A since/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Rooms and beds' })).toHaveCount(0);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`accommodation pages are accessible in ${colorScheme} mode`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors = collectErrors(page);
    await page.emulateMedia({ colorScheme });
    await signInAs(page, 'Admin');
    for (const [path, heading] of [
      ['rooms', 'Rooms and beds'],
      ['reservations', 'Bed reservations'],
      ['occupancy', 'Occupancy'],
      ['buildings', 'Buildings and categories'],
    ] as const) {
      await page.goto(`/admin/${path}`);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      if (path === 'rooms') {
        await expect(page.getByRole('searchbox')).toBeVisible();
        await chooseLakeside(page);
        await expect(page.getByRole('link', { name: 'Room 101' })).toBeVisible();
      }
      if (path === 'occupancy') {
        await chooseLakeside(page);
        await expect(page.getByRole('region', { name: 'Availability calendar' })).toBeVisible();
      }
      await expectAccessibleLayout(page);
    }
    await page.goto('/admin/rooms?q=101');
    await expect(page.getByRole('searchbox')).toHaveValue('101');
    await chooseLakeside(page);
    await page.getByRole('link', { name: 'Room 101' }).click();
    await expect(page.getByRole('list', { name: 'Beds' })).toBeVisible();
    await expectAccessibleLayout(page);
    expect(errors).toEqual([]);
  });
}

test('accommodation pages fit every supported width', async ({ page }) => {
  test.skip(isPhone(), 'Sizes are set explicitly; one browser is enough.');
  test.setTimeout(150_000);
  await signInAs(page, 'Admin');
  for (const path of ['rooms', 'reservations', 'occupancy', 'buildings']) {
    await page.goto(`/admin/${path}`);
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
