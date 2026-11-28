/**
 * Starts the built API and worker for browser tests against the isolated test database,
 * after migrating it and seeding the demonstration accounts.
 */
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { prepareTestDatabase } from './prepare-test-db.mjs';
import { E2E_API_PORT, E2E_WEB_URL } from './e2e-ports.mjs';
import { testEnvironment } from './test-env.mjs';

const cwd = fileURLToPath(new URL('../../', import.meta.url));
const env = {
  ...process.env,
  ...testEnvironment('e2e'),
  NODE_ENV: 'test',
  LOG_LEVEL: 'warn',
  API_PORT: String(E2E_API_PORT),
  APP_URL: E2E_WEB_URL,
  WEB_ORIGINS: E2E_WEB_URL,
  COOKIE_SECURE: 'false',
  AUTH_RATE_LIMIT: '1000',
};

prepareTestDatabase('e2e');
execFileSync(process.execPath, ['apps/api/dist/scripts/seed-demo.js'], {
  cwd,
  env,
  stdio: 'inherit',
});

const children = ['apps/worker/dist/main.js', 'apps/api/dist/main.js'].map((entry) =>
  spawn(process.execPath, [entry], { cwd, env, stdio: 'inherit' }),
);
const stop = () => children.forEach((child) => child.kill());
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const child of children) {
  child.on('exit', (code) => {
    stop();
    process.exitCode ||= code ?? 0;
  });
}
