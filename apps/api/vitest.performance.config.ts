import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';
import { testEnvironment } from '../../infrastructure/scripts/test-env.mjs';

/** Run by hand: measurements, not pass or fail. Uses the test database. */
export default defineConfig({
  oxc: false,
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['test/performance.perf.ts'],
    globalSetup: './test/global-setup.ts',
    env: { ...testEnvironment(), NODE_ENV: 'test', AUTH_RATE_LIMIT: '100000' },
    testTimeout: 900_000,
    hookTimeout: 900_000,
  },
});
