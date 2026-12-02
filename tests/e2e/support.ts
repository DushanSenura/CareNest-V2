import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import AxeBuilder from '@axe-core/playwright';
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';

export const ROLES = [
  'Super Admin',
  'Admin',
  'Care Manager',
  'Caregiver',
  'Nurse',
  'Doctor',
  'HR Manager',
  'Guest / Family Member',
  'Facility Manager',
  'Branch Manager',
  'Finance Officer',
  'Pharmacist',
  'Physiotherapist',
  'Nutritionist',
  'Kitchen Manager',
  'Activities Coordinator',
  'Inventory Officer',
  'Maintenance Officer',
  'Receptionist',
  'Transportation Coordinator',
] as const;

export type RoleName = (typeof ROLES)[number];

export const slugOf = (role: RoleName) => role.split(' /')[0]!.toLowerCase().replaceAll(' ', '-');

export const unique = () => randomUUID().slice(0, 8);

/** Password of the seeded test accounts, from the local environment file. */
function seededPassword(): string {
  const value = process.env.DEMO_PASSWORD ?? parseEnv(readFileSync('.env', 'utf8')).DEMO_PASSWORD;
  if (!value) throw new Error('DEMO_PASSWORD is missing. Run `pnpm setup:env`.');
  return value;
}

export const seededEmail = (role: RoleName) => `${slugOf(role)}@carenest.com`;

/** Signs in to a seeded account through the same form every user sees. */
export async function signInAs(page: Page, role: RoleName) {
  await signIn(page, seededEmail(role), seededPassword());
  await expect(page).toHaveURL(new RegExp(`/${slugOf(role)}$`));
  await expectHome(page);
}

export async function expectHome(page: Page) {
  await expect(page.getByRole('heading', { level: 1, name: /^Welcome back/ })).toBeVisible();
}

/** Opens the navigation drawer where the sidebar is not shown. */
export async function openNavigation(page: Page) {
  const menu = page.getByRole('button', { name: 'Open navigation' });
  if (await menu.isVisible()) await menu.click();
  return page.getByRole('navigation', { name: 'Main' });
}

/** Opens every closed group of the navigation. */
export async function expandNavigation(navigation: Locator) {
  const closed = navigation.getByRole('button', { expanded: false });
  await expect(navigation.getByRole('link').first()).toBeVisible();
  while ((await closed.count()) > 0) await closed.first().click();
}

export async function openPage(page: Page, label: string) {
  const navigation = await openNavigation(page);
  const link = navigation.getByRole('link', { name: label, exact: true });
  await expect(navigation.getByRole('link').first()).toBeVisible();
  if (!(await link.isVisible())) await expandNavigation(navigation);
  await link.click();
  await expect(page.getByRole('dialog', { name: 'Navigation' })).toHaveCount(0);
}

export async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

export async function signOut(page: Page) {
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
}

/** Creates a fresh nurse through the interface, in a separate browser context. */
export async function createAccount(browser: Browser) {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const page = await context.newPage();
  const email = `e2e-${unique()}@example.test`;
  await signInAs(page, 'Admin');
  await openPage(page, 'Accounts');
  await page.getByRole('button', { name: 'New account' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('First name').fill('Browser');
  await dialog.getByLabel('Last name').fill('Test');
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Role').selectOption({ label: 'Nurse' });
  await dialog.getByLabel('Facility').selectOption({ label: 'Lakeside House (fictional)' });
  await dialog.getByRole('button', { name: 'Create account' }).click();
  const temporaryPassword = await page.getByTestId('temporary-password').innerText();
  await context.close();
  return { email, temporaryPassword };
}

/** Signs a new account in and replaces its temporary password. */
export async function activate(page: Page, account: { email: string; temporaryPassword: string }) {
  const password = `fictional passphrase ${unique()}`;
  await signIn(page, account.email, account.temporaryPassword);
  await expect(page.getByRole('heading', { name: 'Change your password' })).toBeVisible();
  await page.getByLabel('Current password').fill(account.temporaryPassword);
  await page.getByLabel('New password', { exact: true }).fill(password);
  await page.getByLabel('Repeat new password').fill(password);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expectHome(page);
  return password;
}

export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    // A signed-out visitor's session probe is an expected 401.
    if (message.type() === 'error' && !message.text().includes('status of 401')) {
      errors.push(message.text());
    }
  });
  return errors;
}

export async function expectAccessibleLayout(page: Page) {
  // Wait for loading placeholders and entrance animations to finish.
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
  const results = await new AxeBuilder({ page }).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`),
  ).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Chooses from one of the system's own dropdown menus, as a person would: open it, then pick.
 * `within` narrows where the menu's button is looked for, for a dialog or a part of the page.
 */
export async function pick(
  page: Page,
  label: string,
  option: string | { index: number },
  within: Page | Locator = page,
) {
  await within.getByRole('button', { name: new RegExp(`^${escapeRegExp(label)}(\\s|$)`) }).click();
  const menu = page.getByRole('menu');
  const item =
    typeof option === 'string'
      ? menu.getByRole('menuitemradio', { name: option, exact: true })
      : menu.getByRole('menuitemradio').nth(option.index);
  await item.click();
  await expect(menu).toHaveCount(0);
}

/** Sets a time with the system's hour and minute menus. */
export async function pickTime(
  page: Page,
  label: string,
  time: string,
  within: Page | Locator = page,
) {
  const [hour, minute] = time.split(':') as [string, string];
  await within.getByRole('button', { name: new RegExp(`^${escapeRegExp(label)}, hour`) }).click();
  await page.getByRole('menuitemradio', { name: hour, exact: true }).click();
  await within
    .getByRole('button', { name: new RegExp(`^${escapeRegExp(label)}, minutes`) })
    .click();
  await page.getByRole('menuitemradio', { name: minute, exact: true }).click();
}
