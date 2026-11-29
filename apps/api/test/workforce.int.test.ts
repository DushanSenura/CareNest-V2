// Every pay figure and rate here is invented for the test.
import type { NestExpressApplication } from '@nestjs/platform-express';
import { hasPermission, type Permission, ROLES } from '@carenest/permissions';
import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Browser, createTestApp, type Tenant, testEnv, World } from './support.js';

let app: NestExpressApplication;
let world: World;
const id = '0b0f7d43-3f0e-4b8e-9d35-4a0f2f1b6a11';

// The test facilities use UTC.
const dayFromNow = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const today = dayFromNow(0);
const date = (value: string) => new Date(`${value}T00:00:00Z`);
const monthOf = (offset: number) => {
  const now = new Date();
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
  return {
    periodFrom: first.toISOString().slice(0, 10),
    periodTo: last.toISOString().slice(0, 10),
  };
};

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
const statusOf = async (call: PromiseLike<Response>) => (await call).status;

const facilityOf = (t: Tenant) => ({
  organizationId: t.organizationId,
  facilityId: t.facilityId,
});

async function team() {
  const tenant = await world.tenant();
  const organization = { organizationId: tenant.organizationId };
  const place = facilityOf(tenant);
  const [hr, finance, admin, nurse, caregiver, branch] = await Promise.all([
    world.signedIn('HR_MANAGER', organization),
    world.signedIn('FINANCE_OFFICER', organization),
    world.signedIn('ADMIN', organization),
    world.signedIn('NURSE', place),
    world.signedIn('CAREGIVER', place),
    world.signedIn('BRANCH_MANAGER', { ...place, branchId: tenant.branchId }),
  ]);
  return { tenant, hr, finance, admin, nurse, caregiver, branch };
}
type Team = Awaited<ReturnType<typeof team>>;

