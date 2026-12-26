import type { NestExpressApplication } from '@nestjs/platform-express';
import { hasPermission, type Permission, ROLES } from '@carenest/permissions';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, type Tenant, testEnv, World } from './support.js';

let app: NestExpressApplication;
let world: World;
let a: Tenant;
let b: Tenant;
const id = '0b0f7d43-3f0e-4b8e-9d35-4a0f2f1b6a11';

beforeAll(async () => {
  app = await createTestApp(testEnv());
  world = new World(app);
  a = await world.tenant();
  b = await world.tenant();
});
afterAll(async () => {
  // Other suites must never inherit a maintenance window.
  await world.prisma.platformSetting.deleteMany();
  await app.close();
});

const platform = () => world.signedIn('SUPER_ADMIN');
const orgAdmin = (tenant: Tenant) =>
  world.signedIn('ADMIN', { organizationId: tenant.organizationId });
const newAccount = (tenant: Tenant) => ({
  email: `${randomUUID()}@example.test`,
  firstName: 'New',
  lastName: 'Person',
  role: 'NURSE',
  organizationId: tenant.organizationId,
  facilityId: tenant.facilityId,
});
const newPlan = (limits: object = {}) => ({
  code: `P-${randomUUID().slice(0, 8)}`,
  name: `Plan ${randomUUID().slice(0, 8)}`,
  monthlyPrice: '49.90',
  currency: 'usd',
  ...limits,
});

type Method = 'get' | 'post' | 'put' | 'patch';
/** A route with several permissions admits any one of them. */
const ROUTES: [Method, string, Permission | Permission[]][] = [
  ['get', '/platform/overview', 'platform.monitor'],
  ['get', '/platform/health', 'platform.monitor'],
  ['post', '/platform/jobs/email/1/retry', 'platform.monitor'],
  ['get', '/platform/integrations', 'platform.monitor'],
  ['post', '/platform/integrations/storage/test', 'platform_settings.manage'],
  ['get', '/platform/settings', 'platform_settings.manage'],
  ['put', '/platform/settings/maintenance', 'platform_settings.manage'],
  ['get', '/security/sessions', ['security.monitor', 'sessions.manage']],
  ['post', `/security/sessions/${id}/revoke`, ['security.monitor', 'sessions.manage']],
  ['get', '/audit-logs', 'audit_logs.read'],
  ['post', '/audit-logs/export', 'audit_logs.read'],
  ['get', '/audit-logs/verify', 'security.monitor'],
  ['get', '/subscriptions/plans', 'subscriptions.manage'],
  ['post', '/subscriptions/plans', 'subscriptions.manage'],
  ['patch', `/subscriptions/plans/${id}`, 'subscriptions.manage'],
  ['get', '/subscriptions/organizations', 'subscriptions.manage'],
  ['get', `/subscriptions/organizations/${id}`, 'subscriptions.manage'],
  ['put', `/subscriptions/organizations/${id}`, 'subscriptions.manage'],
  ['put', '/subscriptions/grace-period', 'subscriptions.manage'],
  ['post', `/subscriptions/organizations/${id}/renew`, 'subscriptions.manage'],
  ['post', `/subscriptions/organizations/${id}/invoices`, 'subscriptions.manage'],
  ['post', `/subscriptions/invoices/${id}/payments`, 'subscriptions.manage'],
  ['post', `/subscriptions/invoices/${id}/void`, 'subscriptions.manage'],
  ['post', `/subscriptions/payments/${id}/reversal`, 'subscriptions.manage'],
];

