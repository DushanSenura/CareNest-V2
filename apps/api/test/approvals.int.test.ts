import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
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
  await app.close();
});

async function ok(call: Promise<Response>, status = 200) {
  const response = await call;
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  return response.body.data;
}

async function refused(call: Promise<Response>, status: number, code?: string) {
  const response = await call;
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  if (code) expect(response.body.error.code).toBe(code);
}

/** An organization with one administrator, and as many more as asked for. */
async function company(administrators = 2) {
  const tenant = await world.tenant();
  const scope = { organizationId: tenant.organizationId };
  const first = await world.signedIn('ADMIN', scope);
  const second = administrators > 1 ? await world.signedIn('ADMIN', scope) : first;
  return { tenant, first, second };
}

const account = (organizationId: string, role = 'FINANCE_OFFICER') => ({
  email: `${randomUUID()}@example.test`,
  firstName: 'Fictional',
  lastName: 'Person',
  role,
  organizationId,
});

const decide = (id: string) => `/role-approvals/${id}/decision`;
const approve = { decision: 'APPROVE' };

describe('second-person approval of privileged roles', () => {
  it('applies at once, and says so, when there is nobody else to ask', async () => {
    const t = await company(1);
    const body = account(t.tenant.organizationId);
    const created = await ok(t.first.browser.post('/users', body), 201);
    expect(created.temporaryPassword).toBeTruthy();
    const event = await world.prisma.auditLog.findFirst({
      where: { action: 'account.created', resourceId: created.user.id },
    });
    expect(event).toMatchObject({
      severity: 'CRITICAL',
      metadata: { secondApproval: 'no_other_approver' },
    });
  });

  it('creates no account until another administrator approves it', async () => {
    const t = await company();
    const body = account(t.tenant.organizationId);
    const asked = await ok(t.first.browser.post('/users', body), 201);
    expect(asked.temporaryPassword).toBeUndefined();
    expect(asked.pendingApproval).toMatchObject({ status: 'PENDING', canDecide: false });
    expect(await world.prisma.user.count({ where: { email: body.email } })).toBe(0);
    await refused(t.first.browser.post('/users', body), 409, 'APPROVAL_PENDING');

    const { id } = asked.pendingApproval;
    await refused(t.first.browser.post(decide(id), approve), 403, 'SECOND_PERSON_REQUIRED');
    const [listed] = await ok(t.second.browser.get('/role-approvals?status=PENDING'));
    expect(listed).toMatchObject({ id, canDecide: true, role: 'FINANCE_OFFICER' });

    const done = await ok(t.second.browser.post(decide(id), approve));
    expect(done).toMatchObject({ status: 'APPROVED' });
    const user = await world.prisma.user.findUniqueOrThrow({
      where: { email: body.email },
      include: { assignments: true },
    });
    expect(user.assignments.map((item) => item.roleKey)).toEqual(['FINANCE_OFFICER']);
    await refused(t.second.browser.post(decide(id), approve), 409, 'ALREADY_DECIDED');
  });

  it('holds back an added role, and drops it when rejected or withdrawn', async () => {
    const t = await company();
    const nurse = await world.user('NURSE', t.tenant);
    const add = (version: number) => ({
      role: 'HR_MANAGER',
      organizationId: t.tenant.organizationId,
      version,
    });
    const roles = async () =>
      (await world.prisma.userRole.findMany({ where: { userId: nurse.id } })).map(
        (item) => item.roleKey,
      );

    const first = await ok(t.first.browser.post(`/users/${nurse.id}/roles`, add(1)), 201);
    expect(first.pendingApproval).toMatchObject({ kind: 'ADD_ROLE', status: 'PENDING' });
    expect(await roles()).toEqual(['NURSE']);
    const reject = decide(first.pendingApproval.id);
    await refused(t.second.browser.post(reject, { decision: 'REJECT' }), 400);
    await ok(t.second.browser.post(reject, { decision: 'REJECT', note: 'Not agreed' }));

    const again = await ok(t.first.browser.post(`/users/${nurse.id}/roles`, add(1)), 201);
    const withdraw = `/role-approvals/${again.pendingApproval.id}/cancellation`;
    await refused(t.second.browser.post(withdraw), 403, 'NOT_YOUR_REQUEST');
    await ok(t.first.browser.post(withdraw));
    expect(await roles()).toEqual(['NURSE']);
  });

  it('refuses to carry out a request the account has moved on from', async () => {
    const t = await company();
    const nurse = await world.user('NURSE', t.tenant);
    const asked = await ok(
      t.first.browser.put(`/users/${nurse.id}/role`, {
        role: 'FACILITY_MANAGER',
        organizationId: t.tenant.organizationId,
        facilityId: t.tenant.facilityId,
        version: 1,
      }),
    );
    await ok(t.first.browser.patch(`/users/${nurse.id}`, { firstName: 'Changed', version: 1 }));
    await refused(
      t.second.browser.post(decide(asked.pendingApproval.id), approve),
      409,
      'REQUEST_OUT_OF_DATE',
    );
    const still = await world.prisma.roleApproval.findUniqueOrThrow({
      where: { id: asked.pendingApproval.id },
    });
    expect(still.status).toBe('PENDING');
  });

  it('carries out only one of two requests that conflict, however they are approved', async () => {
    const t = await company();
    const nurse = await world.user('NURSE', t.tenant);
    const ids: string[] = [];
    for (const role of ['HR_MANAGER', 'FINANCE_OFFICER']) {
      const asked = await ok(
        t.first.browser.post(`/users/${nurse.id}/roles`, {
          role,
          organizationId: t.tenant.organizationId,
          version: 1,
        }),
        201,
      );
      ids.push(asked.pendingApproval.id);
    }
    const results = await Promise.all(ids.map((id) => t.second.browser.post(decide(id), approve)));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await world.prisma.userRole.count({ where: { userId: nurse.id } })).toBe(2);
  });

  it('keeps requests from other organizations out of sight and reach', async () => {
    const t = await company();
    const other = await company();
    const asked = await ok(t.first.browser.post('/users', account(t.tenant.organizationId)), 201);
    expect(await ok(other.first.browser.get('/role-approvals'))).toEqual([]);
    await refused(other.first.browser.post(decide(asked.pendingApproval.id), approve), 404);
  });

  it('refuses a role that would let one person both prepare and approve pay', async () => {
    const t = await company(1);
    const nurse = await world.user('NURSE', t.tenant);
    await world.prisma.accessOverride.create({
      data: {
        organizationId: t.tenant.organizationId,
        subject: 'USER',
        userId: nurse.id,
        permissionKey: 'payroll.approve',
        effect: 'GRANT',
        reason: 'Fictional',
        createdById: t.first.user.id,
      },
    });
    const role = { role: 'HR_MANAGER', organizationId: t.tenant.organizationId, version: 1 };
    await refused(
      t.first.browser.post(`/users/${nurse.id}/roles`, role),
      409,
      'INCOMPATIBLE_PERMISSIONS',
    );
    await refused(
      t.first.browser.put(`/users/${nurse.id}/role`, role),
      409,
      'INCOMPATIBLE_PERMISSIONS',
    );
  });
});

