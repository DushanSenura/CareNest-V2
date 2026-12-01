import { expect, test } from '@playwright/test';
import { collectErrors, signInAs } from './support';

test('opens at the sign-in page without browser errors', async ({ page }) => {
  const errors = collectErrors(page);

  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
  await expect(page.getByRole('button', { name: 'Light theme' })).toBeEnabled();
  // Includes Content Security Policy violations.
  expect(errors).toEqual([]);
});

test('takes a signed-in user from sign-in to their dashboard', async ({ page }) => {
  await signInAs(page, 'Nurse');
  await page.goto('/');
  await expect(page).toHaveURL(/\/nurse$/);
});

test('sends a nonce-based content security policy', async ({ request }) => {
  const response = await request.get('/login');
  const policy = response.headers()['content-security-policy'];
  expect(policy).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic';/);
  expect(response.headers()['x-frame-options']).toBe('DENY');
});

test('shows a helpful page for unknown addresses', async ({ page }) => {
  const response = await page.goto('/does-not-exist');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('link', { name: 'Go to the start page' })).toBeVisible();
});