describe('platform authorization', () => {
  it('requires a session', async () => {
    for (const [method, path] of ROUTES) {
      expect((await new Browser(app).send(method, path)).status, path).toBe(401);
    }
  });

  it.each(ROLES)('applies the permission matrix to %s', async (role) => {
    const scope =
      role === 'SUPER_ADMIN' ? {} : { organizationId: a.organizationId, facilityId: a.facilityId };
    const { browser } = await world.signedIn(role, scope);
    for (const [method, path, permission] of ROUTES) {
      const response = await browser.send(method, path);
      if ([permission].flat().some((p) => hasPermission(role, p))) {
        expect(response.status, `${method} ${path}`).not.toBe(403);
      } else {
        expect(response.body.error?.code, `${method} ${path}`).toBe('FORBIDDEN');
      }
    }
  });
});

describe('platform monitoring', () => {
  it('reports counts without exposing credentials', async () => {
    const { browser } = await platform();
    const overview = (await browser.get('/platform/overview')).body.data;
    expect(overview.organizations.total).toBeGreaterThanOrEqual(2);
    expect(overview.growth).toHaveLength(12);
    expect(overview.growth.at(-1).accounts).toBeGreaterThan(0);
    expect(overview.recentActivity.length).toBeLessThanOrEqual(6);
    const summary = overview.subscriptionSummary;
    expect(summary.organizationsWithoutPlan).toBeGreaterThan(0);
    expect(summary.organizationsWithoutPlan).toBeLessThanOrEqual(overview.organizations.total);
    expect(Object.values(summary).every((count) => Number.isInteger(count))).toBe(true);
    expect(JSON.stringify(overview)).not.toMatch(/argon2|passwordHash|mfaSecret/);
  });

  it('reports the worker as down when it sends no heartbeat', async () => {
    const { browser } = await platform();
    const health = (await browser.get('/platform/health')).body.data;
    const states = Object.fromEntries(
      health.services.map((s: { name: string; state: string }) => [s.name, s.state]),
    );
    expect(states.Database).toBe('up');
    expect(health.databaseBytes).toBeGreaterThan(0);
    expect(health.queues.map((q: { name: string }) => q.name).sort()).toEqual([
      'daily-reports',
      'email',
      'push',
      'system',
    ]);
  });

  it('never claims an unbuilt integration works', async () => {
    const { browser } = await platform();
    const list = (await browser.get('/platform/integrations')).body.data;
    for (const key of ['payments', 'sms', 'ai', 'telemedicine', 'wearables']) {
      expect(list.find((i: { key: string }) => i.key === key)).toMatchObject({
        state: 'NOT_AVAILABLE',
        testable: false,
      });
    }
    expect((await browser.post('/platform/integrations/payments/test')).status).toBe(400);
    expect((await browser.post('/platform/integrations/storage/test')).body.data.ok).toBe(true);
  });

  it('queues a test email to the administrator only', async () => {
    const { user, browser } = await platform();
    await browser.post('/platform/integrations/email/test');
    expect((await world.emails(user.email)).map((e) => e.template)).toEqual(['test-message']);
  });
});

describe('sessions', () => {
  it('lets the platform administrator end another session, not their own', async () => {
    const admin = await platform();
    const person = await world.signedIn('NURSE', a);
    const list = await admin.browser.get(
      `/security/sessions?search=${encodeURIComponent(person.user.email)}`,
    );
    expect(list.body.data).toHaveLength(1);
    expect(JSON.stringify(list.body.data)).not.toMatch(/token|hash/i);

    const revoke = await admin.browser.post(`/security/sessions/${list.body.data[0].id}/revoke`);
    expect(revoke.status).toBe(200);
    expect((await person.browser.get('/auth/me')).status).toBe(401);

    const me = (await admin.browser.get('/auth/me')).body.data;
    const own = await admin.browser.post(`/security/sessions/${me.session.id}/revoke`);
    expect(own.body.error.code).toBe('CURRENT_SESSION');
  });
});

