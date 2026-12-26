import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { hasPermission, type Permission, ROLES } from '@carenest/permissions';
import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Browser, createTestApp, type Tenant, testEnv, World, ORIGIN } from './support.js';

let app: NestExpressApplication;
let world: World;
const id = '0b0f7d43-3f0e-4b8e-9d35-4a0f2f1b6a11';

// The test facilities use UTC.
const dayFromNow = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const today = dayFromNow(0);
const date = (value: string) => new Date(`${value}T00:00:00Z`);

beforeAll(async () => {
  app = await createTestApp(testEnv());
  world = new World(app);
});
afterAll(() => app.close());

const ok = async (call: PromiseLike<Response>, status = 200) => {
  const response = await call;
  expect(response.status, JSON.stringify(response.body.error)).toBe(status);
  return response.body.data;
};
const codeOf = async (call: PromiseLike<Response>) => (await call).body.error?.code;

const facilityOf = (t: Tenant) => ({
  organizationId: t.organizationId,
  facilityId: t.facilityId,
});

async function resident(tenant: Tenant, status = 'ACTIVE' as const) {
  return world.prisma.resident.create({
    data: {
      ...facilityOf(tenant),
      reference: `R-${randomUUID().slice(0, 12)}`,
      firstName: 'Fictional',
      lastName: `Person-${randomUUID().slice(0, 6)}`,
      dateOfBirth: date('1940-01-01'),
      status,
      admittedOn: date(dayFromNow(-30)),
      statusHistory: {
        create: {
          toStatus: status,
          reason: 'Fixture',
          effectiveOn: date(dayFromNow(-30)),
          changedById: randomUUID(),
        },
      },
    },
  });
}

async function team() {
  const tenant = await world.tenant();
  const [manager, carer, other, admin] = await Promise.all([
    world.signedIn('CARE_MANAGER', facilityOf(tenant)),
    world.signedIn('CAREGIVER', facilityOf(tenant)),
    world.signedIn('CAREGIVER', facilityOf(tenant)),
    world.signedIn('ADMIN', { organizationId: tenant.organizationId }),
  ]);
  const person = await resident(tenant);
  const assign = (residentId: string, userId: string) =>
    world.prisma.residentAssignment.create({
      data: { residentId, userId, careRole: 'CAREGIVER', assignedById: manager.user.id },
    });
  await assign(person.id, carer.user.id);
  return { tenant, manager, carer, other, admin, person, assign };
}

const activity = (extra: object = {}) => ({
  category: 'HYDRATION',
  title: 'Offer a drink',
  priority: 'IMPORTANT',
  times: ['00:00', '23:59'],
  weekdays: [1, 2, 3, 4, 5, 6, 7],
  ...extra,
});

const content = (version: number, extra: object = {}) => ({
  title: 'Everyday care',
  startsOn: today,
  reviewOn: dayFromNow(60),
  goals: [{ description: 'Stays hydrated' }],
  activities: [activity()],
  version,
  ...extra,
});

/** An approved plan, written by the care manager. */
async function activePlan(manager: Browser, residentId: string, extra: object = {}) {
  const { id: planId } = await ok(
    manager.post('/care/plans', {
      residentId,
      title: 'Everyday care',
      startsOn: today,
      reviewOn: dayFromNow(60),
    }),
    201,
  );
  const path = `/care/plans/${planId}`;
  await ok(manager.put(path, content(1, extra)));
  await ok(manager.post(`${path}/submit`, { version: 2 }));
  await ok(manager.post(`${path}/approve`, { version: 3 }));
  return ok(manager.get(path));
}

