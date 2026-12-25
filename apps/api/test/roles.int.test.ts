import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, type Tenant, testEnv, World } from './support.js';

let app: NestExpressApplication;
let world: World;
let a: Tenant;
let b: Tenant;

beforeAll(async () => {
  app = await createTestApp(testEnv());
  world = new World(app);
  a = await world.tenant();
  b = await world.tenant();
});
afterAll(() => app.close());

const orgWide = (tenant: Tenant) => ({ organizationId: tenant.organizationId });
const inFacility = (tenant: Tenant) => ({
  organizationId: tenant.organizationId,
  facilityId: tenant.facilityId,
});

const admin = () => world.signedIn('ADMIN', orgWide(a));
/**
 * An organization whose one administrator has nobody to ask, so a privileged grant applies at
 * once. The shared organization has several by now, and there such a grant waits for approval.
 */
async function alone() {
  const tenant = await world.tenant();
  return { tenant, manager: await world.signedIn('ADMIN', orgWide(tenant)) };
}

const version = async (id: string) =>
  (await world.prisma.user.findUniqueOrThrow({ where: { id } })).version;

/** A nurse who is also the facility's care manager. */
async function twoRoles() {
  const manager = await admin();
  const nurse = await world.signedIn('NURSE', inFacility(a));
  const response = await manager.browser.post(`/users/${nurse.user.id}/roles`, {
    role: 'CARE_MANAGER',
    facilityId: a.facilityId,
    version: 1,
  });
  expect(response.status).toBe(201);
  const roles = response.body.data.assignments as { id: string; role: string }[];
  const id = (role: string) => roles.find((item) => item.role === role)!.id;
  return { manager, nurse, nurseRole: id('NURSE'), managerRole: id('CARE_MANAGER') };
}

describe('multiple roles', () => {
  it('grants only the permissions of the role in use', async () => {
    const { nurse, managerRole } = await twoRoles();
    const before = (await nurse.browser.get('/auth/me')).body.data;
    expect(before.assignment.role).toBe('NURSE');
    expect(before.assignments).toHaveLength(2);
    expect(before.permissions).toContain('medications.administer');
    expect(before.permissions).not.toContain('care_plans.create');

    const after = await nurse.browser.post('/auth/context', { assignmentId: managerRole });
    expect(after.body.data.assignment.role).toBe('CARE_MANAGER');
    expect(after.body.data.permissions).toContain('care_plans.create');
    expect(after.body.data.permissions).not.toContain('medications.administer');
    // The choice is stored with the session and survives the next request.
    expect((await nurse.browser.get('/auth/me')).body.data.assignment.id).toBe(managerRole);

    const audited = await world.prisma.auditLog.findFirst({
      where: { actorId: nurse.user.id, action: 'session.context_changed' },
    });
    expect(audited?.metadata).toEqual({ fromRole: 'NURSE', toRole: 'CARE_MANAGER' });
  });

  it('refuses another person’s role and unknown roles alike', async () => {
    const { managerRole } = await twoRoles();
    const stranger = await world.signedIn('NURSE', inFacility(a));
    for (const assignmentId of [managerRole, '0b0f7d43-3f0e-4b8e-9d35-4a0f2f1b6a11']) {
      const response = await stranger.browser.post('/auth/context', { assignmentId });
      expect(response.body.error.code).toBe('CONTEXT_NOT_AVAILABLE');
    }
  });

  it('removes a role immediately and keeps at least one', async () => {
    const { manager, nurse, nurseRole, managerRole } = await twoRoles();
    await nurse.browser.post('/auth/context', { assignmentId: managerRole });
    const path = `/users/${nurse.user.id}/roles`;

    const removed = await manager.browser.delete(
      `${path}/${nurseRole}?version=${await version(nurse.user.id)}`,
    );
    expect(removed.status).toBe(200);
    expect(removed.body.data.assignment).toMatchObject({ role: 'CARE_MANAGER', primary: true });
    expect((await nurse.browser.get('/auth/me')).status).toBe(401);

    const last = await manager.browser.delete(
      `${path}/${managerRole}?version=${await version(nurse.user.id)}`,
    );
    expect(last.body.error.code).toBe('LAST_ROLE');
  });

  it('falls back to another role when the chosen one is closed', async () => {
    const own = await world.tenant();
    const second = await world.facility(own.organizationId);
    const nurse = await world.signedIn('NURSE', inFacility(own));
    const extra = await world.prisma.userRole.create({
      data: {
        userId: nurse.user.id,
        roleKey: 'CAREGIVER',
        organizationId: own.organizationId,
        facilityId: second.facilityId,
      },
    });
    await nurse.browser.post('/auth/context', { assignmentId: extra.id });
    await world.prisma.facility.update({
      where: { id: second.facilityId },
      data: { status: 'SUSPENDED' },
    });
    const me = (await nurse.browser.get('/auth/me')).body.data;
    expect(me.assignment.role).toBe('NURSE');
    expect(me.assignments.find((r: { id: string }) => r.id === extra.id).available).toBe(false);
    const again = await nurse.browser.post('/auth/context', { assignmentId: extra.id });
    expect(again.status).toBe(403);
  });
});