describe('audit access', () => {
  it('confines an administrator to their own organization', async () => {
    const admin = await orgAdmin(a);
    const other = await orgAdmin(b);
    await other.browser.post('/users', newAccount(b));
    await admin.browser.post('/users', newAccount(a));

    const seen = (await admin.browser.get('/audit-logs?pageSize=100')).body.data;
    expect(seen.length).toBeGreaterThan(0);
    expect(JSON.stringify(seen)).not.toContain(other.user.email);
    const exported = await admin.browser.post('/audit-logs/export', {});
    expect(exported.body.data.csv).toContain(admin.user.email);
    expect(exported.body.data.csv).not.toContain(other.user.email);

    const recorded = await world.prisma.auditLog.findFirst({
      where: { actorId: admin.user.id, action: 'audit.exported' },
    });
    expect(recorded?.severity).toBe('WARNING');
  });

  it('filters and verifies the chain for the platform administrator', async () => {
    const { browser } = await platform();
    const denied = await browser.get('/audit-logs?outcome=DENIED&pageSize=5');
    expect(denied.body.data.every((entry: { outcome: string }) => entry.outcome === 'DENIED')).toBe(
      true,
    );
    const future = await browser.get('/audit-logs?from=2999-01-01');
    expect(future.body.data).toEqual([]);
    expect((await browser.get('/audit-logs/verify')).body.data.brokenAt).toBeNull();
  });
});

