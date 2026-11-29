import type { NestExpressApplication } from '@nestjs/platform-express';
import { hasPermission, type Permission, ROLE_PERMISSIONS, ROLES } from '@carenest/permissions';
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
afterAll(() => app.close());

const orgWide = (tenant: Tenant) => ({ organizationId: tenant.organizationId });
const facilityScoped = (tenant: Tenant) => ({
  organizationId: tenant.organizationId,
  facilityId: tenant.facilityId,
});
const account = (extra: object) => ({
  email: `${randomUUID()}@example.test`,
  firstName: 'New',
  lastName: 'Person',
  ...extra,
});

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
const accounts: Permission[] = ['staff.manage', 'admin_accounts.manage'];
const ROUTES: [Method, string, Permission[]][] = [
  ['get', '/organizations', ['facilities.read']],
  ['post', '/organizations', ['organizations.manage']],
  ['patch', `/organizations/${id}`, ['organizations.manage']],
  ['get', '/facilities', ['facilities.read']],
  ['post', '/facilities', ['facilities.manage']],
  ['patch', `/facilities/${id}`, ['facilities.manage']],
  ['get', '/branches', ['branches.read']],
  ['post', '/branches', ['branches.manage']],
  ['patch', `/branches/${id}`, ['branches.manage']],
  ['get', '/users', accounts],
  ['get', `/users/${id}`, accounts],
  ['post', '/users', accounts],
  ['patch', `/users/${id}`, accounts],
  ['put', `/users/${id}/role`, ['roles.assign']],
  ['post', `/users/${id}/roles`, ['roles.assign']],
  ['delete', `/users/${id}/roles/${id}`, ['roles.assign']],
  ['post', `/users/${id}/suspend`, accounts],
  ['post', `/users/${id}/reactivate`, accounts],
  ['post', `/users/${id}/unlock`, accounts],
  ['post', `/users/${id}/revoke-sessions`, accounts],
  ['post', `/users/${id}/send-password-reset`, accounts],
  ['get', '/roles', accounts],
  ['get', '/permissions', accounts],
];

describe('route authorization', () => {
  it('requires a session on every management route', async () => {
    for (const [method, path] of ROUTES) {
      const response = await new Browser(app).send(method, path);
      expect(response.status, `${method} ${path}`).toBe(401);
    }
  });

  it.each(ROLES)('applies the permission matrix to %s', async (role) => {
    const scope = role === 'SUPER_ADMIN' ? {} : facilityScoped(a);
    const { browser } = await world.signedIn(role, scope);
    for (const [method, path, anyOf] of ROUTES) {
      const response = await browser.send(method, path);
      const permitted = anyOf.some((permission) => hasPermission(role, permission));
      if (permitted) expect(response.status, `${method} ${path}`).not.toBe(403);
      else expect(response.body.error?.code, `${method} ${path}`).toBe('FORBIDDEN');
    }
  });

  it('records refused attempts', async () => {
    const { user, browser } = await world.signedIn('CAREGIVER', facilityScoped(a));
    await browser.get('/users');
    const event = await world.prisma.auditLog.findFirst({
      where: { actorId: user.id, action: 'authorization.denied' },
    });
    expect(event).toMatchObject({ outcome: 'DENIED', organizationId: a.organizationId });
  });

  it('keeps the database grants equal to the code', async () => {
    const { browser } = await world.signedIn('ADMIN', orgWide(a));
    const roles = (await browser.get('/roles')).body.data as {
      key: keyof typeof ROLE_PERMISSIONS;
      permissions: string[];
    }[];
    expect(roles).toHaveLength(20);
    for (const role of roles) {
      expect(role.permissions.sort()).toEqual([...ROLE_PERMISSIONS[role.key]].sort());
    }
  });
});

