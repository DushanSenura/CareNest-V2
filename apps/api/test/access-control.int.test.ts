import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Browser, createTestApp, testEnv, World } from './support.js';

let app: NestExpressApplication;
let world: World;

beforeAll(async () => {
  app = await createTestApp(testEnv());
  world = new World(app);
});
afterAll(() => app.close());

const ok = async (call: PromiseLike<Response> | Response, status = 200) => {
  const response = await call;
  expect(response.status, JSON.stringify(response.body.error)).toBe(status);
  return response.body.data;
};
const refused = async (call: PromiseLike<Response> | Response, status: number, code?: string) => {
  const response = await call;
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  if (code) expect(response.body.error.code).toBe(code);
};

async function company() {
  const tenant = await world.tenant();
  const place = { organizationId: tenant.organizationId, facilityId: tenant.facilityId };
  const [admin, manager, carer, other, nurse] = await Promise.all([
    world.signedIn('ADMIN', { organizationId: tenant.organizationId }),
    world.signedIn('CARE_MANAGER', place),
    world.signedIn('CAREGIVER', place),
    world.signedIn('CAREGIVER', place),
    world.signedIn('NURSE', place),
  ]);
  return { tenant, admin, manager, carer, other, nurse };
}

const permissionsOf = async (browser: Browser) =>
  (await ok(browser.get('/auth/me'))).permissions as string[];
const change = (permission: string, effect: 'GRANT' | 'REVOKE' | 'DEFAULT') => ({
  permission,
  effect,
});
const reason = 'Fictional reason';