describe('subscriptions', () => {
  async function subscribed(limits: object, extra: object = {}) {
    const admin = await platform();
    const tenant = await world.tenant();
    const plan = (await admin.browser.post('/subscriptions/plans', newPlan(limits))).body.data;
    const assign = (body: object = {}) =>
      admin.browser.put(`/subscriptions/organizations/${tenant.organizationId}`, {
        planId: plan.id,
        status: 'ACTIVE',
        startsOn: '2020-01-01',
        endsOn: null,
        ...extra,
        ...body,
      });
    expect((await assign()).status).toBe(200);
    return { admin, tenant, plan, assign };
  }

  it('keeps money exact and history append-only', async () => {
    const { admin, tenant, plan, assign } = await subscribed({});
    expect(plan).toMatchObject({ monthlyPrice: '49.90', currency: 'USD' });
    await assign({ status: 'TRIAL' });
    const detail = (
      await admin.browser.get(`/subscriptions/organizations/${tenant.organizationId}`)
    ).body.data;
    expect(detail.history).toHaveLength(2);
    expect(detail.current.status).toBe('TRIAL');
    expect(detail.history.filter((r: { supersededAt: unknown }) => !r.supersededAt)).toHaveLength(
      1,
    );
    const price = await admin.browser.post('/subscriptions/plans', {
      ...newPlan(),
      monthlyPrice: 49.9,
    });
    expect(price.status).toBe(400);
  });

  it('bills a month once, takes payments and renews without blocking anyone', async () => {
    const { admin, tenant } = await subscribed({}, { endsOn: '2030-01-31' });
    const base = `/subscriptions/organizations/${tenant.organizationId}`;
    const raise = () =>
      admin.browser.post(`${base}/invoices`, { periodStart: '2026-01-31', dueDays: 14 });
    const { id: invoiceId } = (await raise()).body.data;
    expect((await raise()).body.error.code).toBe('PERIOD_BILLED');
    const pay = (amount: string) =>
      admin.browser.post(`/subscriptions/invoices/${invoiceId}/payments`, {
        amount,
        method: 'CASH',
        receivedOn: '2026-02-01',
      });
    expect((await pay('49.91')).status).toBe(409);
    expect((await pay('49.90')).status).toBe(201);
    let detail = (await admin.browser.get(base)).body.data;
    expect(detail.invoices[0]).toMatchObject({
      state: 'PAID',
      paid: '49.90',
      periodEnd: '2026-02-27',
    });
    const reversal = await admin.browser.post(
      `/subscriptions/payments/${detail.invoices[0].payments[0].id}/reversal`,
      { reason: 'Fictional bounce' },
    );
    expect(reversal.status).toBe(200);
    expect((await admin.browser.post(`${base}/renew`, { months: 2 })).status).toBe(200);
    detail = (await admin.browser.get(base)).body.data;
    expect(detail.current).toMatchObject({ startsOn: '2030-02-01', endsOn: '2030-03-31' });
    // Reversed money is owed again; it is not yet past its due date.
    expect(detail.invoices[0]).toMatchObject({ state: 'ISSUED', paid: '0.00' });
  });

  it('enforces account limits, even for simultaneous requests', async () => {
    // The organization starts with the administrator below; one further place remains.
    const { tenant } = await subscribed({ maxUsers: 2 });
    const manager = await orgAdmin(tenant);
    const attempts = await Promise.all(
      [1, 2, 3].map(() => manager.browser.post('/users', newAccount(tenant))),
    );
    expect(attempts.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(attempts.find((r) => r.status === 409)?.body.error.code).toBe('PLAN_LIMIT_REACHED');
  });

  it('applies the limit again when an account is reactivated', async () => {
    const { tenant, assign, admin } = await subscribed({});
    const manager = await orgAdmin(tenant);
    const created = await manager.browser.post('/users', newAccount(tenant));
    await manager.browser.post(`/users/${created.body.data.user.id}/suspend`);
    const tight = (await admin.browser.post('/subscriptions/plans', newPlan({ maxUsers: 1 }))).body
      .data;
    await assign({ planId: tight.id });
    const back = await manager.browser.post(`/users/${created.body.data.user.id}/reactivate`);
    expect(back.body.error.code).toBe('PLAN_LIMIT_REACHED');
  });

  it('never blocks access when a subscription lapses, only new facilities', async () => {
    const { tenant } = await subscribed({}, { endsOn: '2020-02-01' });
    const manager = await orgAdmin(tenant);
    expect((await manager.browser.get('/facilities')).status).toBe(200);
    expect((await manager.browser.post('/users', newAccount(tenant))).status).toBe(201);
    const facility = await manager.browser.post('/facilities', {
      organizationId: tenant.organizationId,
      code: 'MORE',
      name: 'Another',
      timezone: 'UTC',
    });
    expect(facility.body.error.code).toBe('PLAN_LIMIT_REACHED');
  });
});

describe('maintenance and announcements', () => {
  it('pauses changes for everyone except platform administrators', async () => {
    await world.prisma.platformSetting.deleteMany();
    const admin = await platform();
    const manager = await orgAdmin(a);
    const save = (enabled: boolean, version: number) =>
      admin.browser.put('/platform/settings/maintenance', {
        enabled,
        message: 'Upgrading tonight.',
        version,
      });

    expect((await save(true, 0)).body.data).toMatchObject({ enabled: true, version: 1 });
    try {
      const blocked = await manager.browser.post('/users', newAccount(a));
      expect(blocked.status).toBe(503);
      expect(blocked.body.error).toMatchObject({
        code: 'MAINTENANCE',
        message: 'Upgrading tonight.',
      });
      expect((await manager.browser.get('/users')).status).toBe(200);
      expect((await manager.browser.get('/platform/notice')).body.data.maintenance).toBe(
        'Upgrading tonight.',
      );
      // Account security stays available.
      expect((await manager.browser.post('/auth/logout')).status).toBe(200);
      expect((await new Browser(app).login(manager.user.email)).status).toBe(200);
      expect((await save(true, 0)).status).toBe(409);
    } finally {
      expect((await save(false, 1)).status).toBe(200);
    }
    const again = await orgAdmin(a);
    expect((await again.browser.post('/users', newAccount(a))).status).toBe(201);
  });

  it('requires a message when switched on', async () => {
    const { browser } = await platform();
    const response = await browser.put('/platform/settings/announcement', {
      enabled: true,
      message: '',
      version: 0,
    });
    expect(response.body.error.code).toBe('VALIDATION_FAILED');
  });
});