/** An active employee created through the interface HR uses. */
async function employ(t: Team, userId: string, extra: object = {}) {
  const { id: employeeId } = await ok(
    t.hr.browser.post('/hr/employees', {
      userId,
      facilityId: t.tenant.facilityId,
      jobTitle: 'Fictional role',
      category: 'FULL_TIME',
      startedOn: '2020-01-01',
      ...extra,
    }),
    201,
  );
  const detail = await ok(t.hr.browser.get(`/hr/employees/${employeeId}`));
  for (const item of detail.private.checklist) {
    await ok(t.hr.browser.post(`/hr/checklist/${item.id}`, { done: true }));
  }
  await ok(
    t.hr.browser.post(`/hr/employees/${employeeId}/status`, {
      status: 'ACTIVE',
      reason: 'Fixture',
      version: 1,
    }),
  );
  return employeeId as string;
}

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
const CREDENTIALS: Permission[] = ['training.manage', 'certifications.manage'];
const SCHEDULES: Permission[] = ['schedule.read', 'schedule.manage', 'appointments.manage'];
const BOOKING: Permission[] = ['schedule.manage', 'appointments.manage'];
const ROUTES: [Method, string, Permission[]][] = [
  ['get', '/hr/options', ['staff.manage']],
  ['get', '/hr/employees', ['staff.read']],
  ['get', `/hr/employees/${id}`, ['staff.read']],
  ['post', '/hr/employees', ['staff.manage']],
  ['patch', `/hr/employees/${id}`, ['staff.manage']],
  ['post', `/hr/employees/${id}/status`, ['staff.manage']],
  ['post', `/hr/employees/${id}/offboarding`, ['staff.manage']],
  ['post', `/hr/employees/${id}/offboarding/completion`, ['staff.manage']],
  ['post', `/hr/employees/${id}/checklist`, ['staff.manage']],
  ['post', `/hr/checklist/${id}`, ['staff.manage']],
  ['post', `/hr/employees/${id}/contracts`, ['staff.manage']],
  ['get', '/hr/credentials', CREDENTIALS],
  ['post', '/hr/credentials', CREDENTIALS],
  ['patch', `/hr/credentials/${id}`, CREDENTIALS],
  ['get', `/hr/employees/${id}/documents`, ['staff_documents.manage']],
  ['post', `/hr/documents/${id}/archive`, ['staff_documents.manage']],
  ['get', `/hr/documents/${id}/download`, ['staff_documents.manage']],
  ['get', `/hr/employees/${id}/reviews`, ['staff.manage']],
  ['post', `/hr/employees/${id}/reviews`, ['staff.manage']],
  ['put', `/hr/reviews/${id}`, ['staff.manage']],
  ['post', `/hr/reviews/${id}/sharing`, ['staff.manage']],
  ['get', '/me/work', ['shifts.read_own']],
  ['post', '/me/clock-in', ['shifts.read_own']],
  ['post', '/me/clock-out', ['shifts.read_own']],
  ['post', '/me/leave', ['leave.request']],
  ['post', `/me/leave/${id}/cancellation`, ['leave.request']],
  ['post', `/me/reviews/${id}/acknowledgement`, ['shifts.read_own']],
  ['get', '/me/payslips', ['shifts.read_own', 'payroll.read']],
  ['get', `/me/payslips/${id}`, ['shifts.read_own', 'payroll.read']],
  ['get', '/hr/attendance', ['attendance.read', 'attendance.manage']],
  ['post', '/hr/attendance', ['attendance.manage']],
  ['post', `/hr/attendance/${id}/corrections`, ['attendance.manage']],
  ['get', '/hr/leave', ['leave.approve']],
  ['post', `/hr/leave/${id}/decision`, ['leave.approve']],
  ['post', `/hr/leave/${id}/cancellation`, ['leave.approve']],
  ['get', `/hr/employees/${id}/leave-balances`, ['leave.approve']],
  ['put', `/hr/employees/${id}/leave-balances`, ['leave.approve']],
  ['get', '/hr/summary', ['staff.read', 'attendance.read', 'leave.approve', 'payroll.read']],
  ['get', `/payroll/salaries/${id}`, ['payroll.read']],
  ['post', `/payroll/salaries/${id}`, ['payroll.prepare']],
  ['get', '/payroll/rules', ['payroll.read']],
  ['post', '/payroll/rules', ['payroll.prepare']],
  ['post', `/payroll/rules/${id}/approval`, ['payroll.approve']],
  ['post', `/payroll/rules/${id}/retirement`, ['payroll.approve']],
  ['get', '/payroll/runs', ['payroll.read']],
  ['get', `/payroll/runs/${id}`, ['payroll.read']],
  ['post', '/payroll/runs', ['payroll.prepare']],
  ['post', `/payroll/runs/${id}/calculation`, ['payroll.prepare']],
  ['put', `/payroll/lines/${id}`, ['payroll.prepare']],
  ['post', `/payroll/runs/${id}/submission`, ['payroll.prepare']],
  ['post', `/payroll/runs/${id}/approval`, ['payroll.approve']],
  ['post', `/payroll/runs/${id}/return`, ['payroll.approve']],
  ['post', `/payroll/runs/${id}/payment`, ['payroll.pay']],
  ['post', `/payroll/runs/${id}/cancellation`, ['payroll.prepare']],
  ['get', '/schedule/options', ['shifts.read_own', 'schedule.read', 'appointments.manage']],
  ['post', '/schedule/patterns', ['shifts.manage']],
  ['patch', `/schedule/patterns/${id}`, ['shifts.manage']],
  ['post', '/schedule/shifts', ['shifts.manage']],
  ['put', `/schedule/shifts/${id}`, ['shifts.manage']],
  ['post', `/schedule/shifts/${id}/cancellation`, ['shifts.manage']],
  ['get', '/schedule/availability', ['shifts.read_own']],
  ['post', '/schedule/availability', ['shifts.read_own']],
  ['delete', `/schedule/availability/${id}`, ['shifts.read_own']],
  ['get', '/schedule/swaps', ['shifts.read_own', 'shifts.manage']],
  ['post', '/schedule/swaps', ['shifts.read_own']],
  ['post', `/schedule/swaps/${id}/answer`, ['shifts.read_own']],
  ['post', `/schedule/swaps/${id}/decision`, ['shifts.manage']],
  ['post', `/schedule/swaps/${id}/withdrawal`, ['shifts.read_own']],
  ['get', '/appointments', SCHEDULES],
  ['get', `/appointments/${id}`, SCHEDULES],
  ['post', '/appointments', BOOKING],
  ['put', `/appointments/${id}`, BOOKING],
  ['post', `/appointments/${id}/closure`, BOOKING],
  ['get', '/reminders', ['shifts.read_own', 'schedule.read']],
  ['get', `/care/tasks/${id}`, ['tasks.read']],
  ['post', `/care/tasks/${id}/checklist`, ['tasks.update_assigned', 'tasks.manage']],
  ['post', `/care/task-items/${id}`, ['tasks.update_assigned', 'tasks.manage']],
  ['post', `/care/tasks/${id}/comments`, ['tasks.update_assigned', 'tasks.manage']],
  ['get', `/care/task-attachments/${id}/download`, ['tasks.read']],
];

