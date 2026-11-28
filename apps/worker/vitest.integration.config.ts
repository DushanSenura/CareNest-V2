import { defineConfig } from 'vitest/config';

/** Requires Redis from docker-compose.yml. */
export default defineConfig({
  test: { include: ['test/**/*.int.test.ts'], fileParallelism: false, testTimeout: 20_000 },
});