describe('archiving organizations and facilities', () => {
  const reason = 'The fictional house has closed';

  async function resident(t: { organizationId: string; facilityId: string }, status = 'ACTIVE') {
    return world.prisma.resident.create({
      data: {
        organizationId: t.organizationId,
        facilityId: t.facilityId,
        reference: randomUUID().slice(0, 12),
        firstName: 'Fictional',
        lastName: 'Resident',
        dateOfBirth: new Date('1940-01-01'),
        gender: 'FEMALE',
        status: status as 'ACTIVE',
      },
    });
  }

  it('is refused while anyone is in care, then closes access until restored', async () => {
    const t = await company(1);
    const manager = await world.signedIn('FACILITY_MANAGER', {
      organizationId: t.tenant.organizationId,
      facilityId: t.tenant.facilityId,
    });
    const path = `/facilities/${t.tenant.facilityId}`;
    const living = await resident(t.tenant);
    await refused(
      t.first.browser.post(`${path}/archive`, { reason, version: 1 }),
      409,
      'HAS_RESIDENTS',
    );
    await refused(manager.browser.post(`${path}/archive`, { reason, version: 1 }), 403);
    await world.prisma.resident.update({
      where: { id: living.id },
      data: { status: 'DISCHARGED' },
    });

    const closed = await ok(t.first.browser.post(`${path}/archive`, { reason, version: 1 }));
    expect(closed).toMatchObject({ status: 'INACTIVE' });
    expect(closed.archivedAt).toBeTruthy();
    await refused(manager.browser.get('/auth/me'), 401);
    // A plain edit must not reopen it, and nothing new goes inside it.
    await refused(t.first.browser.patch(path, { status: 'ACTIVE', version: 2 }), 409, 'ARCHIVED');
    await refused(
      t.first.browser.post('/branches', {
        facilityId: t.tenant.facilityId,
        code: 'NEW',
        name: 'Another wing',
      }),
      409,
      'ARCHIVED',
    );
    await refused(
      t.first.browser.post('/users', {
        ...account(t.tenant.organizationId, 'CARE_MANAGER'),
        facilityId: t.tenant.facilityId,
      }),
      400,
      'INVALID_ASSIGNMENT',
    );

    const open = await ok(t.first.browser.post(`${path}/restore`, { reason, version: 2 }));
    expect(open).toMatchObject({ status: 'ACTIVE', archivedAt: null });
    await ok(manager.browser.get('/auth/me'));
  });

  it('lets only a platform administrator close an organization, and audits it', async () => {
    const t = await company(1);
    const platform = await world.signedIn('SUPER_ADMIN');
    const path = `/organizations/${t.tenant.organizationId}`;
    await refused(t.first.browser.post(`${path}/archive`, { reason, version: 1 }), 403);
    await ok(platform.browser.post(`${path}/archive`, { reason, version: 1 }));
    await refused(t.first.browser.get('/auth/me'), 401);
    await refused(platform.browser.patch(path, { name: 'Renamed', version: 2 }), 409, 'ARCHIVED');
    const event = await world.prisma.auditLog.findFirst({
      where: { action: 'organization.archived', resourceId: t.tenant.organizationId },
    });
    expect(event).toMatchObject({ severity: 'CRITICAL', metadata: { reason } });
    await ok(platform.browser.post(`${path}/restore`, { reason, version: 2 }));
    await ok(t.first.browser.get('/auth/me'));
  });
});