describe('workforce and scheduling authorization', () => {
  it.each(ROLES)('%s reaches only what its permissions allow', async (role) => {
    const tenant = await world.tenant();
    const { browser } = await world.signedIn(
      role,
      role === 'SUPER_ADMIN' ? {} : facilityOf(tenant),
    );
    for (const [method, path, permissions] of ROUTES) {
      const response = await browser.send(method, path);
      const allowed = permissions.some((permission) => hasPermission(role, permission));
      expect(response.status === 403, `${role} ${method} ${path}: ${response.status}`).toBe(
        !allowed,
      );
    }
    const range = `from=${today}&to=${today}`;
    expect(await statusOf(browser.get(`/hr/reports?${range}`)), role).toBe(
      hasPermission(role, 'reports.read') && hasPermission(role, 'staff.read') ? 200 : 403,
    );
  });

  it('keeps employment records of other organizations and other places out of reach', async () => {
    const mine = await team();
    const other = await team();
    const employeeId = await employ(mine, mine.nurse.user.id);
    expect(await statusOf(other.hr.browser.get(`/hr/employees/${employeeId}`))).toBe(404);
    expect(await statusOf(other.finance.browser.get(`/payroll/salaries/${employeeId}`))).toBe(404);
    // A branch manager sees the directory of their own branch, without confidential fields.
    expect(await statusOf(mine.branch.browser.get(`/hr/employees/${employeeId}`))).toBe(404);
    const inBranch = await employ(mine, mine.caregiver.user.id, {
      branchId: mine.tenant.branchId,
      nationalId: 'FICTIONAL-ID',
    });
    const seen = await ok(mine.branch.browser.get(`/hr/employees/${inBranch}`));
    expect(seen.private).toBeNull();
    expect(JSON.stringify(seen)).not.toContain('FICTIONAL-ID');
  });
});

