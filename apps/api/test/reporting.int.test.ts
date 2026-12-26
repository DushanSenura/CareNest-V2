import type { NestExpressApplication } from '@nestjs/platform-express';
import { hasPermission, type Permission, ROLES } from '@carenest/permissions';
import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { REPORTS } from '../src/modules/reporting/catalogue.js';
import { ReportsService } from '../src/modules/reporting/reports.service.js';
import { Browser, createTestApp, type Tenant, testEnv, World } from './support.js';

let app: NestExpressApplication;
let world: World;
const id = '0b0f7d43-3f0e-4b8e-9d35-4a0f2f1b6a11';
const dayFromNow = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const range = `from=${dayFromNow(-30)}&to=${dayFromNow(0)}`;

beforeAll(async () => {
  app = await createTestApp(testEnv());
  world = new World(app);
});
afterAll(() => app.close());

const ok = async (call: PromiseLike<Response>) => {
  const response = await call;
  expect(response.status, JSON.stringify(response.body.error)).toBeLessThan(300);
  return response.body.data;
};
const codeOf = async (call: PromiseLike<Response>) => (await call).body.error?.code;
const statusOf = async (call: PromiseLike<Response>) => (await call).status;

const facilityOf = (t: Tenant) => ({
  organizationId: t.organizationId,
  facilityId: t.facilityId,
});

const resident = (tenant: Tenant) =>
  world.prisma.resident.create({
    data: {
      ...facilityOf(tenant),
      reference: `R-${randomUUID().slice(0, 12)}`,
      firstName: 'Fictional',
      lastName: 'Unlisted',
      dateOfBirth: new Date('1940-01-01T00:00:00Z'),
      status: 'ACTIVE',
      admittedOn: new Date(`${dayFromNow(-30)}T00:00:00Z`),
      statusHistory: {
        create: {
          toStatus: 'ACTIVE',
          reason: 'Fixture',
          effectiveOn: new Date(`${dayFromNow(-30)}T00:00:00Z`),
          changedById: randomUUID(),
        },
      },
    },
  });

type Method = 'get' | 'post' | 'put';
const READ: Permission[] = ['reports.read'];
const EXPORT: Permission[] = ['reports.export'];
const REVIEW: Permission[] = ['access_reviews.manage'];
const EVENTS: Permission[] = ['security.monitor', 'access_reviews.manage'];
const ROUTES: [Method, string, Permission[]][] = [
  ['get', '/reports', READ],
  ['get', '/reports/saved', READ],
  ['post', '/reports/saved', READ],
  ['put', `/reports/saved/${id}`, READ],
  ['post', `/reports/saved/${id}/run`, EXPORT],
  ['get', `/reports/runs/${id}/file`, EXPORT],
  ['get', `/reports/care.tasks?${range}`, READ],
  ['post', '/reports/care.tasks/export', EXPORT],
  ['get', '/security/overview', EVENTS],
  ['get', '/security/events', EVENTS],
  ['post', `/security/events/${id}/acknowledgement`, EVENTS],
  ['get', '/security/backups', ['backups.manage']],
  ['get', '/access-reviews', REVIEW],
  ['post', '/access-reviews', REVIEW],
  ['get', `/access-reviews/${id}`, REVIEW],
  ['post', `/access-reviews/${id}/items/${id}/decision`, REVIEW],
  ['post', `/access-reviews/${id}/completion`, REVIEW],
];

describe('reporting and security authorization', () => {
  it('requires a session', async () => {
    for (const [method, path] of ROUTES) {
      expect((await new Browser(app).send(method, path)).status, path).toBe(401);
    }
  });

  it.each(ROLES)('applies the permission matrix to %s', async (role) => {
    const tenant = await world.tenant();
    const scope =
      role === 'SUPER_ADMIN' ? {} : { ...facilityOf(tenant), branchId: tenant.branchId };
    const { browser } = await world.signedIn(role, scope);
    for (const [method, path, permissions] of ROUTES) {
      const response = await browser.send(method, path);
      if (permissions.some((permission) => hasPermission(role, permission))) {
        expect(response.body.error?.code, `${method} ${path}`).not.toBe('FORBIDDEN');
        expect(response.status, `${method} ${path}`).not.toBe(500);
      } else {
        expect(response.body.error?.code, `${method} ${path}`).toBe('FORBIDDEN');
      }
    }
  });
});

