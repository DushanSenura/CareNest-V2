import { expect, test } from '@playwright/test';
import { Secret, TOTP } from 'otpauth';
import {
  activate,
  collectErrors,
  createAccount,
  signInAs,
  ROLES,
  signIn,
  signOut,
  expectHome,
  openNavigation,
  expandNavigation,
  openPage,
  type RoleName,
} from './support';

const FACILITY_PAGES = [
  'Facilities & branches',
  'Departments',
  'Facility services',
  'Capacity overview',
];
const CARE_PAGES = ['Daily care', 'Care plans', 'Tasks', 'Shift handover'];
const ROOM_PAGES = ['Rooms & beds', 'Reservations', 'Occupancy', 'Buildings & categories'];
const ADMISSION_PAGES = ['Residents', 'Admissions', 'Enquiries'];
const CLINICAL_PAGES = [
  'Clinical records',
  'Vital signs',
  'Alert limits',
  'Escalations',
  'Laboratory',
  'Clinical reports',
];
const MEDICATION_PAGES = [
  'Medication schedule',
  'Prescriptions',
  'Administration records',
  'Dispensing',
];
const PHARMACY_PAGES = [
  'Medication catalogue',
  'Medication stock',
  'Stock movements',
  'Medication reports',
];
const REHAB_PAGES = ['Rehabilitation plans', 'Therapy sessions', 'Assistive equipment'];
const SAFETY_PAGES = ['Incidents', 'Emergency alerts'];
// Every member of staff may raise an emergency alert.
const ALERTS = ['Emergency alerts'];

/** The sidebar links between Home and My account, in order. */
const MANAGEMENT: Partial<Record<RoleName, string[]>> = {
  'Super Admin': [
    'Organizations',
    'Accounts',
    'Roles & permissions',
    'Active sessions',
    ...FACILITY_PAGES,
    'System health',
    'Platform settings',
    'Plans & subscriptions',
    'Integrations',
    'Audit logs',
  ],
  Admin: [
    ...ADMISSION_PAGES,
    'Care plans',
    'Tasks',
    'Care reports',
    'Clinical records',
    ...MEDICATION_PAGES,
    ...PHARMACY_PAGES,
    ...SAFETY_PAGES,
    ...ROOM_PAGES,
    'Organization profile',
    'Accounts',
    'Roles & permissions',
    ...FACILITY_PAGES,
    'Audit logs',
  ],
  'HR Manager': [...ALERTS, 'Accounts', 'Roles & permissions'],
  'Care Manager': [
    ...ADMISSION_PAGES,
    'Daily care',
    'Care plans',
    'Plan templates',
    'Tasks',
    'Shift handover',
    'Care reports',
    'Clinical records',
    ...REHAB_PAGES,
    ...SAFETY_PAGES,
  ],
  Caregiver: ['Residents', ...CARE_PAGES, ...SAFETY_PAGES],
  Nurse: [
    'Residents',
    ...CARE_PAGES,
    'Care reports',
    ...CLINICAL_PAGES,
    ...MEDICATION_PAGES,
    ...PHARMACY_PAGES,
    ...REHAB_PAGES,
    ...SAFETY_PAGES,
  ],
  Doctor: [
    'Residents',
    'Care plans',
    'Care reports',
    ...CLINICAL_PAGES,
    ...MEDICATION_PAGES,
    'Medication reports',
    ...REHAB_PAGES,
    ...SAFETY_PAGES,
  ],
  Pharmacist: ['Residents', ...MEDICATION_PAGES, ...PHARMACY_PAGES, ...ALERTS],
  Physiotherapist: [
    'Residents',
    'Care plans',
    'Tasks',
    'Care reports',
    'Clinical records',
    ...REHAB_PAGES,
    ...SAFETY_PAGES,
  ],
  'Finance Officer': ALERTS,
  Nutritionist: ['Residents', ...ALERTS],
  'Kitchen Manager': ALERTS,
  'Activities Coordinator': ['Residents', ...ALERTS],
  'Inventory Officer': ALERTS,
  'Transportation Coordinator': ['Residents', ...ALERTS],
  Receptionist: [...ADMISSION_PAGES, ...ALERTS, ...ROOM_PAGES],
  'Facility Manager': ['Residents', 'Tasks', ...SAFETY_PAGES, ...ROOM_PAGES, ...FACILITY_PAGES],
  'Branch Manager': [
    ...ADMISSION_PAGES,
    'Tasks',
    ...SAFETY_PAGES,
    ...ROOM_PAGES,
    ...FACILITY_PAGES,
  ],
  'Maintenance Officer': [...ALERTS, ...ROOM_PAGES, ...FACILITY_PAGES],
};

for (const role of ROLES) {
  test(`${role} signs in to their own portal with permitted sections only`, async ({ page }) => {
    const errors = collectErrors(page);
    await signInAs(page, role);
    const navigation = await openNavigation(page);
    await expandNavigation(navigation);
    await expect(navigation.getByRole('link')).toHaveText([
      'Home',
      ...(MANAGEMENT[role] ?? []),
      'My account',
    ]);
    const close = page.getByRole('button', { name: 'Close navigation' });
    if (await close.isVisible()) await close.click();
    await signOut(page);
    expect(errors).toEqual([]);
  });
}