describe('employment', () => {
  it('onboards, restricts self-changes and offboards by ending access', async () => {
    const t = await team();
    const created = {
      userId: t.nurse.user.id,
      facilityId: t.tenant.facilityId,
      jobTitle: 'Nurse',
      category: 'FULL_TIME',
      startedOn: '2024-01-01',
    };
    const { id: employeeId } = await ok(t.hr.browser.post('/hr/employees', created), 201);
    expect(await codeOf(t.hr.browser.post('/hr/employees', created))).toBe('ALREADY_EMPLOYED');
    const path = `/hr/employees/${employeeId}`;
    expect(
      await codeOf(
        t.hr.browser.post(`${path}/status`, { status: 'ACTIVE', reason: 'x', version: 1 }),
      ),
    ).toBe('ONBOARDING_OPEN');

    const own = await ok(
      t.hr.browser.post('/hr/employees', { ...created, userId: t.hr.user.id }),
      201,
    );
    expect(
      await codeOf(
        t.hr.browser.post(`/hr/employees/${own.id}/status`, {
          status: 'ACTIVE',
          reason: 'x',
          version: 1,
        }),
      ),
    ).toBe('OWN_RECORD');

    const leaving = await ok(
      t.hr.browser.post(`${path}/offboarding`, {
        endedOn: today,
        reason: 'Fictional',
        version: 1,
      }),
    );
    expect(
      await codeOf(
        t.hr.browser.post(`${path}/offboarding/completion`, { version: leaving.version }),
      ),
    ).toBe('OFFBOARDING_OPEN');
    for (const item of leaving.private.checklist) {
      if (item.phase === 'OFFBOARDING') {
        await ok(t.hr.browser.post(`/hr/checklist/${item.id}`, { done: true }));
      }
    }
    const done = await ok(
      t.hr.browser.post(`${path}/offboarding/completion`, { version: leaving.version }),
    );
    expect(done.status).toBe('OFFBOARDED');
    // The account is suspended and its session no longer works.
    expect(await statusOf(t.nurse.browser.get('/me/work'))).toBe(401);
    await expect(world.prisma.employee.delete({ where: { id: employeeId } })).rejects.toThrow();
  });

  it('keeps shared reviews fixed and lets only the subject acknowledge them', async () => {
    const t = await team();
    const employeeId = await employ(t, t.nurse.user.id);
    const body = {
      periodFrom: '2026-01-01',
      periodTo: '2026-06-30',
      rating: 4,
      strengths: 'Fictional strengths',
      goals: 'Fictional goals',
    };
    const { id: reviewId } = await ok(
      t.hr.browser.post(`/hr/employees/${employeeId}/reviews`, body),
      201,
    );
    expect((await ok(t.nurse.browser.get('/me/work'))).reviews).toEqual([]);
    await ok(t.hr.browser.post(`/hr/reviews/${reviewId}/sharing`, { version: 1 }));
    expect(await codeOf(t.hr.browser.put(`/hr/reviews/${reviewId}`, { ...body, version: 2 }))).toBe(
      'REVIEW_SHARED',
    );
    expect(
      await statusOf(
        t.caregiver.browser.post(`/me/reviews/${reviewId}/acknowledgement`, { version: 2 }),
      ),
    ).toBe(404);
    await ok(
      t.nurse.browser.post(`/me/reviews/${reviewId}/acknowledgement`, {
        comment: 'Agreed',
        version: 2,
      }),
    );
    await expect(
      world.prisma.performanceReview.update({ where: { id: reviewId }, data: { rating: 1 } }),
    ).rejects.toThrow();
  });

  it('stores credentials and private documents', async () => {
    const t = await team();
    const employeeId = await employ(t, t.nurse.user.id);
    await ok(
      t.hr.browser.post('/hr/credentials', {
        employeeId,
        kind: 'CERTIFICATION',
        name: 'Fictional first aid',
        status: 'COMPLETED',
        completedOn: dayFromNow(-300),
        expiresOn: dayFromNow(20),
      }),
      201,
    );
    const [entry] = await ok(t.hr.browser.get('/hr/credentials?expiry=expiring'));
    expect(entry.expiry).toBe('EXPIRING');
    expect((await ok(t.hr.browser.get('/hr/summary'))).credentials.expiring).toBe(1);
    expect(await ok(t.hr.browser.get(`/hr/employees/${employeeId}/documents`))).toEqual([]);
    expect(await statusOf(t.admin.browser.get(`/hr/employees/${employeeId}/documents`))).toBe(403);
  });
});