describe('organization isolation', () => {
  it('hides another organization behind “not found”', async () => {
    const { browser } = await world.signedIn('ADMIN', orgWide(a));
    const outsider = await world.user('NURSE', facilityScoped(b));

    for (const path of [
      `/organizations/${b.organizationId}`,
      `/facilities/${b.facilityId}`,
      `/branches/${b.branchId}`,
      `/users/${outsider.id}`,
    ]) {
      expect((await browser.get(path)).status, path).toBe(404);
    }
    const writes = await Promise.all([
      browser.patch(`/facilities/${b.facilityId}`, { name: 'Taken over', version: 1 }),
      browser.patch(`/branches/${b.branchId}`, { name: 'Taken over', version: 1 }),
      browser.post('/facilities', {
        organizationId: b.organizationId,
        code: 'INTRUDE',
        name: 'Intruder',
        timezone: 'UTC',
      }),
      browser.post('/branches', { facilityId: b.facilityId, code: 'INTRUDE', name: 'Intruder' }),
      browser.patch(`/users/${outsider.id}`, { firstName: 'Taken', version: 1 }),
      browser.post(`/users/${outsider.id}/suspend`),
      browser.post(`/users/${outsider.id}/send-password-reset`),
    ]);
    expect(writes.map((r) => r.status)).toEqual([404, 404, 404, 404, 404, 404, 404]);
  });

  it('cannot widen list results with filters', async () => {
    const { browser } = await world.signedIn('ADMIN', orgWide(a));
    await world.user('NURSE', facilityScoped(b));
    for (const path of ['facilities', 'branches', 'users']) {
      const filtered = await browser.get(`/${path}?organizationId=${b.organizationId}`);
      expect(filtered.body.data, path).toEqual([]);
      const everything = await browser.get(`/${path}?pageSize=100`);
      expect(JSON.stringify(everything.body.data)).not.toContain(b.organizationId);
    }
    const organizations = (await browser.get('/organizations')).body.data;
    expect(organizations.map((o: { id: string }) => o.id)).toEqual([a.organizationId]);
  });

  it('cannot place an account in another organization', async () => {
    const { browser } = await world.signedIn('ADMIN', orgWide(a));
    const attempts = [
      { role: 'NURSE', organizationId: b.organizationId, facilityId: b.facilityId },
      { role: 'NURSE', facilityId: b.facilityId },
      { role: 'NURSE', facilityId: a.facilityId, branchId: b.branchId },
    ];
    for (const attempt of attempts) {
      const response = await browser.post('/users', account(attempt));
      expect(response.body.error.code).toBe('INVALID_ASSIGNMENT');
    }
  });
});

describe('facility isolation', () => {
  it('confines a facility administrator to that facility', async () => {
    const sibling = await world.facility(a.organizationId);
    const outsider = await world.user('NURSE', { ...orgWide(a), ...sibling });
    const { browser } = await world.signedIn('ADMIN', facilityScoped(a));

    expect((await browser.get(`/facilities/${sibling.facilityId}`)).status).toBe(404);
    expect((await browser.get(`/branches/${sibling.branchId}`)).status).toBe(404);
    expect((await browser.get(`/users/${outsider.id}`)).status).toBe(404);
    const facilities = (await browser.get('/facilities')).body.data;
    expect(facilities.map((f: { id: string }) => f.id)).toEqual([a.facilityId]);

    const elsewhere = await browser.post(
      '/users',
      account({ role: 'NURSE', facilityId: sibling.facilityId }),
    );
    expect(elsewhere.status).toBe(400);
    const wholeOrganization = await browser.post('/users', account({ role: 'HR_MANAGER' }));
    expect(wholeOrganization.status).toBe(400);
  });

  it('reserves new facilities and facility status for organization-wide administrators', async () => {
    const { browser } = await world.signedIn('ADMIN', facilityScoped(a));
    const create = await browser.post('/facilities', {
      organizationId: a.organizationId,
      code: 'NEW',
      name: 'New place',
      timezone: 'UTC',
    });
    expect(create.body.error.code).toBe('OUT_OF_SCOPE');
    const current = (await browser.get(`/facilities/${a.facilityId}`)).body.data;
    const suspend = await browser.patch(`/facilities/${a.facilityId}`, {
      status: 'SUSPENDED',
      version: current.version,
    });
    expect(suspend.body.error.code).toBe('OUT_OF_SCOPE');
  });
});

