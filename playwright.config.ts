import { defineConfig, devices } from '@playwright/test';

/**
 * Runs production builds on ports 3100 and 4100, beside any development server.
 * Requires running services and `pnpm build` for the API and worker.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: !!process.env.CI,
  // All tests share one server and one database. More workers only make sign-ins time out.
  workers: process.env.CI ? 2 : 6,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:3100',
    trace: 'retain-on-failure',
    // Set PLAYWRIGHT_CHANNEL=msedge or chrome to use an installed browser.
    channel: process.env.PLAYWRIGHT_CHANNEL,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  // Never reuse a running server: it could be connected to the development database.
  webServer: [
    {
      command: 'node infrastructure/scripts/e2e-api.mjs',
      url: 'http://127.0.0.1:4100/api/v1/health/live',
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: 'node infrastructure/scripts/e2e-web.mjs',
      timeout: 240_000,
      url: 'http://localhost:3100',
      reuseExistingServer: false,
    },
  ],
});