describe('attendance and leave', () => {
  it('records one open entry, corrects without rewriting and refuses overlaps', async () => {
    const t = await team();
    const employeeId = await employ(t, t.nurse.user.id);
    expect(await codeOf(t.caregiver.browser.post('/me/clock-in', {}))).toBeDefined();
    const { id: entryId } = await ok(t.nurse.browser.post('/me/clock-in', {}), 201);
    expect(await codeOf(t.nurse.browser.post('/me/clock-in', {}))).toBe('ALREADY_CLOCKED_IN');
    await ok(t.nurse.browser.post('/me/clock-out'));
    expect(await codeOf(t.nurse.browser.post('/me/clock-out'))).toBe('NOT_CLOCKED_IN');

    const at = (hour: number) =>
      new Date(`${dayFromNow(-3)}T${String(hour).padStart(2, '0')}:00:00Z`).toISOString();
    const manual = {
      employeeId,
      workDate: dayFromNow(-3),
      clockIn: at(8),
      clockOut: at(16),
      note: 'Forgot to clock in',
    };
    const added = await ok(t.hr.browser.post('/hr/attendance', manual), 201);
    expect(await codeOf(t.hr.browser.post('/hr/attendance', manual))).toBe('ATTENDANCE_OVERLAP');
    const correction = {
      workDate: manual.workDate,
      clockIn: at(9),
      clockOut: at(16),
      note: 'Started later',
      voided: false,
    };
    await ok(t.hr.browser.post(`/hr/attendance/${added.id}/corrections`, correction), 201);
    expect(
      await codeOf(t.hr.browser.post(`/hr/attendance/${added.id}/corrections`, correction)),
    ).toBe('ALREADY_CORRECTED');
    const list = await ok(t.hr.browser.get(`/hr/attendance?employeeId=${employeeId}`));
    expect(list).toHaveLength(2);
    expect(list.find((row: { corrected: boolean }) => row.corrected).hours).toBe(7);
    await expect(
      world.prisma.attendanceEntry.update({
        where: { id: entryId },
        data: { clockIn: new Date() },
      }),
    ).rejects.toThrow();
  });

  it('enforces recorded balances and never lets people approve their own leave', async () => {
    const t = await team();
    const employeeId = await employ(t, t.nurse.user.id);
    // HR cannot activate their own record; a waiting one may still request leave.
    await ok(
      t.hr.browser.post('/hr/employees', {
        userId: t.hr.user.id,
        facilityId: t.tenant.facilityId,
        jobTitle: 'HR',
        category: 'FULL_TIME',
        startedOn: '2020-01-01',
      }),
      201,
    );
    const year = new Date().getUTCFullYear() + 1;
    await ok(
      t.hr.browser.put(`/hr/employees/${employeeId}/leave-balances`, {
        year,
        type: 'ANNUAL',
        entitledDays: 3,
      }),
    );
    const ask = (from: string, to: string, days: number) =>
      t.nurse.browser.post('/me/leave', { type: 'ANNUAL', startsOn: from, endsOn: to, days });
    const first = await ok(ask(`${year}-03-01`, `${year}-03-02`, 2), 201);
    expect(await codeOf(ask(`${year}-03-02`, `${year}-03-04`, 1))).toBe('LEAVE_OVERLAP');
    const second = await ok(ask(`${year}-04-01`, `${year}-04-02`, 2), 201);
    const decide = (leaveId: string) =>
      t.hr.browser.post(`/hr/leave/${leaveId}/decision`, { decision: 'APPROVED', version: 1 });
    await ok(decide(first.id));
    expect(await codeOf(decide(second.id))).toBe('LEAVE_BALANCE');
    const mine = await ok(
      t.hr.browser.post('/me/leave', {
        type: 'SICK',
        startsOn: `${year}-05-01`,
        endsOn: `${year}-05-01`,
        days: 1,
      }),
      201,
    );
    expect(await codeOf(decide(mine.id))).toBe('OWN_RECORD');
  });
});

