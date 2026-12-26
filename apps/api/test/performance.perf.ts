/**
 * Loads one fictional facility with a realistic volume of records and times common requests.
 * `pnpm test:performance` prints the figures recorded in docs/PERFORMANCE_REPORT.md.
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import { cpus, totalmem } from 'node:os';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { RedisService } from '../src/infrastructure/redis/redis.service.js';
import { createTestApp, testEnv, World } from './support.js';

const RESIDENTS = 1_000;
const DAYS = 180;
const RECORDS_PER_DAY = 2;
const REQUESTS = 100;
const AT_ONCE = Number(process.env.PERF_AT_ONCE ?? 10);

let app: NestExpressApplication;
let world: World;

beforeAll(async () => {
  app = await createTestApp(testEnv());
  world = new World(app);
});
afterAll(async () => app.close());

it('measures common requests against a loaded facility', async () => {
  const tenant = await world.tenant();
  const scope = { organizationId: tenant.organizationId, facilityId: tenant.facilityId };
  const manager = await world.signedIn('CARE_MANAGER', scope);
  const env = testEnv();

  await world.prisma.$executeRaw`
    INSERT INTO residents (organization_id, facility_id, reference, first_name, last_name,
                           date_of_birth, status, admitted_on, updated_at)
    SELECT ${tenant.organizationId}::uuid, ${tenant.facilityId}::uuid,
           'PERF-' || substr(${tenant.organizationId}, 1, 8) || '-' || n,
           'Fictional', 'Person ' || n, date '1940-01-01', 'ACTIVE',
           current_date - ${DAYS}::int, now()
    FROM generate_series(1, ${RESIDENTS}::int) AS n`;
  await world.prisma.$executeRaw`
    INSERT INTO care_records (resident_id, care_date, category, title, outcome, recorded_by_id,
                              recorded_at)
    SELECT r.id, current_date - d, 'HYDRATION', 'Fictional drink', 'DONE',
           ${manager.user.id}::uuid, now() - make_interval(days => d)
    FROM residents r, generate_series(0, ${DAYS - 1}::int) AS d,
         generate_series(1, ${RECORDS_PER_DAY}::int) AS n
    WHERE r.organization_id = ${tenant.organizationId}::uuid`;
  await world.prisma.$executeRawUnsafe('ANALYZE residents, care_records');
  const some = await world.prisma.resident.findFirstOrThrow({ where: scope });

  const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
  const lastMonth = `from=${day(30)}&to=${day(0)}`;
  const paths = [
    '/residents?pageSize=25',
    '/residents?search=Person%20500',
    `/residents/${some.id}`,
    `/care/residents/${some.id}/records?pageSize=25`,
    '/care/checklist',
    '/daily-reports?pageSize=25',
    '/dashboard/trends',
    `/reports/care.daily?${lastMonth}`,
    `/reports/resident.demographics?${lastMonth}`,
  ];
  const redis = app.get(RedisService).client;
  const lines: string[] = [];
  for (const path of paths) {
    const times: number[] = [];
    const statuses = new Set<number>();
    const keys = await redis.keys(`${env.QUEUE_PREFIX}:throttle:*`);
    if (keys.length) await redis.del(...keys);
    for (let sent = 0; sent < REQUESTS; sent += AT_ONCE) {
      await Promise.all(
        Array.from({ length: AT_ONCE }, async () => {
          const started = performance.now();
          const response = await manager.browser.get(path);
          times.push(performance.now() - started);
          statuses.add(response.status);
        }),
      );
    }
    times.sort((a, b) => a - b);
    const at = (share: number) => Math.round(times[Math.ceil(share * times.length) - 1]!);
    lines.push(
      `| ${path.replace(some.id, ':id').replace(lastMonth, 'last 30 days')} | ${at(0.5)} | ${at(0.95)} | ${at(1)} | ${[...statuses].join(', ')} |`,
    );
  }
  process.stdout.write(
    `\n${cpus()[0]!.model}, ${cpus().length} threads, ${Math.round(totalmem() / 2 ** 30)} GB\n` +
      `${RESIDENTS} residents, ${RESIDENTS * DAYS * RECORDS_PER_DAY} care records, ` +
      `${REQUESTS} requests each, ${AT_ONCE} at once (milliseconds)\n` +
      `| Request | p50 | p95 | max | status |\n| --- | --- | --- | --- | --- |\n${lines.join('\n')}\n`,
  );
  expect(lines).toHaveLength(paths.length);
});