describe('reports', () => {
  it.each(['SUPER_ADMIN', 'ADMIN', 'FINANCE_OFFICER', 'NURSE', 'BRANCH_MANAGER'] as const)(
    'runs everything listed for %s and nothing else',
    async (role) => {
      const tenant = await world.tenant();
      const scope =
        role === 'SUPER_ADMIN'
          ? {}
          : role === 'ADMIN' || role === 'FINANCE_OFFICER'
            ? { organizationId: tenant.organizationId }
            : { ...facilityOf(tenant), branchId: tenant.branchId };
      const { browser } = await world.signedIn(role, scope);
      const { reports } = await ok(browser.get('/reports'));
      const listed = new Set(reports.map((r: { key: string }) => r.key));
      expect(listed.size).toBeGreaterThan(0);
      for (const { key, needs } of REPORTS) {
        const response = await browser.get(`/reports/${key}?${range}`);
        expect(response.status, key).toBe(listed.has(key) ? 200 : 404);
        if (listed.has(key)) expect(hasPermission(role, needs), key).toBe(true);
      }
      const keys = [...listed] as string[];
      expect(keys.some((k) => k.startsWith('platform.'))).toBe(role === 'SUPER_ADMIN');
      if (role === 'BRANCH_MANAGER') {
        expect(keys).not.toContain('workforce.payroll');
        expect(keys).not.toContain('resident.occupancy');
      }
    },
  );

  it('counts only the caller’s tenant and never lists individuals', async () => {
    const [mine, theirs] = await Promise.all([world.tenant(), world.tenant()]);
    await Promise.all([resident(mine), resident(theirs), resident(theirs)]);
    const { browser } = await world.signedIn('ADMIN', { organizationId: mine.organizationId });
    const census = await ok(browser.get(`/reports/resident.census?${range}`));
    expect(census.rows).toEqual([{ facility: 'Fictional House', status: 'Active', residents: 1 }]);
    expect(JSON.stringify(census)).not.toContain('Unlisted');
    expect(
      await statusOf(
        browser.get(`/reports/resident.census?${range}&facilityId=${theirs.facilityId}`),
      ),
    ).toBe(404);
    expect(
      await statusOf(browser.get('/reports/resident.census?from=2020-01-01&to=2026-01-01')),
    ).toBe(400);
    expect(await statusOf(browser.get(`/reports/resident.census?${range}&sql=select`))).toBe(400);
  });

  it('narrows to a branch of the caller’s own tenant', async () => {
    const [mine, theirs] = await Promise.all([world.tenant(), world.tenant()]);
    await resident(mine);
    const { browser } = await world.signedIn('ADMIN', { organizationId: mine.organizationId });
    const census = (branch: string) =>
      browser.get(`/reports/resident.census?${range}&branchId=${branch}`);
    // The fixture resident belongs to no branch.
    expect((await ok(census(mine.branchId))).rows).toEqual([]);
    expect(await statusOf(census(theirs.branchId))).toBe(404);
    expect(
      (await browser.get(`/reports/finance.expenses?${range}&branchId=${mine.branchId}`)).body.error
        ?.code,
    ).toBe('NOT_BY_BRANCH');
  });

  it('gives trends only for what the role may read', async () => {
    const tenant = await world.tenant();
    const place = facilityOf(tenant);
    const nurse = await world.signedIn('NURSE', place);
    const keys = (await ok(nurse.browser.get('/dashboard/trends'))).map(
      (series: { key: string }) => series.key,
    );
    expect(keys).toContain('incidents');
    expect(keys).not.toContain('leave');
    expect(keys).not.toContain('maintenance');
    const guest = await world.signedIn('GUEST', place);
    expect((await guest.browser.get('/dashboard/trends')).status).toBe(403);
  });

  it('exports each format and records it', async () => {
    const tenant = await world.tenant();
    await resident(tenant);
    const admin = await world.signedIn('ADMIN', { organizationId: tenant.organizationId });
    for (const [format, start] of [
      ['CSV', '﻿'],
      ['XLSX', 'PK'],
      ['PDF', '%PDF'],
    ] as const) {
      const file = await ok(
        admin.browser.post('/reports/resident.census/export', {
          from: dayFromNow(-1),
          to: dayFromNow(0),
          format,
        }),
      );
      const text = Buffer.from(file.content, 'base64').toString('utf8');
      expect(text.startsWith(start), format).toBe(true);
      expect(file.fileName.endsWith(format.toLowerCase())).toBe(true);
    }
    expect(
      await world.prisma.auditLog.count({
        where: { actorId: admin.user.id, action: 'report.exported', category: 'REPORT' },
      }),
    ).toBe(3);
    const nurse = await world.signedIn('NURSE', facilityOf(tenant));
    expect(await statusOf(nurse.browser.post('/reports/care.tasks/export', {}))).toBe(403);
    expect(
      await codeOf(
        nurse.browser.post('/reports/saved', {
          name: 'Tasks',
          reportKey: 'care.tasks',
          days: 7,
          format: 'CSV',
          schedule: 'DAILY',
        }),
      ),
    ).toBe('EXPORT_REQUIRED');
  });

  it('runs schedules with the authority the owner still has', async () => {
    const tenant = await world.tenant();
    const owner = await world.signedIn('ADMIN', { organizationId: tenant.organizationId });
    const peer = await world.signedIn('ADMIN', { organizationId: tenant.organizationId });
    const { id: savedId } = await ok(
      owner.browser.post('/reports/saved', {
        name: 'Daily census',
        reportKey: 'resident.census',
        days: 7,
        format: 'CSV',
        schedule: 'DAILY',
      }),
    );
    expect(await ok(peer.browser.get('/reports/saved'))).toHaveLength(0);
    expect(await statusOf(peer.browser.post(`/reports/saved/${savedId}/run`))).toBe(404);
    expect(await ok(owner.browser.post(`/reports/saved/${savedId}/run`))).toEqual({
      status: 'SUCCEEDED',
    });
    const [saved] = await ok(owner.browser.get('/reports/saved'));
    const runId = saved.runs[0].id;
    expect(await statusOf(owner.browser.get(`/reports/runs/${runId}/file`))).toBe(200);
    expect(await statusOf(peer.browser.get(`/reports/runs/${runId}/file`))).toBe(404);

    const service = app.get(ReportsService);
    const later = new Date(Date.now() + 2 * 86_400_000);
    await service.runDue(later);
    const runs = () =>
      world.prisma.reportRun.findMany({
        where: { savedReportId: savedId },
        orderBy: { ranAt: 'asc' },
      });
    expect(await runs()).toHaveLength(2);
    // Claimed: the same moment does not produce it twice.
    await service.runDue(later);
    expect(await runs()).toHaveLength(2);
    expect(
      await world.prisma.notification.count({
        where: { userId: owner.user.id, category: 'REPORT' },
      }),
    ).toBe(1);

    await world.prisma.user.update({ where: { id: owner.user.id }, data: { status: 'SUSPENDED' } });
    await service.runDue(new Date(Date.now() + 5 * 86_400_000));
    expect((await runs()).at(-1)).toMatchObject({ status: 'FAILED', storageKey: null });
  });
});

