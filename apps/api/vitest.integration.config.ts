import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';
import { testEnvironment } from '../../infrastructure/scripts/test-env.mjs';

/** Requires the services from docker-compose.yml. Uses its own database and Redis database. */
export default defineConfig({
  oxc: false,
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['test/**/*.int.test.ts'],
    globalSetup: './test/global-setup.ts',
    env: {
      ...testEnvironment(),
      NODE_ENV: 'test',
      AUTH_RATE_LIMIT: '100000',
    },
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
