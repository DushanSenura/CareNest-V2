import type { NestExpressApplication } from '@nestjs/platform-express';
import { securityPolicyDefaults } from '@carenest/validation';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, PASSWORD, testEnv, World } from './support.js';

let app: NestExpressApplication;
let world: World;

beforeAll(async () => {
  app = await createTestApp(testEnv());
  world = new World(app);
});
afterAll(async () => {
  // The policy is platform-wide, so it must not outlive this file.
  await world.prisma.platformSetting.deleteMany({ where: { key: 'security_policy' } });
  await app.close();
});

const ok = async (call: PromiseLike<Response>) => {
  const response = await call;
  expect(response.status, JSON.stringify(response.body.error)).toBeLessThan(300);
  return response.body.data;
};

describe('sign-in policy', () => {
  it('only accepts values that tighten the built-in rules', async () => {
    const { browser } = await world.signedIn('SUPER_ADMIN');
    for (const change of [{ passwordMinLength: 8 }, { idleMinutes: 120 }, { absoluteHours: 48 }]) {
      const response = await browser.put('/platform/security-policy', {
        ...securityPolicyDefaults,
        ...change,
        version: 0,
      });
      expect(response.status).toBe(400);
    }
    const tenant = await world.tenant();
    const admin = await world.signedIn('ADMIN', { organizationId: tenant.organizationId });
    expect((await admin.browser.get('/platform/security-policy')).status).toBe(403);
  });

  it('requires two-step verification of privileged roles and longer passwords', async () => {
    const tenant = await world.tenant();
    const owner = await world.signedIn('SUPER_ADMIN');
    const admin = await world.signedIn('ADMIN', { organizationId: tenant.organizationId });
    const nurse = await world.signedIn('NURSE', {
      organizationId: tenant.organizationId,
      facilityId: tenant.facilityId,
    });
    const before = await ok(owner.browser.get('/platform/security-policy'));
    await ok(
      owner.browser.put('/platform/security-policy', {
        ...securityPolicyDefaults,
        mfaForPrivileged: true,
        passwordMinLength: 16,
        version: before.version,
      }),
    );

    const refused = await admin.browser.get('/users');
    expect(refused.body.error?.code).toBe('MFA_REQUIRED');
    // The way to set it up stays open, and unprivileged roles are unaffected.
    expect(await ok(admin.browser.get('/auth/me'))).toMatchObject({ mustEnableMfa: true });
    expect(
      (await admin.browser.post('/auth/mfa/setup', { password: PASSWORD })).status,
    ).toBeLessThan(300);
    expect(await ok(nurse.browser.get('/auth/me'))).toMatchObject({ mustEnableMfa: false });

    const short = await nurse.browser.post('/auth/change-password', {
      currentPassword: PASSWORD,
      newPassword: 'fourteen chars',
    });
    expect(short.body.error?.code).toBe('WEAK_PASSWORD');
  });

  it('reports a sign-in from somewhere new to the account holder', async () => {
    const tenant = await world.tenant();
    const user = await world.user('NURSE', {
      organizationId: tenant.organizationId,
      facilityId: tenant.facilityId,
    });
    expect((await new Browser(app).login(user.email)).status).toBe(200);
    const events = () =>
      world.prisma.auditLog.count({ where: { actorId: user.id, action: 'auth.new_device' } });
    expect(await events()).toBe(0);
    await world.prisma.userSession.updateMany({
      where: { userId: user.id },
      data: { userAgent: 'Some other browser' },
    });
    expect((await new Browser(app).login(user.email)).status).toBe(200);
    expect(await events()).toBe(1);
    expect(
      await world.prisma.notification.count({ where: { userId: user.id, category: 'ALERT' } }),
    ).toBe(1);
  });
});