describe('access reviews', () => {
  it('removes access decided by someone else and completes', async () => {
    const tenant = await world.tenant();
    const place = { organizationId: tenant.organizationId };
    const admin = await world.signedIn('ADMIN', place);
    const nurse = await world.signedIn('NURSE', facilityOf(tenant));
    const keeper = await world.signedIn('CAREGIVER', facilityOf(tenant));
    const outsider = await world.signedIn('ADMIN', {
      organizationId: (await world.tenant()).organizationId,
    });
    const local = await world.signedIn('ADMIN', facilityOf(tenant));
    const body = { title: 'Quarterly review', dueOn: dayFromNow(14) };
    expect(await codeOf(local.browser.post('/access-reviews', body))).toBe(
      'ORGANIZATION_WIDE_ONLY',
    );
    const { id: reviewId } = await ok(admin.browser.post('/access-reviews', body));
    expect(await codeOf(admin.browser.post('/access-reviews', body))).toBe('REVIEW_OPEN');
    expect(await statusOf(outsider.browser.get(`/access-reviews/${reviewId}`))).toBe(404);
    const detail = await ok(admin.browser.get(`/access-reviews/${reviewId}`));
    // Other administrators are not roles an administrator manages.
    expect(detail.items.map((i: { userId: string }) => i.userId).sort()).toEqual(
      [nurse.user.id, keeper.user.id].sort(),
    );
    const itemOf = (userId: string) =>
      detail.items.find((i: { userId: string }) => i.userId === userId).id;
    const decide = (userId: string, decision: string, note = '') =>
      admin.browser.post(`/access-reviews/${reviewId}/items/${itemOf(userId)}/decision`, {
        decision,
        note,
      });
    const complete = () => admin.browser.post(`/access-reviews/${reviewId}/completion`);
    expect(await codeOf(complete())).toBe('UNDECIDED');
    expect(await statusOf(decide(nurse.user.id, 'REVOKE'))).toBe(400);
    await ok(decide(nurse.user.id, 'REVOKE', 'Has left the team'));
    expect(await codeOf(decide(nurse.user.id, 'KEEP'))).toBe('ALREADY_DECIDED');
    expect(await statusOf(nurse.browser.get('/notifications/counts'))).toBe(401);
    expect(
      (await world.prisma.user.findUniqueOrThrow({ where: { id: nurse.user.id } })).status,
    ).toBe('SUSPENDED');
    await ok(decide(keeper.user.id, 'KEEP'));
    await ok(complete());
    const [row] = await ok(admin.browser.get('/access-reviews'));
    expect(row).toMatchObject({ status: 'COMPLETED', total: 2, pending: 0, revoked: 1 });
  });
});