describe('payroll', () => {
  it('calculates from approved rules and needs three different people', async () => {
    const t = await team();
    const employeeId = await employ(t, t.nurse.user.id);
    const period = monthOf(-1);
    await ok(
      t.hr.browser.post(`/payroll/salaries/${employeeId}`, {
        effectiveFrom: '2025-01-01',
        payType: 'MONTHLY',
        currency: 'LKR',
        basicAmount: 100000,
        overtimeRate: 500,
        components: [{ label: 'Meal allowance', kind: 'ALLOWANCE', amount: 5000 }],
      }),
      201,
    );
    const rate = {
      name: 'Fictional fund',
      kind: 'EMPLOYEE_DEDUCTION',
      method: 'PERCENT',
      base: 'BASIC',
      rate: 5,
      effectiveFrom: '2025-01-01',
      basis: 'Invented for the test',
    };
    const { id: ruleId } = await ok(t.hr.browser.post('/payroll/rules', rate), 201);
    await ok(
      t.hr.browser.post(`/hr/attendance`, {
        employeeId,
        workDate: period.periodFrom,
        clockIn: `${period.periodFrom}T08:00:00.000Z`,
        clockOut: `${period.periodFrom}T16:00:00.000Z`,
        note: 'Fixture',
      }),
      201,
    );
    const runBody = { label: 'Fictional month', currency: 'LKR', ...period };
    expect(
      await statusOf(
        t.hr.browser.post('/payroll/runs', { ...runBody, periodTo: period.periodFrom }),
      ),
    ).toBe(400);
    const { id: runId } = await ok(t.hr.browser.post('/payroll/runs', runBody), 201);
    expect(await codeOf(t.hr.browser.post('/payroll/runs', runBody))).toBe('PERIOD_OVERLAP');
    const path = `/payroll/runs/${runId}`;
    // A proposed rule changes nothing.
    let run = await ok(t.hr.browser.get(path));
    expect(run.lines[0]).toMatchObject({ gross: '105000.00', deductions: '0.00' });
    await ok(t.finance.browser.post(`/payroll/rules/${ruleId}/approval`));
    run = await ok(t.hr.browser.post(`${path}/calculation`, { version: run.version }));
    expect(run.lines[0]).toMatchObject({ deductions: '5000.00', net: '100000.00' });
    run = await ok(
      t.hr.browser.put(`/payroll/lines/${run.lines[0].id}`, {
        overtimeHours: 2,
        adjustments: [{ label: 'Bonus', kind: 'EARNING', amount: 1000, reason: 'Fictional' }],
        version: run.version,
      }),
    );
    expect(run.lines[0]).toMatchObject({ gross: '107000.00', net: '102000.00' });
    // Recalculating keeps what was entered by hand.
    run = await ok(t.hr.browser.post(`${path}/calculation`, { version: run.version }));
    expect(run.lines[0].gross).toBe('107000.00');
    const lineId = run.lines[0].id;
    expect(await statusOf(t.nurse.browser.get(`/me/payslips/${lineId}`))).toBe(404);

    run = await ok(t.hr.browser.post(`${path}/submission`, { version: run.version }));
    expect(await statusOf(t.hr.browser.post(`${path}/approval`, { version: run.version }))).toBe(
      403,
    );
    run = await ok(t.finance.browser.post(`${path}/approval`, { version: run.version }));
    expect(
      await statusOf(
        t.finance.browser.post(`${path}/payment`, {
          paymentReference: 'x',
          version: run.version,
        }),
      ),
    ).toBe(403);
    run = await ok(
      t.admin.browser.post(`${path}/payment`, {
        paymentReference: 'FICTIONAL-1',
        version: run.version,
      }),
    );
    expect(run.status).toBe('PAID');

    const slip = await ok(t.nurse.browser.get(`/me/payslips/${lineId}`));
    expect(slip).toMatchObject({ net: '102000.00', status: 'PAID' });
    expect(await statusOf(t.caregiver.browser.get(`/me/payslips/${lineId}`))).toBe(404);
    await expect(
      world.prisma.payrollLine.update({ where: { id: lineId }, data: { net: '1' } }),
    ).rejects.toThrow();
    await expect(
      world.prisma.payrollRun.update({
        where: { id: runId },
        data: { paidById: run && t.finance.user.id },
      }),
    ).rejects.toThrow();
    const trail = await world.prisma.auditLog.findMany({
      where: { organizationId: t.tenant.organizationId, category: 'PAYROLL' },
    });
    expect(JSON.stringify(trail.map((row) => row.metadata))).not.toContain('100000');
  });
});

