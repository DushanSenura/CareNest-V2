import type { NestExpressApplication } from '@nestjs/platform-express';
import { hasPermission, type Permission, ROLES } from '@carenest/permissions';
import { ALERT_KINDS } from '@carenest/validation';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ALERT_READERS, AlertsService } from '../src/modules/alerts/alerts.service.js';
import { FINDERS } from '../src/modules/alerts/sources.js';
import { Browser, createTestApp, type Tenant, testEnv, World } from './support.js';

let app: NestExpressApplication;
let world: World;
let alerts: AlertsService;
const id = '0b0f7d43-3f0e-4b8e-9d35-4a0f2f1b6a11';

// The test facilities use UTC.
const dayFromNow = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const date = (value: string) => new Date(`${value}T00:00:00Z`);

beforeAll(async () => {
  app = await createTestApp(testEnv());
  world = new World(app);
  alerts = app.get(AlertsService);
});
afterAll(() => app.close());

const ok = async (call: PromiseLike<Response>) => {
  const response = await call;
  expect(response.status, JSON.stringify(response.body.error)).toBeLessThan(300);
  return response.body.data;
};
const codeOf = async (call: PromiseLike<Response>) => (await call).body.error?.code;

const facilityOf = (t: Tenant) => ({
  organizationId: t.organizationId,
  facilityId: t.facilityId,
});

async function team() {
  const tenant = await world.tenant();
  const place = facilityOf(tenant);
  const [admin, nurse, doctor] = await Promise.all([
    world.signedIn('ADMIN', { organizationId: tenant.organizationId }),
    world.signedIn('NURSE', place),
    world.signedIn('DOCTOR', place),
  ]);
  return { tenant, admin, nurse, doctor };
}

const task = (tenant: Tenant, createdById: string, daysAgo: number) =>
  world.prisma.careTask.create({
    data: {
      ...facilityOf(tenant),
      title: 'Fictional round',
      dueOn: date(dayFromNow(-daysAgo)),
      createdById,
    },
  });

const rule = (threshold: number, escalateAfterMinutes: number | null, version = 0) => ({
  enabled: true,
  threshold,
  escalateAfterMinutes,
  version,
});

describe('alert authorization', () => {
  type Method = 'get' | 'post' | 'put';
  const ROUTES: [Method, string, Permission[]][] = [
    ['get', '/alerts', ALERT_READERS],
    ['post', `/alerts/${id}/acknowledgement`, ALERT_READERS],
    ['get', '/alerts/rules', ['facilities.manage', 'clinical_thresholds.approve']],
    ['put', '/alerts/rules/LOW_STOCK', ['facilities.manage']],
    ['post', '/alerts/rules/INCIDENT/approval', ['clinical_thresholds.approve']],
  ];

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
      // Alerts belong to an organization, which the platform operator has none of.
      if (role === 'SUPER_ADMIN') {
        expect(response.status, `${method} ${path}`).toBeGreaterThanOrEqual(400);
        expect(response.status, `${method} ${path}`).toBeLessThan(500);
      } else if (permissions.some((permission) => hasPermission(role, permission))) {
        expect(response.body.error?.code, `${method} ${path}`).not.toBe('FORBIDDEN');
        expect(response.status, `${method} ${path}`).not.toBe(500);
      } else {
        expect(response.body.error?.code, `${method} ${path}`).toBe('FORBIDDEN');
      }
    }
  });
});

