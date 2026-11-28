/**
 * Creates (if needed) and migrates the isolated databases used by tests, and prints nothing
 * secret. Tests never write to the development database.
 */
import { execSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { testEnvironment } from './test-env.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));

/**
 * @param {'test' | 'e2e'} kind The browser-test database is recreated on every run so that
 * results do not depend on records left by earlier runs.
 */
export function prepareTestDatabase(kind = 'test') {
  const env = testEnvironment(kind);
  const database = new URL(env.DATABASE_URL).pathname.slice(1);
  const user = new URL(env.DATABASE_URL).username;
  const psql = (sql) =>
    execSync(`docker compose exec -T postgres psql -U ${user} -d postgres -tAc "${sql}"`, {
      encoding: 'utf8',
      cwd: root,
    }).trim();
  // Only ever drops a database that this suffix marks as disposable.
  if (kind === 'e2e' && database.endsWith('_e2e')) {
    psql(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
  }
  if (psql(`SELECT 1 FROM pg_database WHERE datname = '${database}'`) !== '1') {
    psql(`CREATE DATABASE ${database}`);
  }
  execSync('pnpm --filter @carenest/api db:deploy', {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, ...env },
    cwd: root,
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  prepareTestDatabase();
  process.stdout.write('Test database is ready.\n');
}