describe('shifts', () => {
  const roster = (t: Team, userIds: string[], extra: object = {}) => ({
    facilityId: t.tenant.facilityId,
    startTime: '08:00',
    endTime: '16:00',
    from: dayFromNow(2),
    until: dayFromNow(2),
    weekdays: [1, 2, 3, 4, 5, 6, 7],
    userIds,
    ...extra,
  });

  it('refuses clashes, leave and unavailability and reports coverage', async () => {
    const t = await team();
    const nurse = t.nurse.user.id;
    const { id: patternId } = await ok(
      t.admin.browser.post('/schedule/patterns', {
        facilityId: t.tenant.facilityId,
        name: 'Morning',
        kind: 'MORNING',
        startTime: '08:00',
        endTime: '16:00',
        requiredStaff: 2,
      }),
      201,
    );
    const first = await ok(
      t.admin.browser.post('/schedule/shifts', roster(t, [nurse], { patternId })),
      201,
    );
    expect(first).toEqual({ created: 1, skipped: [] });
    const again = await ok(
      t.admin.browser.post(
        '/schedule/shifts',
        roster(t, [nurse], { startTime: '15:00', endTime: '23:00' }),
      ),
      201,
    );
    expect(again.created).toBe(0);
    await ok(
      t.caregiver.browser.post('/schedule/availability', {
        kind: 'UNAVAILABLE',
        startsOn: dayFromNow(2),
        endsOn: dayFromNow(2),
      }),
      201,
    );
    const caregiver = roster(t, [t.caregiver.user.id], { patternId });
    expect((await ok(t.admin.browser.post('/schedule/shifts', caregiver), 201)).created).toBe(0);

    const range = `from=${dayFromNow(2)}&to=${dayFromNow(2)}`;
    const view = await ok(t.admin.browser.get(`/schedule/shifts?${range}`));
    expect(view.coverage).toMatchObject([{ assigned: 1, required: 2 }]);
    // Without roster rights a person sees only their own shifts.
    expect((await ok(t.caregiver.browser.get(`/schedule/shifts?${range}`))).shifts).toEqual([]);
    expect(
      (
        await ok(
          t.admin.browser.post('/schedule/shifts', { ...caregiver, overrideAvailability: true }),
          201,
        )
      ).created,
    ).toBe(1);
    await expect(
      world.prisma.shift.updateMany({
        where: { userId: t.caregiver.user.id },
        data: { userId: nurse },
      }),
    ).rejects.toThrow();
  });

  it('swaps only with the colleague’s agreement and a third person’s approval', async () => {
    const t = await team();
    await ok(t.admin.browser.post('/schedule/shifts', roster(t, [t.nurse.user.id])), 201);
    const range = `from=${dayFromNow(2)}&to=${dayFromNow(2)}`;
    const [shift] = (await ok(t.nurse.browser.get(`/schedule/shifts?${range}`))).shifts;
    const { id: swapId } = await ok(
      t.nurse.browser.post('/schedule/swaps', {
        shiftId: shift.id,
        toUserId: t.caregiver.user.id,
      }),
      201,
    );
    const decide = () =>
      t.admin.browser.post(`/schedule/swaps/${swapId}/decision`, { approve: true });
    expect(await codeOf(decide())).toBe('SWAP_CLOSED');
    await ok(t.caregiver.browser.post(`/schedule/swaps/${swapId}/answer`, { accept: true }));
    await ok(decide());
    const [moved] = (await ok(t.caregiver.browser.get(`/schedule/shifts?${range}`))).shifts;
    expect(moved.user.id).toBe(t.caregiver.user.id);
  });
});

async function resident(tenant: Tenant) {
  return world.prisma.resident.create({
    data: {
      ...facilityOf(tenant),
      reference: `R-${randomUUID().slice(0, 12)}`,
      firstName: 'Fictional',
      lastName: `Person-${randomUUID().slice(0, 6)}`,
      dateOfBirth: date('1940-01-01'),
      status: 'ACTIVE',
      admittedOn: date(dayFromNow(-30)),
    },
  });
}