describe('role administration safety', () => {
  it('never lets anyone grant themselves a role', async () => {
    const manager = await admin();
    const response = await manager.browser.post(`/users/${manager.user.id}/roles`, {
      role: 'FINANCE_OFFICER',
      version: 1,
    });
    expect(response.body.error.code).toBe('ACCOUNT_NOT_MANAGEABLE');
  });

  it('keeps payroll preparation and approval with different people', async () => {
    const { tenant, manager } = await alone();
    const hr = await world.user('HR_MANAGER', orgWide(tenant));
    const response = await manager.browser.post(`/users/${hr.id}/roles`, {
      role: 'FINANCE_OFFICER',
      version: 1,
    });
    expect(response.body.error.code).toBe('ROLE_CONFLICT');

    const results = await Promise.all(
      ['HR_MANAGER', 'FINANCE_OFFICER'].map(async (role) => {
        const person = await world.user('RECEPTIONIST', inFacility(tenant));
        return manager.browser.post(`/users/${person.id}/roles`, { role, version: 1 });
      }),
    );
    expect(results.map((r) => r.status)).toEqual([201, 201]);
  });

  it('applies one of two concurrent conflicting grants', async () => {
    const { tenant, manager } = await alone();
    const person = await world.user('NURSE', inFacility(tenant));
    const results = await Promise.all(
      ['HR_MANAGER', 'FINANCE_OFFICER'].map((role) =>
        manager.browser.post(`/users/${person.id}/roles`, { role, version: 1 }),
      ),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await world.prisma.userRole.count({ where: { userId: person.id } })).toBe(2);
  });

  it('refuses a second organization, duplicates and roles HR may not grant', async () => {
    const manager = await admin();
    const hr = await world.signedIn('HR_MANAGER', orgWide(a));
    const person = await world.user('NURSE', inFacility(a));
    const path = `/users/${person.id}/roles`;

    const foreign = await manager.browser.post(path, {
      role: 'NURSE',
      organizationId: b.organizationId,
      facilityId: b.facilityId,
      version: 1,
    });
    expect(foreign.body.error.code).toBe('INVALID_ASSIGNMENT');
    const duplicate = await manager.browser.post(path, {
      role: 'NURSE',
      facilityId: a.facilityId,
      version: 1,
    });
    expect(duplicate.body.error.code).toBe('ALREADY_EXISTS');
    const escalation = await hr.browser.post(path, {
      role: 'FACILITY_MANAGER',
      facilityId: a.facilityId,
      version: 1,
    });
    expect(escalation.body.error.code).toBe('ROLE_NOT_ALLOWED');
  });

  it('does not let a facility administrator touch someone with a role elsewhere', async () => {
    const sibling = await world.facility(a.organizationId);
    const person = await world.user('NURSE', inFacility(a));
    await world.prisma.userRole.create({
      data: {
        userId: person.id,
        roleKey: 'NURSE',
        organizationId: a.organizationId,
        facilityId: sibling.facilityId,
      },
    });
    const local = await world.signedIn('ADMIN', inFacility(a));
    const seen = await local.browser.get(`/users/${person.id}`);
    expect(seen.body.data.manageable).toBe(false);
    for (const action of ['suspend', 'send-password-reset']) {
      const response = await local.browser.post(`/users/${person.id}/${action}`);
      expect(response.body.error.code, action).toBe('ACCOUNT_NOT_MANAGEABLE');
    }
  });

  it('requires a branch for branch roles and records privileged grants as critical', async () => {
    const { tenant, manager } = await alone();
    const person = await world.user('NURSE', inFacility(tenant));
    const grant = (extra: object) =>
      manager.browser.post(`/users/${person.id}/roles`, {
        role: 'BRANCH_MANAGER',
        facilityId: tenant.facilityId,
        version: 1,
        ...extra,
      });
    expect((await grant({})).body.error.code).toBe('INVALID_ASSIGNMENT');
    expect((await grant({ branchId: tenant.branchId })).status).toBe(201);
    const audited = await world.prisma.auditLog.findFirstOrThrow({
      where: { resourceId: person.id, action: 'account.role_granted' },
    });
    expect(audited.severity).toBe('CRITICAL');
  });
});

