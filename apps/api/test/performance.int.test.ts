/**
 * Response times against a larger fictional data set, run on request:
 *   PERFORMANCE=1 pnpm --filter @carenest/api exec vitest run \
 *     --config vitest.integration.config.ts test/performance
 * It measures one person at a time on one machine; it is not a load test.
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, testEnv, World } from './support.js';

const RESIDENTS = 5_000;
const RECORDS = 100_000;
const RUNS = 15;
/** A generous ceiling that catches a missing index, not a tuning target. */
const CEILING_MS = 1_500;

describe.runIf(process.env.PERFORMANCE)('performance', () => {
  let app: NestExpressApplication;
  let world: World;

  beforeAll(async () => {
    app = await createTestApp(testEnv());
    world = new World(app);
  });
  afterAll(() => app.close());

  it(`answers lists and reports quickly with ${RESIDENTS} residents`, async () => {
    const tenant = await world.tenant();
    const admin = await world.signedIn('ADMIN', { organizationId: tenant.organizationId });
    const nurse = await world.signedIn('NURSE', {
      organizationId: tenant.organizationId,
      facilityId: tenant.facilityId,
    });
    const manager = await world.signedIn('CARE_MANAGER', {
      organizationId: tenant.organizationId,
      facilityId: tenant.facilityId,
    });
    const ids = Array.from({ length: RESIDENTS }, () => randomUUID());
    const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
    await world.prisma.resident.createMany({
      data: ids.map((id, i) => ({
        id,
        organizationId: tenant.organizationId,
        facilityId: tenant.facilityId,
        reference: `P-${i}-${id.slice(0, 8)}`,
        firstName: `Fictional${i % 97}`,
        lastName: `Person${i}`,
        dateOfBirth: new Date('1940-01-01T00:00:00Z'),
        status: 'ACTIVE' as const,
        admittedOn: today,
      })),
    });
    for (let start = 0; start < RECORDS; start += 10_000) {
      await world.prisma.careRecord.createMany({
        data: Array.from({ length: 10_000 }, (_, i) => ({
          residentId: ids[(start + i) % RESIDENTS]!,
          careDate: new Date(today.getTime() - ((start + i) % 60) * 86_400_000),
          category: 'HYGIENE' as const,
          title: 'Fictional care',
          outcome: 'DONE' as const,
          recordedById: nurse.user.id,
        })),
      });
    }
    const day = (offset: number) =>
      new Date(today.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
    const calls: [string, typeof admin, string][] = [
      ['resident list', admin, '/residents'],
      ['resident search', admin, '/residents?search=Person4999'],
      ['home summary', admin, '/operations/summary'],
      ['care reports (30 days)', manager, `/reports/care.records?from=${day(-29)}&to=${day(0)}`],
      ['census report', admin, `/reports/resident.census?from=${day(-29)}&to=${day(0)}`],
      ['audit log', admin, '/audit-logs'],
      ['notifications', nurse, '/notifications/counts'],
      ['care residents', nurse, '/care/residents'],
    ];
    const results: string[] = [];
    for (const [name, who, path] of calls) {
      const times: number[] = [];
      for (let run = 0; run < RUNS; run += 1) {
        const started = performance.now();
        const response = await who.browser.get(path);
        times.push(performance.now() - started);
        expect(response.status, `${name} ${JSON.stringify(response.body.error)}`).toBe(200);
      }
      times.sort((a, b) => a - b);
      const median = times[Math.floor(RUNS / 2)]!;
      const worst = times.at(-1)!;
      results.push(`${name}: median ${median.toFixed(0)} ms, worst ${worst.toFixed(0)} ms`);
      expect.soft(median, name).toBeLessThan(CEILING_MS);
    }
    process.stdout.write(`\n${results.join('\n')}\n`);
  }, 600_000);
});
