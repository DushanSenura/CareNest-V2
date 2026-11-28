import { expect, test } from '@playwright/test';
import {
  activate,
  collectErrors,
  createAccount,
  expectAccessibleLayout,
  openPage,
  signInAs,
  unique,
} from './support';

const isPhone = () => test.info().project.name === 'mobile';

const PAGES = [
  ['subscriptions', 'Subscriptions'],
  ['system-health', 'System health'],
  ['integrations', 'Integrations'],
  ['platform-settings', 'Platform settings'],
  ['audit-logs', 'Audit logs'],
  ['sessions', 'Active sessions'],
] as const;

test('the Super Admin dashboard shows platform figures from the server', async ({ page }) => {
  const errors = collectErrors(page);
  await signInAs(page, 'Super Admin');
  const overview = page.getByRole('region', { name: 'Overview' });
  await expect(overview.getByRole('link', { name: /Organizations \d+/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /New accounts: \d+/ })).toBeVisible();
  await expect(page.getByText('Background worker')).toBeVisible();

  await page.getByLabel('Period').selectOption('3');
  await page.getByText('View as table').click();
  await expect(page.getByRole('region', { name: 'Growth by month' }).getByRole('row')).toHaveCount(
    4,
  );

  await overview.getByRole('link', { name: /Security events/ }).click();
  await expect(page).toHaveURL(/\/super-admin\/audit-logs$/);
  expect(errors).toEqual([]);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`platform pages are accessible and fit the screen in ${colorScheme} mode`, async ({
    page,
  }) => {
    test.slow();
    const errors = collectErrors(page);
    await page.emulateMedia({ colorScheme });
    await signInAs(page, 'Super Admin');
    for (const [path, heading] of PAGES) {
      await page.goto(`/super-admin/${path}`);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expectAccessibleLayout(page);
    }
    expect(errors).toEqual([]);
  });
}