describe('facility and branch context', () => {
  it('narrows what an organization administrator sees, and widens it back', async () => {
    const second = await world.facility(a.organizationId);
    const manager = await admin();
    const me = (await manager.browser.get('/auth/me')).body.data;
    const assignmentId = me.assignment.id;
    const options = (await manager.browser.get('/auth/context/options')).body.data.facilities;
    expect(options.map((f: { id: string }) => f.id)).toContain(second.facilityId);

    const narrowed = await manager.browser.post('/auth/context', {
      assignmentId,
      facilityId: second.facilityId,
    });
    expect(narrowed.body.data.context.facility.id).toBe(second.facilityId);
    const seen = (await manager.browser.get('/facilities?pageSize=100')).body.data;
    expect(seen.map((f: { id: string }) => f.id)).toEqual([second.facilityId]);
    expect((await manager.browser.get(`/facilities/${a.facilityId}`)).status).toBe(404);

    await manager.browser.post('/auth/context', { assignmentId });
    expect((await manager.browser.get(`/facilities/${a.facilityId}`)).status).toBe(200);
  });

  it('cannot reach outside the role’s scope', async () => {
    const sibling = await world.facility(a.organizationId);
    const manager = await admin();
    const local = await world.signedIn('ADMIN', inFacility(a));
    const attempt = async (client: Browser, choice: object) => {
      const { assignment } = (await client.get('/auth/me')).body.data;
      return client.post('/auth/context', { assignmentId: assignment.id, ...choice });
    };
    const refused = [
      await attempt(manager.browser, { facilityId: b.facilityId }),
      await attempt(manager.browser, { facilityId: a.facilityId, branchId: b.branchId }),
      await attempt(manager.browser, { branchId: a.branchId }),
      await attempt(local.browser, { facilityId: sibling.facilityId }),
    ];
    expect(refused.map((r) => r.status)).toEqual([403, 403, 403, 403]);
  });

  it('ignores a stored choice that no longer fits the role', async () => {
    const manager = await admin();
    await world.prisma.userSession.updateMany({
      where: { userId: manager.user.id },
      data: { contextFacilityId: b.facilityId },
    });
    const seen = (await manager.browser.get('/facilities?pageSize=100')).body.data;
    expect(JSON.stringify(seen)).not.toContain(b.facilityId);
  });
});