describe('security administration', () => {
  it('lets an administrator see and end only sessions they manage', async () => {
    const [a, b] = await Promise.all([world.tenant(), world.tenant()]);
    const admin = await world.signedIn('ADMIN', { organizationId: a.organizationId });
    const mine = await world.signedIn('NURSE', facilityOf(a));
    const theirs = await world.signedIn('NURSE', facilityOf(b));
    const platform = await world.signedIn('SUPER_ADMIN');
    const list = await ok(admin.browser.get('/security/sessions?pageSize=100'));
    expect(list.map((s: { user: { id: string } }) => s.user.id)).toEqual([mine.user.id]);
    const find = async (userId: string) =>
      (await world.prisma.userSession.findFirstOrThrow({ where: { userId } })).id;
    for (const userId of [theirs.user.id, platform.user.id]) {
      const sessionId = await find(userId);
      expect(await statusOf(admin.browser.post(`/security/sessions/${sessionId}/revoke`))).toBe(
        404,
      );
    }
    await ok(admin.browser.post(`/security/sessions/${await find(mine.user.id)}/revoke`));
    expect(await statusOf(mine.browser.get('/notifications/counts'))).toBe(401);
  });

  it('surfaces events in the tenant for another person to review', async () => {
    const [a, b] = await Promise.all([world.tenant(), world.tenant()]);
    const admin = await world.signedIn('ADMIN', { organizationId: a.organizationId });
    const nurse = await world.signedIn('NURSE', facilityOf(a));
    const other = await world.signedIn('ADMIN', { organizationId: b.organizationId });
    await nurse.browser.get('/access-reviews');
    const events = await ok(admin.browser.get('/security/events?pageSize=100'));
    const denied = events.find((e: { action: string }) => e.action === 'authorization.denied');
    expect(denied).toMatchObject({ outcome: 'DENIED', acknowledged: null });
    const path = `/security/events/${denied.id}/acknowledgement`;
    expect(await statusOf(other.browser.post(path, { note: 'x' }))).toBe(404);
    expect(
      (await ok(admin.browser.get('/security/overview'))).last24Hours.deniedRequests,
    ).toBeGreaterThan(0);
    await ok(admin.browser.post(path, { note: 'Expected: tried the wrong page' }));
    expect(await codeOf(admin.browser.post(path, { note: 'Again' }))).toBe('ALREADY_REVIEWED');
    const open = await ok(admin.browser.get('/security/events?pageSize=100'));
    expect(open.map((e: { id: string }) => e.id)).not.toContain(denied.id);
    const all = await ok(admin.browser.get('/security/events?state=all&pageSize=100'));
    expect(all.find((e: { id: string }) => e.id === denied.id).acknowledged.note).toContain(
      'Expected',
    );
    const filtered = await ok(admin.browser.get(`/audit-logs?actorId=${nurse.user.id}`));
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.every((e: { actor: { id: string } }) => e.actor.id === nurse.user.id)).toBe(
      true,
    );
    expect(await ok(other.browser.get(`/audit-logs?actorId=${nurse.user.id}`))).toHaveLength(0);
  });

  it('shows backup records without offering to run or restore them', async () => {
    const job = await world.prisma.backupJob.create({
      data: {
        fileName: `fictional-${randomUUID()}.dump`,
        status: 'SUCCEEDED',
        sizeBytes: 10n,
        finishedAt: new Date(),
      },
    });
    const { browser } = await world.signedIn('SUPER_ADMIN');
    const overview = await ok(browser.get('/security/backups'));
    expect(overview.ageHours).toBe(0);
    expect(overview.jobs.find((j: { id: string }) => j.id === job.id).sizeBytes).toBe(10);
    expect(await statusOf(browser.post('/security/backups'))).toBe(404);
  });
});
