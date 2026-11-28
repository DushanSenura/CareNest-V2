import { expect, test } from '@playwright/test';
import { expectAccessibleLayout } from './support';

test('shows live service status without browser errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Senior Residence Management System',
  );
  await expect(page.getByRole('status')).toHaveText('All services are operational.');
  await expect(page.getByText('Operational', { exact: true })).toHaveCount(3);
  // Includes Content Security Policy violations.
  expect(errors).toEqual([]);
});

test('sends a nonce-based content security policy', async ({ request }) => {
  const response = await request.get('/');
  const policy = response.headers()['content-security-policy'];
  expect(policy).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic';/);
  expect(response.headers()['x-frame-options']).toBe('DENY');
});

test('remembers the chosen theme', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Dark theme' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.getByRole('button', { name: 'Dark theme' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`has no detectable accessibility violations in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    await expect(page.getByRole('status')).toHaveText('All services are operational.');
    // Waits for the refresh button to finish fading back in before measuring contrast.
    await expectAccessibleLayout(page);
  });
}

test('does not scroll horizontally', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('status')).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('shows a helpful page for unknown addresses', async ({ page }) => {
  const response = await page.goto('/does-not-exist');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('link', { name: 'Go to the start page' })).toBeVisible();
});
