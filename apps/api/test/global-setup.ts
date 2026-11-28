import { Redis } from 'ioredis';
import { prepareTestDatabase } from '../../../infrastructure/scripts/prepare-test-db.mjs';
import { testEnvironment } from '../../../infrastructure/scripts/test-env.mjs';

export default async function setup(): Promise<void> {
  prepareTestDatabase();
  // Clears only the Redis database reserved for tests: stale counters and queued jobs.
  const redis = new Redis(testEnvironment().REDIS_URL);
  await redis.flushdb();
  await redis.quit();
}