describe('account management', () => {
  it('prevents privilege escalation', async () => {
    const admin = await world.signedIn('ADMIN', orgWide(a));
    const hr = await world.signedIn('HR_MANAGER', orgWide(a));
    const nurse = await world.user('NURSE', facilityScoped(a));
    const peer = await world.user('ADMIN', orgWide(a));

    for (const role of ['SUPER_ADMIN', 'ADMIN']) {
      const response = await admin.browser.post(
        '/users',
        account({ role, facilityId: a.facilityId }),
      );
      expect(response.body.error.code, role).toBe('ROLE_NOT_ALLOWED');
    }
    // A family account exists only with a resident link, so it is not created here.
    const family = await admin.browser.post(
      '/users',
      account({ role: 'GUEST', facilityId: a.facilityId }),
    );
    expect(family.body.error.code).toBe('INVALID_ASSIGNMENT');
    const promoted = await admin.browser.put(`/users/${nurse.id}/role`, {
      role: 'ADMIN',
      version: 1,
    });
    expect(promoted.status).toBe(403);
    expect((await hr.browser.post(`/users/${peer.id}/suspend`)).status).toBe(403);
    expect((await admin.browser.post(`/users/${peer.id}/suspend`)).status).toBe(403);
    expect((await admin.browser.post(`/users/${admin.user.id}/suspend`)).status).toBe(403);
    const injected = await admin.browser.patch(`/users/${nurse.id}`, {
      passwordHash: 'x',
      version: 1,
    });
    expect(injected.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('shows platform administrators administrator accounts only', async () => {
    const nurse = await world.user('NURSE', facilityScoped(a));
    const { browser } = await world.signedIn('SUPER_ADMIN');
    expect((await browser.get(`/users/${nurse.id}`)).status).toBe(404);
    const roles = (await browser.get('/users?pageSize=100')).body.data.map(
      (u: { assignment: { role: string } }) => u.assignment.role,
    );
    expect(new Set([...roles, 'ADMIN', 'SUPER_ADMIN']).size).toBe(2);
  });

  it('creates an account with a one-time temporary password', async () => {
    const { browser } = await world.signedIn('HR_MANAGER', orgWide(a));
    const input = account({ role: 'CAREGIVER', facilityId: a.facilityId, branchId: a.branchId });
    const response = await browser.post('/users', input);
    expect(response.status).toBe(201);
    const { temporaryPassword, user } = response.body.data;
    expect((await browser.get(`/users/${user.id}`)).body.data).not.toHaveProperty(
      'temporaryPassword',
    );
    const signIn = await new Browser(app).login(input.email, temporaryPassword);
    expect(signIn.body.data.user.mustChangePassword).toBe(true);
    expect((await world.emails(input.email)).map((e) => e.template)).toEqual([
      'email-verification',
    ]);
    const audited = await world.prisma.auditLog.findFirstOrThrow({
      where: { resourceId: user.id, action: 'account.created' },
    });
    expect(JSON.stringify(audited.metadata)).not.toContain(temporaryPassword);
  });

  it('creates only one account for concurrent requests with the same email', async () => {
    const { browser } = await world.signedIn('ADMIN', orgWide(a));
    const input = account({ role: 'NURSE', facilityId: a.facilityId });
    const responses = await Promise.all([1, 2, 3].map(() => browser.post('/users', input)));
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });

  it('applies suspension, reactivation and role changes immediately', async () => {
    const admin = await world.signedIn('ADMIN', orgWide(a));
    const nurse = await world.signedIn('NURSE', facilityScoped(a));

    await admin.browser.post(`/users/${nurse.user.id}/suspend`);
    expect((await nurse.browser.get('/auth/me')).status).toBe(401);
    const restored = await admin.browser.post(`/users/${nurse.user.id}/reactivate`);
    expect(restored.body.data.status).toBe('ACTIVE');
    await nurse.browser.login(nurse.user.email);

    const changed = await admin.browser.put(`/users/${nurse.user.id}/role`, {
      role: 'CAREGIVER',
      facilityId: a.facilityId,
      version: restored.body.data.version,
    });
    expect(changed.status).toBe(200);
    expect((await nurse.browser.get('/auth/me')).status).toBe(401);
    const next = await nurse.browser.login(nurse.user.email);
    expect(next.body.data.user.permissions).not.toContain('medications.administer');
  });

  it('invalidates links and sessions when the email changes', async () => {
    const admin = await world.signedIn('ADMIN', orgWide(a));
    const nurse = await world.signedIn('NURSE', facilityScoped(a));
    await new Browser(app).post('/auth/forgot-password', { email: nurse.user.email });
    const token = await world.linkToken(nurse.user.email, 'password-reset');

    const email = `${randomUUID()}@example.test`;
    await admin.browser.patch(`/users/${nurse.user.id}`, { email, version: 1 });
    const reuse = await new Browser(app).post('/auth/reset-password', {
      token,
      password: 'violet meadow compass 77',
    });
    expect(reuse.status).toBe(400);
    expect((await nurse.browser.get('/auth/me')).status).toBe(401);
    expect((await world.emails(nurse.user.email)).map((e) => e.template)).toContain(
      'email-changed',
    );
  });
});

describe('organization management', () => {
  it('lets the platform administrator build the hierarchy', async () => {
    const { browser } = await world.signedIn('SUPER_ADMIN');
    const slug = `org-${randomUUID()}`;
    const organization = await browser.post('/organizations', {
      name: 'Harbour Care',
      slug,
      contactEmail: '',
    });
    expect(organization.body.data).toMatchObject({ slug, contactEmail: null });
    const facility = await browser.post('/facilities', {
      organizationId: organization.body.data.id,
      code: 'north',
      name: 'North',
      timezone: 'Asia/Colombo',
      capacity: 12,
    });
    expect(facility.body.data.code).toBe('NORTH');
    const branch = await browser.post('/branches', {
      facilityId: facility.body.data.id,
      code: 'A',
      name: 'Wing A',
    });
    expect(branch.body.data.organizationId).toBe(organization.body.data.id);
    const duplicate = await browser.post('/organizations', { name: 'Copy', slug });
    expect(duplicate.body.error.code).toBe('ALREADY_EXISTS');
    const page = await browser.get('/organizations?search=Harbour&pageSize=1');
    expect(page.body.meta.pagination).toMatchObject({ page: 1, pageSize: 1 });
  });

  it('refuses to overwrite a change made by someone else', async () => {
    const { browser } = await world.signedIn('ADMIN', orgWide(a));
    const { version } = (await browser.get(`/branches/${a.branchId}`)).body.data;
    const [first, second] = await Promise.all([
      browser.patch(`/branches/${a.branchId}`, { name: 'First', version }),
      browser.patch(`/branches/${a.branchId}`, { name: 'Second', version }),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 409]);
  });
});