describe('access control', () => {
  it('is for administrators only', async () => {
    const t = await company();
    for (const person of [t.manager, t.carer, t.nurse]) {
      await refused(person.browser.get('/access-control/roles'), 403);
      await refused(person.browser.get('/access-control/members'), 403);
    }
    await ok(t.admin.browser.get('/access-control/roles'));
    const platform = await world.signedIn('SUPER_ADMIN');
    await ok(platform.browser.get('/access-control/organizations'));
  });

  it('lists the roles an administrator may change, and never the administrators', async () => {
    const t = await company();
    const roles = (await ok(t.admin.browser.get('/access-control/roles'))) as {
      key: string;
      members: number;
    }[];
    const keys = roles.map((role) => role.key);
    expect(keys).toContain('CAREGIVER');
    expect(keys).toContain('NURSE');
    expect(keys).not.toContain('ADMIN');
    expect(keys).not.toContain('SUPER_ADMIN');
    expect(roles.find((role) => role.key === 'CAREGIVER')?.members).toBe(2);
  });

  it('takes a permission from a whole role at once, and gives it back', async () => {
    const t = await company();
    expect(await permissionsOf(t.carer.browser)).toContain('daily_reports.read');
    await ok(t.carer.browser.get('/daily-reports'));

    const detail = await ok(
      t.admin.browser.put('/access-control/roles/CAREGIVER', {
        changes: [change('daily_reports.read', 'REVOKE')],
        reason,
      }),
    );
    expect(detail.base).toContain('daily_reports.read');
    expect(detail.effective).not.toContain('daily_reports.read');
    expect(detail.overrides).toMatchObject([
      { permission: 'daily_reports.read', effect: 'REVOKE' },
    ]);
    // It takes effect on the next request, for everyone with the role.
    for (const person of [t.carer, t.other]) {
      expect(await permissionsOf(person.browser)).not.toContain('daily_reports.read');
      await refused(person.browser.get('/daily-reports'), 403);
    }
    // Other roles are untouched.
    expect(await permissionsOf(t.nurse.browser)).toContain('daily_reports.read');

    await ok(
      t.admin.browser.put('/access-control/roles/CAREGIVER', {
        changes: [change('daily_reports.read', 'DEFAULT')],
        reason,
      }),
    );
    expect(await permissionsOf(t.carer.browser)).toContain('daily_reports.read');
  });

  it('gives one person more than their role, and keeps it from the rest', async () => {
    const t = await company();
    expect(await permissionsOf(t.carer.browser)).not.toContain('reports.export');
    const detail = await ok(
      t.admin.browser.put(`/access-control/members/${t.carer.user.id}`, {
        changes: [change('reports.export', 'GRANT')],
        reason,
      }),
    );
    expect(detail.effective).toContain('reports.export');
    expect(detail.subject).toMatchObject({ kind: 'USER', id: t.carer.user.id });
    expect(await permissionsOf(t.carer.browser)).toContain('reports.export');
    expect(await permissionsOf(t.other.browser)).not.toContain('reports.export');
  });

  it('lets a person’s own change outweigh the role’s', async () => {
    const t = await company();
    await ok(
      t.admin.browser.put('/access-control/roles/CAREGIVER', {
        changes: [change('daily_reports.read', 'REVOKE')],
        reason,
      }),
    );
    await ok(
      t.admin.browser.put(`/access-control/members/${t.carer.user.id}`, {
        changes: [change('daily_reports.read', 'GRANT')],
        reason,
      }),
    );
    expect(await permissionsOf(t.carer.browser)).toContain('daily_reports.read');
    expect(await permissionsOf(t.other.browser)).not.toContain('daily_reports.read');
    // The person's view shows what their role already lost.
    const detail = await ok(t.admin.browser.get(`/access-control/members/${t.carer.user.id}`));
    expect(detail.base).not.toContain('daily_reports.read');
    expect(detail.effective).toContain('daily_reports.read');
  });

  it('can be put back to the role’s own grants', async () => {
    const t = await company();
    await ok(
      t.admin.browser.put(`/access-control/members/${t.carer.user.id}`, {
        changes: [change('reports.export', 'GRANT'), change('daily_reports.read', 'REVOKE')],
        reason,
      }),
    );
    const detail = await ok(
      t.admin.browser.post(`/access-control/members/${t.carer.user.id}/reset`, { reason }),
    );
    expect(detail.overrides).toEqual([]);
    expect(await permissionsOf(t.carer.browser)).toContain('daily_reports.read');
    expect(await permissionsOf(t.carer.browser)).not.toContain('reports.export');
  });

  it('keeps one organization’s changes out of another', async () => {
    const t = await company();
    const elsewhere = await company();
    await ok(
      t.admin.browser.put('/access-control/roles/CAREGIVER', {
        changes: [change('daily_reports.read', 'REVOKE')],
        reason,
      }),
    );
    expect(await permissionsOf(elsewhere.carer.browser)).toContain('daily_reports.read');
    // Nor can one administrator reach another organization's people.
    await refused(t.admin.browser.get(`/access-control/members/${elsewhere.carer.user.id}`), 404);
    await refused(
      t.admin.browser.get(
        `/access-control/roles/CAREGIVER?organizationId=${elsewhere.tenant.organizationId}`,
      ),
      403,
      'OUT_OF_SCOPE',
    );
  });

  it('refuses what must not be handed out', async () => {
    const t = await company();
    const put = (body: object) => t.admin.browser.put('/access-control/roles/CAREGIVER', body);
    // Platform and one-profession permissions are fixed.
    await refused(
      put({ changes: [change('medications.prescribe', 'GRANT')], reason }),
      403,
      'FIXED_PERMISSION',
    );
    await refused(
      put({ changes: [change('access_overrides.manage', 'GRANT')], reason }),
      403,
      'FIXED_PERMISSION',
    );
    // Nobody gives what they lack themselves.
    await refused(
      put({ changes: [change('payroll.approve', 'GRANT')], reason }),
      403,
      'CANNOT_GRANT',
    );
    await refused(put({ changes: [change('residents.read', 'REVOKE')] }), 400);
    await refused(put({ changes: [change('nonsense.read', 'GRANT')], reason }), 400);
    await refused(
      put({
        changes: [change('residents.read', 'GRANT'), change('residents.read', 'REVOKE')],
        reason,
      }),
      409,
      'DUPLICATE_CHANGE',
    );
  });

  it('keeps administrators, family accounts of other roles and oneself out of reach', async () => {
    const t = await company();
    const second = await world.signedIn('ADMIN', { organizationId: t.tenant.organizationId });
    const body = { changes: [change('reports.export', 'GRANT')], reason };
    await refused(t.admin.browser.put('/access-control/roles/ADMIN', body), 403);
    await refused(t.admin.browser.put('/access-control/roles/SUPER_ADMIN', body), 403);
    await refused(
      t.admin.browser.put(`/access-control/members/${t.admin.user.id}`, body),
      403,
      'OWN_ACCESS',
    );
    // Another administrator is not theirs to change either.
    await refused(t.admin.browser.put(`/access-control/members/${second.user.id}`, body), 404);
    const listed = await ok(t.admin.browser.get('/access-control/members?pageSize=50'));
    expect(listed.map((member: { id: string }) => member.id)).not.toContain(t.admin.user.id);
    expect(listed.map((member: { id: string }) => member.id)).toContain(t.carer.user.id);
  });

  it('never lets one role or person both prepare and approve payroll', async () => {
    const t = await company();
    const both = {
      changes: [change('payroll.prepare', 'GRANT'), change('payroll.approve', 'GRANT')],
      reason,
    };
    // An administrator cannot give what they do not hold themselves.
    await refused(
      t.admin.browser.put('/access-control/roles/CAREGIVER', both),
      403,
      'CANNOT_GRANT',
    );
    // A platform administrator can, but not to join the two.
    const platform = await world.signedIn('SUPER_ADMIN');
    await refused(
      platform.browser.put(
        `/access-control/roles/ADMIN?organizationId=${t.tenant.organizationId}`,
        both,
      ),
      409,
      'INCOMPATIBLE_PERMISSIONS',
    );
    expect(await permissionsOf(t.admin.browser)).not.toContain('payroll.approve');
    // Nothing was kept from the refused change.
    expect(
      await world.prisma.accessOverride.count({
        where: { organizationId: t.tenant.organizationId },
      }),
    ).toBe(0);
  });

  it('will not let a role’s change complete a forbidden pair for one of its members', async () => {
    const t = await company();
    const platform = await world.signedIn('SUPER_ADMIN');
    const at = `?organizationId=${t.tenant.organizationId}`;
    const adminRole = `/access-control/roles/ADMIN${at}`;
    const give = (permission: string, effect: 'GRANT' | 'REVOKE' = 'GRANT') => ({
      changes: [change(permission, effect)],
      reason,
    });
    await ok(
      platform.browser.put(
        `/access-control/members/${t.admin.user.id}${at}`,
        give('payroll.prepare'),
      ),
    );
    await refused(
      platform.browser.put(adminRole, give('payroll.approve')),
      409,
      'INCOMPATIBLE_PERMISSIONS',
    );
    expect(await permissionsOf(t.admin.browser)).not.toContain('payroll.approve');
  });

  it('will not let a reset complete a forbidden pair for one of the role’s members', async () => {
    const t = await company();
    const platform = await world.signedIn('SUPER_ADMIN');
    const manager = await world.signedIn('HR_MANAGER', t.tenant);
    const at = `?organizationId=${t.tenant.organizationId}`;
    const hr = '/access-control/roles/HR_MANAGER';
    const give = (permission: string, effect: 'GRANT' | 'REVOKE' = 'GRANT') => ({
      changes: [change(permission, effect)],
      reason,
    });
    // Only once administrators hold approval can they hand it on.
    await ok(platform.browser.put(`/access-control/roles/ADMIN${at}`, give('payroll.approve')));
    await ok(t.admin.browser.put(hr, give('payroll.prepare', 'REVOKE')));
    await ok(
      t.admin.browser.put(`/access-control/members/${manager.user.id}`, give('payroll.approve')),
    );
    await refused(t.admin.browser.post(`${hr}/reset`, { reason }), 409, 'INCOMPATIBLE_PERMISSIONS');
    expect(await permissionsOf(manager.browser)).not.toContain('payroll.prepare');
  });

  it('records every change, as critical when a privileged role is changed', async () => {
    const t = await company();
    await ok(
      t.admin.browser.put('/access-control/roles/CAREGIVER', {
        changes: [change('daily_reports.read', 'REVOKE')],
        reason,
      }),
    );
    const caregiver = await world.prisma.auditLog.findFirst({
      where: { action: 'access.role_changed', actorId: t.admin.user.id },
      orderBy: { occurredAt: 'desc' },
    });
    expect(caregiver).toMatchObject({ severity: 'WARNING', resourceId: 'CAREGIVER' });
    expect(JSON.stringify(caregiver?.metadata)).toContain('daily_reports.read:REVOKE');

    await ok(
      t.admin.browser.put('/access-control/roles/FINANCE_OFFICER', {
        changes: [change('reports.export', 'REVOKE')],
        reason,
      }),
    );
    const finance = await world.prisma.auditLog.findFirst({
      where: { action: 'access.role_changed', resourceId: 'FINANCE_OFFICER' },
    });
    expect(finance?.severity).toBe('CRITICAL');
  });

  it('asks a platform administrator to choose an organization, and lets them change administrators only', async () => {
    const t = await company();
    const platform = await world.signedIn('SUPER_ADMIN');
    await refused(platform.browser.get('/access-control/roles'), 409, 'ORGANIZATION_REQUIRED');
    const roles = await ok(
      platform.browser.get(`/access-control/roles?organizationId=${t.tenant.organizationId}`),
    );
    expect(roles.map((role: { key: string }) => role.key)).toEqual(['ADMIN']);

    const detail = await ok(
      platform.browser.put(
        `/access-control/roles/ADMIN?organizationId=${t.tenant.organizationId}`,
        {
          changes: [change('reports.export', 'REVOKE')],
          reason,
        },
      ),
    );
    expect(detail.subject).toMatchObject({ kind: 'ROLE', key: 'ADMIN' });
    expect(await permissionsOf(t.admin.browser)).not.toContain('reports.export');
    await refused(
      platform.browser.put(
        `/access-control/roles/CAREGIVER?organizationId=${t.tenant.organizationId}`,
        { changes: [change('reports.export', 'GRANT')], reason },
      ),
      403,
    );
    // The administrator's page is still theirs: platform permissions cannot be taken away.
    expect(await permissionsOf(t.admin.browser)).toContain('access_overrides.manage');
    expect(randomUUID()).toBeTruthy();
  });
});