describe('appointments and calendar', () => {
  it('prevents double booking, hides notes and exports without names', async () => {
    const t = await team();
    const person = await resident(t.tenant);
    const reception: { browser: Browser } = await world.signedIn(
      'RECEPTIONIST',
      facilityOf(t.tenant),
    );
    const body = {
      facilityId: t.tenant.facilityId,
      residentId: person.id,
      category: 'MEDICAL',
      title: 'Fictional check-up',
      notes: 'Private clinical note',
      date: dayFromNow(3),
      startTime: '10:00',
      endTime: '10:30',
      attendeeIds: [t.nurse.user.id],
      transportRequired: true,
      remindMinutes: 10_080,
    };
    const { id: appointmentId } = await ok(t.nurse.browser.post('/appointments', body), 201);
    expect(
      await codeOf(
        t.nurse.browser.post('/appointments', { ...body, startTime: '10:15', endTime: '11:00' }),
      ),
    ).toBe('RESIDENT_BUSY');
    const meeting = {
      ...body,
      residentId: null,
      category: 'STAFF_MEETING',
      title: 'Meeting',
    };
    expect(await codeOf(t.nurse.browser.post('/appointments', meeting))).toBe('ATTENDEE_BUSY');

    const path = `/appointments/${appointmentId}`;
    expect((await ok(reception.browser.get(path))).notes).toBeNull();
    expect((await ok(t.nurse.browser.get(path))).notes).toBe('Private clinical note');
    // HR reads schedules but not resident records.
    expect(await statusOf(t.hr.browser.get(path))).toBe(404);

    const { attendeeIds, facilityId, residentId, ...rest } = body;
    expect([facilityId, residentId]).toEqual([t.tenant.facilityId, person.id]);
    const move = { ...rest, attendeeIds, startTime: '14:00', endTime: '14:30', version: 1 };
    expect(await statusOf(t.nurse.browser.put(path, move))).toBe(400);
    const moved = await ok(t.nurse.browser.put(path, { ...move, reason: 'Doctor delayed' }));
    expect(moved.events.at(-1)).toMatchObject({ kind: 'RESCHEDULED' });
    expect(
      await codeOf(
        t.nurse.browser.post(`${path}/closure`, { status: 'COMPLETED', note: 'x', version: 2 }),
      ),
    ).toBe('NOT_STARTED');

    const reminders = await ok(t.nurse.browser.get('/reminders'));
    expect(reminders.map((item: { id: string }) => item.id)).toContain(appointmentId);
    const range = { from: dayFromNow(0), to: dayFromNow(10) };
    const events = await ok(t.nurse.browser.get(`/calendar?from=${range.from}&to=${range.to}`));
    expect(events[0]).toMatchObject({ source: 'APPOINTMENT', startTime: '14:00' });
    const file = await ok(t.nurse.browser.post('/calendar/export', range));
    expect(file.ics).toContain('SUMMARY:CareNest: Appointment');
    expect(file.ics).not.toContain(person.lastName);
    expect(file.ics).not.toContain('check-up');

    await ok(
      t.admin.browser.post(`/residents/${person.id}/discharge`, {
        dischargedOn: today,
        destination: 'Home',
        reason: 'Fictional',
        version: 1,
      }),
      201,
    );
    expect((await ok(t.nurse.browser.get(path))).status).toBe('CANCELLED');
  });
});

describe('team tasks', () => {
  it('reach a department, keep history and lock once closed', async () => {
    const t = await team();
    const department = await world.prisma.department.create({
      data: { ...facilityOf(t.tenant), code: 'TEAM', name: 'Fictional team' },
    });
    await employ(t, t.caregiver.user.id, { departmentId: department.id });
    const { id: taskId } = await ok(
      t.admin.browser.post('/care/tasks', {
        facilityId: t.tenant.facilityId,
        departmentId: department.id,
        title: 'Restock linen',
        priority: 'ROUTINE',
        dueOn: today,
        recurrence: 'NONE',
      }),
      201,
    );
    const path = `/care/tasks/${taskId}`;
    expect(await statusOf(t.nurse.browser.get(path))).toBe(404);
    const withItem = await ok(
      t.caregiver.browser.post(`${path}/checklist`, { label: 'Count sheets' }),
      201,
    );
    await ok(
      t.caregiver.browser.post(`/care/task-items/${withItem.checklist[0].id}`, { done: true }),
    );
    await ok(t.caregiver.browser.post(`${path}/comments`, { body: 'Started' }), 201);
    await ok(t.caregiver.browser.post(`${path}/status`, { status: 'DONE', version: 1 }));
    expect(await codeOf(t.caregiver.browser.post(`${path}/checklist`, { label: 'Late' }))).toBe(
      'TASK_CLOSED',
    );
    const detail = await ok(t.caregiver.browser.get(path));
    expect(detail.history.map((item: { kind: string }) => item.kind)).toEqual([
      'CREATED',
      'CHECKLIST_CHANGED',
      'CHECKLIST_CHANGED',
      'COMMENTED',
      'STATUS_CHANGED',
    ]);
    await expect(world.prisma.taskComment.deleteMany()).rejects.toThrow();
  });
});
