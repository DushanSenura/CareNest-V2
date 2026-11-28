/** Builds the web app for browser tests and serves it on the test port. */
import { execSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { E2E_API_PORT, E2E_WEB_PORT } from './e2e-ports.mjs';

const cwd = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const env = {
  ...process.env,
  NODE_ENV: 'production',
  NEXT_DIST_DIR: '.next-e2e',
  API_INTERNAL_URL: `http://127.0.0.1:${E2E_API_PORT}`,
};

execSync('pnpm exec next build', { cwd, env, stdio: 'inherit' });
const server = spawn(`pnpm exec next start --port ${E2E_WEB_PORT}`, {
  cwd,
  env,
  shell: true,
  stdio: 'inherit',
});
server.on('exit', (code) => {
  process.exitCode = code ?? 0;
});
