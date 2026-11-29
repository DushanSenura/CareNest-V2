import type { NestExpressApplication } from '@nestjs/platform-express';
import { hasPermission, ROLES } from '@carenest/permissions';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseEnv } from '../src/config/env.js';
import { Browser, createTestApp, testEnv, World } from './support.js';

let app: NestExpressApplication;
let world: World;

beforeAll(async () => {
  app = await createTestApp(testEnv({ ROLE_TESTING_ENABLED: true }));
  world = new World(app);
});
afterAll(() => app.close());

const ok = async (call: PromiseLike<Response>) => {
  const response = await call;
  expect(response.status, JSON.stringify(response.body.error)).toBeLessThan(300);
  return response.body.data;
};
const codeOf = async (call: PromiseLike<Response>) => (await call).body.error?.code;

async function platform() {
  const tenant = await world.tenant();
  const admin = await world.signedIn('SUPER_ADMIN');
  const body = {
    role: 'NURSE',
    organizationId: tenant.organizationId,
    facilityId: tenant.facilityId,
    branchId: tenant.branchId,
  };
  return { tenant, admin, body };
}

type Assignment = { id: string; role: string };

describe('role testing', () => {
  it.each(ROLES)('is offered only to the platform administrator, not %s', async (role) => {
    const tenant = await world.tenant();
    const scope =
      role === 'SUPER_ADMIN'
        ? {}
        : {
            organizationId: tenant.organizationId,
            facilityId: tenant.facilityId,
            branchId: tenant.branchId,
          };
    const { browser } = await world.signedIn(role, scope);
    for (const response of [
      await browser.get('/test-roles'),
      await browser.post('/test-roles', {}),
      await browser.post('/test-roles/removal'),
    ]) {
      expect(response.body.error?.code === 'FORBIDDEN').toBe(
        !hasPermission(role, 'platform.monitor'),
      );
    }
  });

  it('adds a role at a place, switches to it and back, and records both', async () => {
    const { tenant, admin, body } = await platform();
    const { browser } = admin;
    expect((await ok(browser.get('/auth/me'))).roleTesting).toBe(true);
    // No clinical access before it is asked for.
    expect((await browser.get('/residents')).status).toBe(403);
    expect(await ok(browser.post('/test-roles', body))).toEqual({ added: 1 });
    expect(await ok(browser.post('/test-roles', body))).toEqual({ added: 0 });
    const me = await ok(browser.get('/auth/me'));
    const nurse = me.assignments.find((a: Assignment) => a.role === 'NURSE');
    expect(me.assignment.role).toBe('SUPER_ADMIN');

    const switched = await ok(browser.post('/auth/context', { assignmentId: nurse.id }));
    expect(switched.assignment.role).toBe('NURSE');
    expect((await browser.get('/residents')).status).toBe(200);
    // While testing, the platform is as closed as it is to any nurse.
    expect((await browser.get('/test-roles')).status).toBe(403);
    const home = switched.assignments.find((a: Assignment) => a.role === 'SUPER_ADMIN');
    await ok(browser.post('/auth/context', { assignmentId: home.id }));
    expect((await browser.get('/residents')).status).toBe(403);

    const actions = await world.prisma.auditLog.findMany({
      where: { actorId: admin.user.id, action: 'security.test_role_added' },
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({
      severity: 'CRITICAL',
      organizationId: tenant.organizationId,
    });
  });

  it('adds every role at a branch, each placed at its level, and removes them', async () => {
    const { admin, body } = await platform();
    const { browser } = admin;
    expect(
      await codeOf(browser.post('/test-roles', { ...body, role: 'ALL', branchId: null })),
    ).toBe('VALIDATION_FAILED');
    expect(await ok(browser.post('/test-roles', { ...body, role: 'ALL' }))).toEqual({ added: 19 });
    const rows = await world.prisma.userRole.findMany({
      where: { userId: admin.user.id, testing: true },
    });
    const of = (role: string) => rows.find((row) => row.roleKey === role)!;
    expect(of('ADMIN')).toMatchObject({ facilityId: null, branchId: null });
    expect(of('NURSE')).toMatchObject({ facilityId: body.facilityId, branchId: null });
    expect(of('RECEPTIONIST').branchId).toBe(body.branchId);
    expect(rows.map((row) => row.roleKey)).not.toContain('SUPER_ADMIN');
    expect(await ok(browser.post('/test-roles/removal'))).toEqual({ removed: 19 });
    expect((await ok(browser.get('/auth/me'))).assignments).toHaveLength(1);
  });

  it('refuses places that do not fit, and the platform role itself', async () => {
    const { admin, body } = await platform();
    const other = await world.tenant();
    const { browser } = admin;
    for (const wrong of [
      { ...body, facilityId: other.facilityId },
      { ...body, facilityId: null, branchId: null },
      { ...body, role: 'SUPER_ADMIN' },
      { ...body, role: 'BRANCH_MANAGER', branchId: null },
    ]) {
      expect((await browser.post('/test-roles', wrong)).status, wrong.role).toBe(400);
    }
  });

  it('keeps the account the owner’s alone and out of the tenant’s accounts', async () => {
    const { tenant, admin, body } = await platform();
    await ok(admin.browser.post('/test-roles', body));
    const row = await world.prisma.userRole.findFirstOrThrow({
      where: { userId: admin.user.id, testing: true },
    });
    const second = await platform();
    expect((await second.admin.browser.post(`/test-roles/${row.id}/removal`)).status).toBe(404);
    // Another platform administrator can still manage the account.
    const seen = await ok(second.admin.browser.get(`/users/${admin.user.id}`));
    expect(seen).toMatchObject({ manageable: true });
    expect(seen.assignments).toHaveLength(1);
    const local = await world.signedIn('ADMIN', { organizationId: tenant.organizationId });
    expect((await local.browser.get(`/users/${admin.user.id}`)).status).toBe(404);
  });

  it('ignores test grants wherever role testing is off', async () => {
    const { admin, body } = await platform();
    await ok(admin.browser.post('/test-roles', body));
    const nurse = await world.prisma.userRole.findFirstOrThrow({
      where: { userId: admin.user.id, testing: true },
    });
    await ok(admin.browser.post('/auth/context', { assignmentId: nurse.id }));

    // The same database behind an installation with the feature off.
    const closed = await createTestApp(testEnv({ ROLE_TESTING_ENABLED: false }));
    try {
      const browser = new Browser(closed);
      expect((await browser.login(admin.user.email)).status).toBe(200);
      const me = await ok(browser.get('/auth/me'));
      expect(me).toMatchObject({ roleTesting: false });
      expect(me.assignments.map((a: Assignment) => a.role)).toEqual(['SUPER_ADMIN']);
      expect(await codeOf(browser.post('/auth/context', { assignmentId: nurse.id }))).toBe(
        'CONTEXT_NOT_AVAILABLE',
      );
      expect(await codeOf(browser.post('/test-roles', body))).toBe('ROLE_TESTING_DISABLED');
      expect(await ok(browser.get('/test-roles'))).toMatchObject({ enabled: false, items: [] });
    } finally {
      await closed.close();
    }
  });

  it('cannot be switched on in production', () => {
    const env = {
      ...process.env,
      NODE_ENV: 'production',
      COOKIE_SECURE: 'true',
      ROLE_TESTING_ENABLED: 'true',
    };
    expect(() => parseEnv(env)).toThrow('ROLE_TESTING_ENABLED');
  });
});