describe('second reviewer and resident photographs', () => {
  it('needs another person to approve a plan once the organization asks for it', async () => {
    const { tenant, manager, admin, person } = await team();
    await world.prisma.organizationSettings.create({
      data: {
        organizationId: tenant.organizationId,
        carePlanSecondReview: true,
        updatedById: admin.user.id,
      },
    });
    const { id } = await ok(
      manager.browser.post('/care/plans', {
        residentId: person.id,
        title: 'Everyday care',
        startsOn: today,
        reviewOn: dayFromNow(60),
      }),
      201,
    );
    const path = `/care/plans/${id}`;
    await ok(manager.browser.put(path, content(1)));
    await ok(manager.browser.post(`${path}/submit`, { version: 2 }));
    expect(await codeOf(manager.browser.post(`${path}/approve`, { version: 3 }))).toBe(
      'SECOND_REVIEWER',
    );
    const second = await world.signedIn('CARE_MANAGER', facilityOf(tenant));
    await ok(second.browser.post(`${path}/approve`, { version: 3 }));
  });

  it('keeps a photograph inside the resident’s own facility', async () => {
    const { tenant, manager, carer } = await team();
    const elsewhere = await team();
    const person = await resident(tenant);
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const upload = (browser: Browser, file: Buffer, name: string) =>
      request(app.getHttpServer())
        .post(`/api/v1/residents/${person.id}/photo`)
        .set({
          origin: ORIGIN,
          cookie: [...browser.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
          'x-csrf-token': browser.cookies.get('cn_csrf') ?? '',
        })
        .attach('file', file, name);
    const nurse = await world.signedIn('NURSE', facilityOf(tenant));
    const admin = await world.signedIn('ADMIN', { organizationId: tenant.organizationId });
    expect((await upload(admin.browser, Buffer.from('%PDF- x'), 'x.pdf')).body.error.code).toBe(
      'FILE_REFUSED',
    );
    expect((await upload(admin.browser, png, 'face.png')).status).toBe(201);
    expect((await nurse.browser.get(`/residents/${person.id}/photo`)).status).toBe(200);
    expect((await elsewhere.manager.browser.get(`/residents/${person.id}/photo`)).status).toBe(404);
    expect((await upload(carer.browser, png, 'face.png')).status).toBe(403);
    expect((await ok(manager.browser.get(`/residents/${person.id}`))).hasPhoto).toBe(true);
  });
});

const checklist = async (browser: Browser, query = '') =>
  ok(browser.get(`/care/checklist${query}`));

type Method = 'get' | 'post' | 'put' | 'patch';
const ROUTES: [Method, string, Permission[]][] = [
  ['get', '/care/residents', ['care_plans.read', 'daily_care.read', 'tasks.manage']],
  ['get', `/care/residents/${id}/assessments`, ['assessments.read']],
  ['post', `/care/residents/${id}/assessments`, ['assessments.create']],
  ['get', '/care/plans', ['care_plans.read']],
  ['get', `/care/plans/${id}`, ['care_plans.read']],
  ['post', '/care/plans', ['care_plans.create']],
  ['put', `/care/plans/${id}`, ['care_plans.update']],
  ['post', `/care/plans/${id}/submit`, ['care_plans.update']],
  ['post', `/care/plans/${id}/approve`, ['care_plans.review']],
  ['post', `/care/plans/${id}/return`, ['care_plans.review']],
  ['post', `/care/plans/${id}/reviews`, ['care_plans.review']],
  ['post', `/care/goals/${id}/progress`, ['care_plans.update', 'daily_care.create']],
  ['get', '/care/templates', ['care_plans.read']],
  ['post', '/care/templates', ['care_plans.create']],
  ['put', `/care/templates/${id}`, ['care_plans.create']],
  ['get', '/care/summary', ['care_plans.read', 'daily_care.read', 'tasks.read']],
  ['get', '/care/checklist', ['daily_care.read']],
  ['post', '/care/records', ['daily_care.create']],
  ['post', `/care/records/${id}/corrections`, ['daily_care.create', 'daily_care.review']],
  ['get', `/care/residents/${id}/records`, ['daily_care.read']],
  ['get', `/care/residents/${id}/observations`, ['observations.read']],
  ['post', `/care/residents/${id}/observations`, ['observations.create']],
  ['post', '/care/reports/export', ['reports.export']],
  ['get', '/care/tasks', ['tasks.read']],
  ['get', `/care/assignees?facilityId=${id}`, ['tasks.manage']],
  ['post', '/care/tasks', ['tasks.manage']],
  ['patch', `/care/tasks/${id}`, ['tasks.manage']],
  ['post', `/care/tasks/${id}/status`, ['tasks.update_assigned', 'tasks.manage']],
  ['get', '/care/handovers', ['daily_care.read']],
  ['post', '/care/handovers', ['daily_care.create', 'observations.create']],
  ['post', `/care/handovers/${id}/acknowledgement`, ['daily_care.read']],
];

describe('care authorization', () => {
  it.each(ROLES)('%s reaches only what its permissions allow', async (role) => {
    const tenant = await world.tenant();
    const { browser } = await world.signedIn(
      role,
      role === 'SUPER_ADMIN' ? {} : facilityOf(tenant),
    );
    for (const [method, path, permissions] of ROUTES) {
      const response = await browser.send(method, path);
      const allowed = permissions.some((permission) => hasPermission(role, permission));
      // Handovers also require access to resident records.
      const narrowed = path.startsWith('/care/handovers') && !hasPermission(role, 'residents.read');
      expect(response.status === 403, `${role} ${method} ${path}: ${response.status}`).toBe(
        !allowed || narrowed,
      );
    }
    // A report needs both reporting and care access.
    const report = await browser.get(`/care/reports?from=${today}&to=${today}`);
    expect(report.status === 403, role).toBe(
      !(hasPermission(role, 'reports.read') && hasPermission(role, 'care_plans.read')),
    );
  });
});

describe('care plans', () => {
  it('move through draft, approval and review, keeping every version', async () => {
    const { manager, person, tenant } = await team();
    const { browser } = manager;
    const template = await ok(
      browser.post('/care/templates', {
        name: `Template ${randomUUID().slice(0, 8)}`,
        activities: [activity()],
      }),
      201,
    );
    const create = {
      residentId: person.id,
      templateId: template.id,
      title: 'First plan',
      startsOn: today,
      reviewOn: dayFromNow(30),
    };
    const { id: planId } = await ok(browser.post('/care/plans', create), 201);
    const path = `/care/plans/${planId}`;
    expect((await ok(browser.get(path))).activities).toHaveLength(1);
    expect(await codeOf(browser.post('/care/plans', create))).toBe('PLAN_IN_PROGRESS');
    expect(await codeOf(browser.post(`${path}/submit`, { version: 1 }))).toBe('PLAN_INCOMPLETE');

    await ok(browser.put(path, content(1)));
    expect(await codeOf(browser.put(path, content(1)))).toBe('VERSION_CONFLICT');
    expect(await codeOf(browser.post(`${path}/approve`, { version: 2 }))).toBe(
      'INVALID_TRANSITION',
    );
    await ok(browser.post(`${path}/submit`, { version: 2 }));
    await ok(browser.post(`${path}/return`, { version: 3, note: 'Add detail' }));
    expect((await ok(browser.get(path))).returnNote).toBe('Add detail');
    await ok(browser.post(`${path}/submit`, { version: 4 }));
    await ok(browser.post(`${path}/approve`, { version: 5 }));

    // Approved content is fixed.
    expect(await codeOf(browser.put(path, content(6)))).toBe('INVALID_TRANSITION');
    const goal = (await ok(browser.get(path))).goals[0].id;
    await ok(
      browser.post(`/care/goals/${goal}/progress`, { rating: 'ON_TRACK', note: 'Going well' }),
      201,
    );

    const review = { version: 6, notes: 'Fictional review' };
    await ok(
      browser.post(`${path}/reviews`, {
        ...review,
        outcome: 'CONTINUE',
        nextReviewOn: dayFromNow(90),
      }),
      201,
    );
    const revised = await ok(
      browser.post(`${path}/reviews`, { ...review, version: 7, outcome: 'REVISE' }),
      201,
    );
    const next = `/care/plans/${revised.revisionId}`;
    const draft = await ok(browser.get(next));
    expect(draft).toMatchObject({ status: 'DRAFT', revision: 2 });
    expect(draft.activities).toHaveLength(1);
    // The old plan stays in force until the revision is approved.
    expect((await ok(browser.get(path))).status).toBe('ACTIVE');
    await ok(browser.post(`${next}/submit`, { version: 1 }));
    await ok(browser.post(`${next}/approve`, { version: 2 }));
    const old = await ok(browser.get(path));
    expect(old).toMatchObject({ status: 'SUPERSEDED', endedOn: today });
    expect(old.goals[0].progress).toHaveLength(1);
    expect(old.reviews).toHaveLength(2);
    expect(old.history.map((item: { revision: number }) => item.revision)).toEqual([2, 1]);

    const audit = await world.prisma.auditLog.findMany({
      where: { organizationId: tenant.organizationId },
    });
    expect(JSON.stringify(audit.map((a) => a.metadata))).not.toMatch(/Fictional review|Going well/);
  });

  it('take effect only for admitted residents, and close with the residency', async () => {
    const { manager, admin, carer, person, tenant } = await team();
    const pending = await resident(tenant, 'PENDING_ADMISSION' as never);
    const { id: planId } = await ok(
      manager.browser.post('/care/plans', {
        residentId: pending.id,
        title: 'Before arrival',
        startsOn: today,
        reviewOn: dayFromNow(30),
      }),
      201,
    );
    await ok(manager.browser.put(`/care/plans/${planId}`, content(1)));
    await ok(manager.browser.post(`/care/plans/${planId}/submit`, { version: 2 }));
    expect(
      await codeOf(manager.browser.post(`/care/plans/${planId}/approve`, { version: 3 })),
    ).toBe('NOT_ADMITTED');

    const plan = await activePlan(manager.browser, person.id);
    await ok(
      manager.browser.post('/care/tasks', {
        facilityId: tenant.facilityId,
        residentId: person.id,
        title: 'Fictional task',
        priority: 'ROUTINE',
        dueOn: today,
        recurrence: 'DAILY',
        assigneeId: carer.user.id,
      }),
      201,
    );
    await ok(
      admin.browser.post(`/residents/${person.id}/discharge`, {
        dischargedOn: today,
        destination: 'Home',
        reason: 'Fictional',
        version: 1,
      }),
      201,
    );
    expect((await ok(manager.browser.get(`/care/plans/${plan.id}`))).status).toBe('COMPLETED');
    const tasks = await ok(manager.browser.get('/care/tasks'));
    expect(tasks.map((t: { status: string }) => t.status)).toEqual(['CANCELLED']);
    expect(
      await codeOf(
        manager.browser.post(`/care/residents/${person.id}/observations`, {
          category: 'GENERAL',
          note: 'Late',
          concern: false,
        }),
      ),
    ).toBe('RESIDENCY_ENDED');
  });
});

describe('daily care', () => {
  const entry = (residentId: string, activityId: string, extra: object = {}) => ({
    residentId,
    activityId,
    dueTime: '00:00',
    careDate: today,
    outcome: 'DONE',
    amount: 150,
    ...extra,
  });

  it('records an offline draft once however often it is sent, and only if still allowed', async () => {
    const { tenant, carer, admin, person } = await team();
    const body = {
      residentId: person.id,
      careDate: today,
      category: 'WELLBEING',
      title: 'Sat together',
      outcome: 'DONE',
    };
    const key = { 'Idempotency-Key': randomUUID() };
    const first = await carer.browser.post('/care/records', body, key);
    const again = await carer.browser.post('/care/records', body, key);
    expect([first.status, again.status]).toEqual([201, 201]);
    expect(again.body.data.id).toBe(first.body.data.id);
    expect(await world.prisma.careRecord.count({ where: { residentId: person.id } })).toBe(1);
    expect(
      await codeOf(carer.browser.post('/care/records', { ...body, title: 'Other' }, key)),
    ).toBe('IDEMPOTENCY_MISMATCH');

    expect((await ok(carer.browser.get('/auth/me'))).offlineCare).toBe(false);
    await world.prisma.organizationSettings.create({
      data: {
        organizationId: tenant.organizationId,
        offlineCare: true,
        updatedById: admin.user.id,
      },
    });
    expect((await ok(carer.browser.get('/auth/me'))).offlineCare).toBe(true);

    // What was allowed when it was written is checked again when it arrives.
    await world.prisma.residentAssignment.deleteMany({ where: { userId: carer.user.id } });
    expect(
      (await carer.browser.post('/care/records', body, { 'Idempotency-Key': randomUUID() })).status,
    ).toBe(404);
  });

  it('records each scheduled slot once, and corrects without erasing', async () => {
    const { manager, carer, other, person, assign } = await team();
    await assign(person.id, other.user.id);
    const plan = await activePlan(manager.browser, person.id);
    const activityId = plan.activities[0].id;

    const before = await checklist(carer.browser);
    expect(before.open).toBe(true);
    expect(before.residents[0].slots.map((s: { dueTime: string }) => s.dueTime)).toEqual([
      '00:00',
      '23:59',
    ]);

    const body = entry(person.id, activityId);
    const results = await Promise.all([
      carer.browser.post('/care/records', body),
      other.browser.post('/care/records', body),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);

    expect(
      (await carer.browser.post('/care/records', { ...body, dueTime: '23:59', outcome: 'REFUSED' }))
        .status,
    ).toBe(400);
    expect(await codeOf(carer.browser.post('/care/records', { ...body, dueTime: '12:00' }))).toBe(
      'NOT_SCHEDULED',
    );
    expect(
      (await carer.browser.post('/care/records', { ...body, careDate: dayFromNow(1) })).status,
    ).toBe(400);
    expect(
      (await carer.browser.post('/care/records', { ...body, careDate: dayFromNow(-5) })).status,
    ).toBe(400);

    const made = results.find((r) => r.status === 201)!;
    const author = results[0] === made ? carer : other;
    const colleague = author === carer ? other : carer;
    const path = `/care/records/${made.body.data.id}/corrections`;
    const fix = { outcome: 'PARTLY_DONE', note: 'Only half', amount: 75 };
    expect((await colleague.browser.post(path, fix)).status).toBe(403);
    await ok(author.browser.post(path, fix), 201);
    expect(await codeOf(manager.browser.post(path, fix))).toBe('ALREADY_CORRECTED');

    const after = await checklist(carer.browser);
    const slot = after.residents[0].slots[0];
    expect(slot).toMatchObject({ state: 'PARTLY_DONE' });
    expect(slot.record).toMatchObject({ amount: 75, correction: true });
    expect(slot.record.earlier).toHaveLength(1);
    const history = await ok(carer.browser.get(`/care/residents/${person.id}/records`));
    expect(history).toHaveLength(1);

    await expect(
      world.prisma.careRecord.updateMany({ data: { note: 'rewritten' } }),
    ).rejects.toThrow();
    await expect(world.prisma.careRecord.deleteMany()).rejects.toThrow();
  });

  it('shows a caregiver only the people assigned to them', async () => {
    const { tenant, manager, carer, other, person } = await team();
    const unassigned = await resident(tenant);
    const plan = await activePlan(manager.browser, person.id);
    await activePlan(manager.browser, unassigned.id);

    const mine = await checklist(carer.browser);
    expect(mine.residents.map((r: { resident: { id: string } }) => r.resident.id)).toEqual([
      person.id,
    ]);
    expect((await checklist(other.browser)).residents).toEqual([]);
    for (const path of [
      `/care/checklist?residentId=${unassigned.id}`,
      `/care/residents/${unassigned.id}/records`,
      `/care/residents/${unassigned.id}/observations`,
    ]) {
      expect((await carer.browser.get(path)).status, path).toBe(404);
    }
    expect((await other.browser.get(`/care/plans/${plan.id}`)).status).toBe(404);
    expect(
      (await other.browser.post('/care/records', entry(person.id, plan.activities[0].id))).status,
    ).toBe(404);

    await ok(
      manager.browser.post('/care/handovers', {
        facilityId: tenant.facilityId,
        shiftDate: today,
        period: 'MORNING',
        summary: 'Quiet shift',
        items: [
          { residentId: person.id, note: 'Slept well', attention: false },
          { residentId: unassigned.id, note: 'Private note', attention: true },
        ],
      }),
      201,
    );
    const read = await ok(carer.browser.get('/care/handovers'));
    expect(read[0].items).toHaveLength(1);
    expect(JSON.stringify(read)).not.toContain('Private note');
    expect(read[0].acknowledged).toBe(false);
    const ack = `/care/handovers/${read[0].id}/acknowledgement`;
    await ok(carer.browser.post(ack));
    await ok(carer.browser.post(ack));
    expect((await ok(carer.browser.get('/care/handovers')))[0].acknowledgedBy).toHaveLength(1);

    // Another organization sees nothing at all.
    const stranger = await world.signedIn('CARE_MANAGER', facilityOf(await world.tenant()));
    expect((await stranger.browser.get(`/care/plans/${plan.id}`)).status).toBe(404);
    expect((await stranger.browser.post(ack)).status).toBe(404);
    expect(await ok(stranger.browser.get('/care/handovers'))).toEqual([]);
  });

  it('expects nothing while the resident is away', async () => {
    const { manager, admin, carer, person } = await team();
    await activePlan(manager.browser, person.id);
    await ok(
      admin.browser.post(`/residents/${person.id}/status`, {
        status: 'HOSPITALIZED',
        reason: 'Fictional',
        effectiveOn: today,
        version: 1,
      }),
      201,
    );
    const list = await checklist(carer.browser);
    expect(list.residents[0]).toMatchObject({ away: true, slots: [] });
  });

  it('reports what was done, refused and left without an entry', async () => {
    const { tenant, manager, carer, person } = await team();
    const plan = await activePlan(manager.browser, person.id);
    // The plan has applied for three past days.
    await world.prisma.carePlan.update({
      where: { id: plan.id },
      data: { activatedOn: date(dayFromNow(-3)) },
    });
    const at = (offset: number, dueTime: string, outcome: string, note?: string) =>
      ok(
        manager.browser.post('/care/records', {
          ...entry(person.id, plan.activities[0].id),
          careDate: dayFromNow(offset),
          dueTime,
          outcome,
          note,
        }),
        201,
      );
    await at(-2, '00:00', 'DONE');
    await at(-2, '23:59', 'REFUSED', 'Did not want it');
    const range = `from=${dayFromNow(-2)}&to=${dayFromNow(-1)}&facilityId=${tenant.facilityId}`;
    const report = await ok(manager.browser.get(`/care/reports?${range}`));
    expect(report.totals).toEqual({
      scheduled: 4,
      done: 1,
      partly: 0,
      refused: 1,
      notDone: 0,
      unrecorded: 2,
    });
    expect(report.byResident).toHaveLength(1);
    expect(report.exceptions).toHaveLength(3);
    const file = await ok(
      manager.browser.post('/care/reports/export', {
        from: dayFromNow(-2),
        to: dayFromNow(-1),
        facilityId: tenant.facilityId,
      }),
    );
    expect(file.csv).toContain('"4","1","0","1","0","2"');
    // A caregiver may not read reports.
    expect((await carer.browser.get(`/care/reports?${range}`)).status).toBe(403);
    expect((await manager.browser.get(`/care/reports?from=2026-01-01&to=2026-12-31`)).status).toBe(
      400,
    );
  });
});

describe('tasks', () => {
  it('reach the right person, recur, and are closed once', async () => {
    const { tenant, manager, carer, other, person } = await team();
    const task = {
      facilityId: tenant.facilityId,
      residentId: person.id,
      title: 'Check the frame',
      priority: 'ROUTINE',
      dueOn: dayFromNow(-10),
      recurrence: 'WEEKLY',
    };
    // A caregiver who does not look after the resident cannot be given the task.
    expect(
      (await manager.browser.post('/care/tasks', { ...task, assigneeId: other.user.id })).status,
    ).toBe(400);
    const options = await ok(
      manager.browser.get(
        `/care/assignees?facilityId=${tenant.facilityId}&residentId=${person.id}`,
      ),
    );
    expect(options.map((o: { id: string }) => o.id)).toContain(carer.user.id);
    expect(options.map((o: { id: string }) => o.id)).not.toContain(other.user.id);
    const made = await ok(
      manager.browser.post('/care/tasks', { ...task, assigneeId: carer.user.id }),
      201,
    );
    expect(await ok(other.browser.get('/care/tasks'))).toEqual([]);
    const mine = await ok(carer.browser.get('/care/tasks?overdue=true'));
    expect(mine[0]).toMatchObject({ overdue: true, title: 'Check the frame' });

    const path = `/care/tasks/${made.id}/status`;
    expect((await other.browser.post(path, { status: 'DONE', version: 1 })).status).toBe(404);
    expect(
      (await carer.browser.post(path, { status: 'CANCELLED', note: 'No', version: 1 })).status,
    ).toBe(403);
    await ok(carer.browser.post(path, { status: 'DONE', version: 1 }));
    expect(await codeOf(carer.browser.post(path, { status: 'DONE', version: 2 }))).toBe(
      'TASK_CLOSED',
    );
    const next = await ok(carer.browser.get('/care/tasks?status=OPEN'));
    expect(next).toHaveLength(1);
    expect(next[0].dueOn >= today).toBe(true);
  });
});

describe('assessments', () => {
  it('are permanent and limited to assessors', async () => {
    const { manager, carer, person } = await team();
    const body = {
      kind: 'INITIAL',
      assessedOn: today,
      mobility: 'SOME_HELP',
      personalCare: 'SOME_HELP',
      continence: 'INDEPENDENT',
      eating: 'INDEPENDENT',
      summary: 'Fictional assessment',
    };
    const path = `/care/residents/${person.id}/assessments`;
    await ok(manager.browser.post(path, body), 201);
    expect((await carer.browser.get(path)).status).toBe(403);
    expect(await ok(manager.browser.get(path))).toHaveLength(1);
    const due = async () => (await ok(manager.browser.get('/care/summary'))).plans.assessmentsDue;
    expect(await due()).toBe(0);
    // An older assessment that has passed its date no longer counts once a newer one exists.
    const older = { ...body, assessedOn: dayFromNow(-40), nextDueOn: dayFromNow(-10) };
    await ok(manager.browser.post(path, older), 201);
    expect(await due()).toBe(0);
    await ok(
      manager.browser.post(path, { ...older, assessedOn: today, nextDueOn: dayFromNow(1) }),
      201,
    );
    expect(await due()).toBe(0);
    await expect(world.prisma.careAssessment.deleteMany()).rejects.toThrow();
  });
});