test('explains a refused page and keeps the API closed', async ({ page }) => {
  await signInAs(page, 'Caregiver');
  await page.goto('/caregiver/users');
  await expect(page.getByText('You do not have access to this page')).toBeVisible();
  expect((await page.request.get('/api/v1/users')).status()).toBe(403);
});

test('redirects signed-out visitors and forgets the account after sign-out', async ({ page }) => {
  await page.goto('/admin/users');
  await expect(page).toHaveURL(/\/login$/);

  await signInAs(page, 'Nurse');
  await signOut(page);
  expect(await page.context().cookies()).toEqual([]);
  // Only layout and theme preferences may remain.
  const stored = await page.evaluate(() => [
    ...Object.keys(localStorage),
    ...Object.keys(sessionStorage),
  ]);
  expect(stored.filter((key) => !['theme', 'carenest.shell'].includes(key))).toEqual([]);
  await page.goto('/nurse/account');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText('nurse@carenest.com')).toHaveCount(0);
});

test('reports a failed sign-in without saying why', async ({ page }) => {
  await signIn(page, 'nobody@example.test', 'not-the-password');
  await expect(page.getByRole('alert').filter({ hasText: 'Sign-in failed' })).toBeVisible();
  expect(page.url()).not.toContain('password');
});

test('shows and hides the password', async ({ page }) => {
  await page.goto('/login');
  const password = page.getByLabel('Password', { exact: true });
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(password).toHaveAttribute('type', 'text');
});

test('renews an expired access token without interrupting the user', async ({ page }) => {
  await signInAs(page, 'Admin');
  await page.context().clearCookies({ name: 'cn_access' });
  await openPage(page, 'Facilities & branches');
  await expect(page.getByText('Lakeside House (fictional)').first()).toBeVisible();
  expect((await page.context().cookies()).map((c) => c.name)).toContain('cn_access');
});

test('new account: temporary password, remember me and a second factor', async ({
  page,
  browser,
}) => {
  test.slow();
  const account = await createAccount(browser);
  const password = await activate(page, account);

  await openPage(page, 'My account');
  await page.getByLabel('Password to set it up').fill(password);
  await page.getByRole('button', { name: 'Set up', exact: true }).click();
  const secret = await page.getByTestId('mfa-secret').innerText();
  const authenticator = new TOTP({ secret: Secret.fromBase32(secret) });
  // Using the previous time step leaves the current code unused for the next sign-in.
  await page
    .getByLabel('Authenticator code')
    .fill(authenticator.generate({ timestamp: Date.now() - 30_000 }));
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect(
    page.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem'),
  ).toHaveCount(8);
  await signOut(page);

  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Remember me').check();
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Verification code').fill(authenticator.generate());
  await page.getByRole('button', { name: 'Verify' }).click();
  await expectHome(page);
  const refresh = (
    await page.context().cookies(`${test.info().project.use.baseURL}/api/v1/auth/refresh`)
  ).find((c) => c.name === 'cn_refresh');
  expect(refresh?.expires).toBeGreaterThan(Date.now() / 1000 + 86_400);
});

test('recovers a forgotten password from the emailed link', async ({ page, browser, request }) => {
  const account = await createAccount(browser);
  await page.goto('/login');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  // The sign-in page also has an Email field; wait until the next page has replaced it.
  await expect(page.getByRole('heading', { name: 'Forgot password' })).toBeVisible();
  await page.getByLabel('Email').fill(account.email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByText('a reset link is on its way')).toBeVisible();

  // The worker delivers to Mailpit, the local mail catcher.
  const mailpit = `http://127.0.0.1:${process.env.MAILPIT_UI_PORT ?? 8025}/api/v1`;
  let link = '';
  await expect
    .poll(
      async () => {
        const query = encodeURIComponent(`to:${account.email} subject:Reset`);
        const found = await (await request.get(`${mailpit}/search?query=${query}`)).json();
        if (!found.messages?.length) return '';
        const message = await (
          await request.get(`${mailpit}/message/${found.messages[0].ID}`)
        ).json();
        link = /http:\/\/localhost:3100\/reset-password#token=\S+/.exec(message.Text)?.[0] ?? '';
        return link;
      },
      { timeout: 30_000 },
    )
    .not.toBe('');

  const password = 'a brand new fictional phrase';
  await page.goto(link);
  await page.getByLabel('New password', { exact: true }).fill(password);
  await expect(page).not.toHaveURL(/token/);
  await page.getByLabel('Repeat new password').fill(password);
  await page.getByRole('button', { name: 'Set new password' }).click();
  await expect(page.getByText('Your password was changed')).toBeVisible();
  await signIn(page, account.email, password);
  await expectHome(page);
});
