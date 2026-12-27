import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, testEnv, World } from './support.js';

let app: NestExpressApplication;
let world: World;

beforeAll(async () => {
  app = await createTestApp(testEnv());
  world = new World(app);
});
afterAll(async () => {
  await world.prisma.featureFlag.deleteMany({ where: { target: 'platform' } });
  await app.close();
});

const ok = async (call: PromiseLike<Response>) => {
  const response = await call;
  expect(response.status, JSON.stringify(response.body.error)).toBeLessThan(300);
  return response.body.data;
};

const permissions = async (browser: { get(path: string): Promise<Response> }) =>
  (await ok(browser.get('/auth/me'))).permissions as string[];

describe('feature flags', () => {
  it('switches a module off in the API, and lets a facility choose for itself', async () => {
    const mine = await world.tenant();
    const theirs = await world.tenant();
    const { organizationId, facilityId } = mine;
    const admin = await world.signedIn('ADMIN', { organizationId });
    const other = await world.signedIn('ADMIN', { organizationId: theirs.organizationId });
    const manager = await world.signedIn('FACILITY_MANAGER', { organizationId, facilityId });
    const lead = await world.signedIn('ACTIVITIES_COORDINATOR', { organizationId, facilityId });

    expect((await lead.browser.get('/activities')).status).toBe(200);
    await ok(admin.browser.put('/features/activities', { choice: 'OFF' }));
    expect((await lead.browser.get('/activities')).status).toBe(403);
    expect(await permissions(lead.browser)).not.toContain('activities.read');
    expect(await permissions(other.browser)).toContain('activities.read');

    await ok(manager.browser.put('/features/activities', { choice: 'ON' }));
    expect((await lead.browser.get('/activities')).status).toBe(200);

    const history = await ok(admin.browser.get('/features/history'));
    expect(history.map((row: { change: string }) => row.change)).toEqual([
      'facility: on',
      'organization: off',
    ]);
    expect(await ok(other.browser.get('/features/history'))).toEqual([]);
  });

  it('keeps choices inside the organization and the person’s facility', async () => {
    const mine = await world.tenant();
    const theirs = await world.tenant();
    const second = await world.facility(mine.organizationId);
    const admin = await world.signedIn('ADMIN', { organizationId: mine.organizationId });
    const manager = await world.signedIn('FACILITY_MANAGER', {
      organizationId: mine.organizationId,
      facilityId: mine.facilityId,
    });
    for (const [browser, facilityId] of [
      [admin.browser, theirs.facilityId],
      [manager.browser, second.facilityId],
    ] as const) {
      const response = await browser.put('/features/meals', { choice: 'OFF', facilityId });
      expect(response.status).toBe(404);
    }
    const nurse = await world.signedIn('NURSE', {
      organizationId: mine.organizationId,
      facilityId: mine.facilityId,
    });
    expect((await nurse.browser.get('/features')).status).toBe(403);
    expect((await admin.browser.get('/platform/features')).status).toBe(403);
    expect((await admin.browser.put('/features/medication', { choice: 'OFF' })).status).toBe(400);
  });

  it('lets the platform and the plan set the ceiling', async () => {
    const tenant = await world.tenant();
    const owner = await world.signedIn('SUPER_ADMIN');
    const admin = await world.signedIn('ADMIN', { organizationId: tenant.organizationId });
    await ok(owner.browser.put('/platform/features/visitors', { state: 'OFF' }));
    await ok(admin.browser.put('/features/visitors', { choice: 'ON' }));
    expect(await permissions(admin.browser)).not.toContain('visitors.read');
    await ok(owner.browser.put('/platform/features/visitors', { state: 'ON' }));
    expect(await permissions(admin.browser)).toContain('visitors.read');
  });
});