test('platform pages fit every supported width', async ({ page }) => {
  test.skip(isPhone());
  test.setTimeout(150_000);
  await signInAs(page, 'Super Admin');
  for (const path of ['', ...PAGES.map(([segment]) => `/${segment}`)]) {
    await page.goto(`/super-admin${path}`);
    for (const width of [320, 768, 1024, 1280, 2560]) {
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

test('a plan is created, assigned to an organization and its limit applies', async ({ page }) => {
  test.slow();
  const suffix = unique();
  const organization = `Plan Care ${suffix}`;
  const plan = `Starter ${suffix}`;
  await signInAs(page, 'Super Admin');
  const dialog = page.getByRole('dialog');

  await openPage(page, 'Organizations');
  await page.getByRole('button', { name: 'New organization' }).click();
  await dialog.getByLabel('Name').fill(organization);
  await dialog.getByLabel('Short identifier').fill(`plan-care-${suffix}`);
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toHaveCount(0);

  await openPage(page, 'Plans & subscriptions');
  await page.getByRole('button', { name: 'New plan' }).click();
  await dialog.getByLabel('Code').fill(`P-${suffix.toUpperCase()}`);
  await dialog.getByLabel('Name').fill(plan);
  await dialog.getByLabel('Monthly price').fill('49.50');
  await dialog.getByLabel('Facility limit').fill('1');
  await dialog.getByRole('button', { name: 'Create plan' }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByLabel('Search organizations').fill(organization);
  await page.getByRole('button', { name: `Change subscription of ${organization}` }).click();
  await dialog.getByLabel('Plan').selectOption({ label: plan });
  await dialog.getByRole('button', { name: 'Save subscription' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Subscriptions' })).toContainText(
    `${plan} · 0 of 1 facilities`,
  );

  await page.getByLabel('Search plans').fill(plan);
  await page.getByRole('button', { name: `Edit ${plan}` }).click();
  await dialog.getByLabel('Availability').selectOption('false');
  await dialog.getByRole('button', { name: 'Save plan' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Subscription plans' })).toContainText('Retired');

  await openPage(page, 'Facilities & branches');
  for (const [code, expected] of [
    ['A', 'created'],
    ['B', 'refused'],
  ] as const) {
    await page.getByRole('button', { name: 'New facility' }).click();
    await dialog.getByLabel('Organization').selectOption({ label: organization });
    await dialog.getByLabel('Code').fill(`${code}-${suffix.toUpperCase()}`);
    await dialog.getByLabel('Name').fill(`House ${code} ${suffix}`);
    await dialog.getByLabel('Time zone').fill('Asia/Colombo');
    await dialog.getByRole('button', { name: 'Create' }).click();
    if (expected === 'created') await expect(dialog).toHaveCount(0);
    else await expect(dialog.getByRole('alert')).toContainText(/plan/i);
  }
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  await openPage(page, 'Organizations');
  await page.getByLabel('Search organizations').fill(organization);
  await page.getByRole('link', { name: `View ${organization}` }).click();
  await expect(page.getByRole('heading', { level: 1, name: organization })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Subscription history' })).toContainText(plan);
  await expect(page.getByText(`House A ${suffix}`)).toBeVisible();
  // Load afresh so that no notification is part-way through fading during the scan.
  await page.reload();
  await expect(page.getByText(`House A ${suffix}`)).toBeVisible();
  await expectAccessibleLayout(page);
});

test('an announcement reaches other signed-in people', async ({ page, browser }) => {
  // One platform-wide setting: only one project may change it.
  test.skip(isPhone());
  test.slow();
  const message = `Fictional notice ${unique()}`;
  await signInAs(page, 'Super Admin');
  await openPage(page, 'Platform settings');
  const form = page.getByRole('form', { name: 'System announcement' });
  await form.getByLabel('Show the announcement').check();
  await form.getByLabel('Message').fill(message);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(message, { exact: true })).toBeVisible();

  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const nurse = await context.newPage();
  await signInAs(nurse, 'Nurse');
  await expect(nurse.getByText(message)).toBeVisible();

  await form.getByLabel('Show the announcement').uncheck();
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByLabel('Show the announcement')).not.toBeChecked();
  await nurse.reload();
  await expect(nurse.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(nurse.getByText(message)).toHaveCount(0);
  await context.close();
});

test('health and integrations report only what was checked', async ({ page }) => {
  await signInAs(page, 'Super Admin');
  await openPage(page, 'System health');
  await expect(page.getByRole('list', { name: 'Services' })).toContainText('Database');
  await expect(page.getByRole('list', { name: 'Queues' }).getByRole('listitem')).not.toHaveCount(0);

  await openPage(page, 'Integrations');
  const integrations = page.getByRole('list', { name: 'Integrations' });
  await expect(
    integrations.getByRole('listitem').filter({ hasText: 'Payment gateway' }),
  ).toContainText('Not available');
  await page
    .getByRole('button', { name: 'Test connection to Object storage (S3 compatible)' })
    .click();
  await expect(page.getByText('The storage bucket is reachable.')).toBeVisible();
});

test('audit events can be filtered, inspected, verified and exported', async ({ page }) => {
  await signInAs(page, 'Super Admin');
  await openPage(page, 'Audit logs');
  await page.getByLabel('Category').selectOption('AUTH');
  await page.getByLabel('Search actions').fill('login');
  await page
    .getByRole('button', { name: /^Details of auth\./ })
    .first()
    .click();
  await expect(page.getByRole('dialog')).toContainText('Request ID');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Verify integrity' }).click();
  await expect(page.getByText(/All \d+ audit records verify/)).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.csv$/);
});

test('ending a session signs that person out', async ({ page, browser }) => {
  test.slow();
  const account = await createAccount(browser);
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const person = await context.newPage();
  await activate(person, account);

  await signInAs(page, 'Super Admin');
  await openPage(page, 'Active sessions');
  await page.getByLabel('Search by name or email').fill(account.email);
  const list = page.getByRole('list', { name: 'Active sessions' });
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await list.getByRole('button', { name: /^End session of/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'End session' }).click();
  await expect(page.getByText('Nothing matches your search')).toBeVisible();

  await person.reload();
  await expect(person).toHaveURL(/\/login/);
  await context.close();
});

test('an Admin reads their own audit trail but no platform pages', async ({ page }) => {
  await signInAs(page, 'Admin');
  await openPage(page, 'Audit logs');
  await expect(page.getByRole('heading', { level: 1, name: 'Audit logs' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Verify integrity' })).toHaveCount(0);
  for (const path of ['platform-settings', 'system-health', 'subscriptions', 'sessions']) {
    await page.goto(`/admin/${path}`);
    await expect(page.getByText('You do not have access to this page')).toBeVisible();
  }
  expect((await page.request.get('/api/v1/platform/overview')).status()).toBe(403);
});