describe('alerts', () => {
  it('raises nothing clinical until someone qualified approves the rule', async () => {
    const t = await team();
    const late = await task(t.tenant, t.nurse.user.id, 2);
    const list = () => ok(t.nurse.browser.get('/alerts'));

    const initial = await ok(t.admin.browser.get('/alerts/rules'));
    expect(initial).toHaveLength(ALERT_KINDS.length);
    expect(initial.filter((r: { enabled: boolean }) => r.enabled)).toHaveLength(0);

    await ok(t.admin.browser.put('/alerts/rules/CARE_TASK_OVERDUE', rule(30, 60)));
    await alerts.scan();
    expect(await list()).toHaveLength(0);
    // Setting a rule and approving it are different people's work.
    expect(
      await codeOf(
        t.admin.browser.post('/alerts/rules/CARE_TASK_OVERDUE/approval', { version: 1 }),
      ),
    ).toBe('FORBIDDEN');
    await ok(t.doctor.browser.post('/alerts/rules/CARE_TASK_OVERDUE/approval', { version: 1 }));

    await alerts.scan();
    await alerts.scan();
    const raised = await list();
    expect(raised).toHaveLength(1);
    expect(raised[0]).toMatchObject({ state: 'OPEN', path: `tasks/${late.id}` });
    // The notice names neither the task nor anyone it is about.
    const notices = await world.prisma.notification.findMany({
      where: { userId: t.nurse.user.id, category: 'ALERT' },
    });
    expect(notices).toHaveLength(1);
    expect(notices[0]!.title).toBe('Overdue care task');

    // Unacknowledged, it reaches the more senior audience once.
    expect(await ok(t.doctor.browser.get('/alerts'))).toHaveLength(0);
    const later = new Date(Date.now() + 2 * 3_600_000);
    await alerts.scan(later);
    await alerts.scan(later);
    expect(await ok(t.doctor.browser.get('/alerts'))).toHaveLength(1);
    expect(
      await world.prisma.notification.count({
        where: { userId: t.doctor.user.id, category: 'ALERT' },
      }),
    ).toBe(1);

    const outsider = await team();
    expect(await ok(outsider.nurse.browser.get('/alerts'))).toHaveLength(0);
    const path = `/alerts/${raised[0].id}/acknowledgement`;
    expect((await outsider.nurse.browser.post(path)).status).toBe(404);
    await ok(t.nurse.browser.post(path));
    expect(await codeOf(t.nurse.browser.post(path))).toBe('ALREADY_HANDLED');
    expect(
      await world.prisma.auditLog.count({
        where: { actorId: t.nurse.user.id, action: 'alert.acknowledged' },
      }),
    ).toBe(1);

    // It stays until the work is done, then resolves by itself.
    await alerts.scan();
    expect(await list()).toHaveLength(1);
    await world.prisma.careTask.update({ where: { id: late.id }, data: { status: 'DONE' } });
    await alerts.scan();
    expect(await list()).toHaveLength(0);
    expect(await ok(t.nurse.browser.get('/alerts?state=RESOLVED'))).toHaveLength(1);
  });

  it('withdraws approval when a clinical rule changes', async () => {
    const t = await team();
    await task(t.tenant, t.nurse.user.id, 2);
    await ok(t.admin.browser.put('/alerts/rules/CARE_TASK_OVERDUE', rule(30, null)));
    await ok(t.doctor.browser.post('/alerts/rules/CARE_TASK_OVERDUE/approval', { version: 1 }));
    await alerts.scan();
    expect(await ok(t.nurse.browser.get('/alerts'))).toHaveLength(1);

    expect(
      await codeOf(t.admin.browser.put('/alerts/rules/CARE_TASK_OVERDUE', rule(60, null, 1))),
    ).toBe('VERSION_CONFLICT');
    await ok(t.admin.browser.put('/alerts/rules/CARE_TASK_OVERDUE', rule(60, null, 2)));
    const rules = await ok(t.doctor.browser.get('/alerts/rules'));
    expect(rules.find((r: { kind: string }) => r.kind === 'CARE_TASK_OVERDUE')).toMatchObject({
      active: false,
      approvedBy: null,
      mayApprove: true,
    });
    expect(await ok(t.nurse.browser.get('/alerts'))).toHaveLength(0);
  });

  it('runs an operational rule as soon as it is on', async () => {
    const t = await team();
    const medication = await world.prisma.medication.create({
      data: {
        organizationId: t.tenant.organizationId,
        name: 'Fictionol',
        strength: '10 mg',
        form: 'TABLET',
        unit: 'tablet',
      },
    });
    await world.prisma.medicationBatch.create({
      data: {
        ...facilityOf(t.tenant),
        medicationId: medication.id,
        batchNumber: 'B-1',
        expiresOn: date(dayFromNow(10)),
        quantity: 5,
        movements: {
          create: { kind: 'RECEIVED', quantity: 5, balanceAfter: 5, userId: t.admin.user.id },
        },
      },
    });
    await ok(t.admin.browser.put('/alerts/rules/MEDICATION_EXPIRY', rule(30, null)));
    await alerts.scan();
    const holder = await world.signedIn('PHARMACIST', facilityOf(t.tenant));
    expect(await ok(holder.browser.get('/alerts'))).toEqual([
      expect.objectContaining({ kind: 'MEDICATION_EXPIRY', path: 'medication-stock' }),
    ]);
    // Without the permission for that kind, it is not listed.
    const caregiver = await world.signedIn('CAREGIVER', facilityOf(t.tenant));
    expect(await ok(caregiver.browser.get('/alerts'))).toHaveLength(0);
  });

  it('can look for every kind', async () => {
    const t = await team();
    const context = {
      prisma: world.prisma,
      organizationId: t.tenant.organizationId,
      zones: new Map([[t.tenant.facilityId, 'UTC']]),
      now: new Date(),
      threshold: 60,
    };
    for (const kind of ALERT_KINDS) {
      await expect(FINDERS[kind](context), kind).resolves.toEqual([]);
    }
  });
});
