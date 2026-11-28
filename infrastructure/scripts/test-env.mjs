/** Environment overrides that point tests at their own database and Redis database. */
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

/** @param {'test' | 'e2e'} kind Integration and browser tests do not share a database. */
export function testEnvironment(kind = 'test') {
  const file = new URL('../../.env', import.meta.url);
  const source = {
    ...(existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {}),
    ...process.env,
  };
  if (!source.DATABASE_URL || !source.REDIS_URL) {
    throw new Error('Run `pnpm setup:env` first: DATABASE_URL and REDIS_URL are required.');
  }
  if (source.NODE_ENV === 'production') throw new Error('Tests must never use production.');

  const database = new URL(source.DATABASE_URL);
  database.pathname = `${database.pathname.replace(/_(test|e2e)$/, '')}_${kind}`;
  const redis = new URL(source.REDIS_URL);
  redis.pathname = '/1';

  return {
    DATABASE_URL: database.toString(),
    REDIS_URL: redis.toString(),
    QUEUE_PREFIX: `carenest-${kind}`,
  };
}
