import type { NestExpressApplication } from '@nestjs/platform-express';
import { hasPermission, type Permission, ROLES } from '@carenest/permissions';
import { randomUUID } from 'node:crypto';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Browser, createTestApp, ORIGIN, type Tenant, testEnv, World } from './support.js';

let app: NestExpressApplication;
let world: World;
let a: Tenant;
let b: Tenant;
const id = '0b0f7d43-3f0e-4b8e-9d35-4a0f2f1b6a11';
const today = new Date().toISOString().slice(0, 10);
const PDF = Buffer.from('%PDF-1.7\nfictional document\n');

beforeAll(async () => {
  app = await createTestApp(testEnv());
  world = new World(app);
  a = await world.tenant();
  b = await world.tenant();
});
afterAll(() => app.close());

const facilityOf = (t: Tenant) => ({
  organizationId: t.organizationId,
  facilityId: t.facilityId,
});

/** The people involved in one facility's admissions. */
async function team(tenant: Tenant) {
  const [admin, manager, reception] = await Promise.all([
    world.signedIn('ADMIN', { organizationId: tenant.organizationId }),
    world.signedIn('CARE_MANAGER', facilityOf(tenant)),
    world.signedIn('RECEPTIONIST', tenant),
  ]);
  return { admin, manager, reception };
}

const applicant = (tenant: Tenant) => ({
  facilityId: tenant.facilityId,
  branchId: tenant.branchId,
  firstName: 'Amara',
  lastName: `Fictional-${randomUUID().slice(0, 6)}`,
  dateOfBirth: '1941-03-09',
  gender: 'FEMALE',
  contactName: 'Nimal Fictional',
  contactRelationship: 'Son',
  contactPhone: '+94 11 000 0000',
});

const ok = async (call: PromiseLike<Response>, status = 200) => {
  const response = await call;
  expect(response.status, JSON.stringify(response.body.error)).toBe(status);
  return response.body.data;
};

const applicationOf = async (browser: Browser, applicationId: string) =>
  ok(browser.get(`/admissions/applications/${applicationId}`));

/** Takes a new application as far as approval, and returns it. */
async function approved(tenant: Tenant, people: Awaited<ReturnType<typeof team>>) {
  const { admin, manager, reception } = people;
  const created = await ok(
    reception.browser.post('/admissions/applications', applicant(tenant)),
    201,
  );
  const path = `/admissions/applications/${created.id}`;
  await ok(reception.browser.post(`${path}/submit`, { version: 1 }));
  await ok(
    manager.browser.post(`${path}/assessments`, {
      version: 2,
      careLevel: 'MEDIUM',
      recommendation: 'ACCEPT',
      notes: 'Fictional assessment',
      assessedOn: today,
    }),
    201,
  );
  await ok(admin.browser.post(`${path}/approve`, { version: 3 }));
  return applicationOf(admin.browser, created.id);
}

const consent = (browser: Browser, residentId: string, decision = 'GRANTED') =>
  ok(
    browser.post(`/residents/${residentId}/consents`, {
      type: 'CARE',
      decision,
      givenBy: 'Amara Fictional',
      effectiveOn: today,
    }),
    201,
  );

async function admitted(tenant: Tenant, people: Awaited<ReturnType<typeof team>>) {
  const application = await approved(tenant, people);
  await consent(people.admin.browser, application.resident.id);
  await ok(
    people.admin.browser.post(`/admissions/applications/${application.id}/admit`, {
      version: application.version,
    }),
  );
  return application.resident.id as string;
}

function upload(
  browser: Browser,
  path: string,
  fields: Record<string, string>,
  file: Buffer = PDF,
  name = 'record.pdf',
) {
  const call = request(app.getHttpServer())
    .post(`/api/v1${path}`)
    .set({
      origin: ORIGIN,
      cookie: [...browser.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
      'x-csrf-token': browser.cookies.get('cn_csrf') ?? '',
    });
  for (const [key, value] of Object.entries(fields)) call.field(key, value);
  return call.attach('file', file, name);
}

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
const ROUTES: [Method, string, Permission[]][] = [
  ['get', '/residents', ['residents.read', 'residents.read_directory']],
  ['get', `/residents/${id}`, ['residents.read']],
  ['get', `/residents/${id}/timeline`, ['residents.read']],
  ['patch', `/residents/${id}`, ['residents.update']],
  ['post', `/residents/${id}/contacts`, ['residents.update']],
  ['delete', `/residents/${id}/contacts/${id}?version=1`, ['residents.update']],
  ['post', `/residents/${id}/consents`, ['residents.update']],
  ['get', `/residents/${id}/carers`, ['residents.assign_staff']],
  ['post', `/residents/${id}/assignments`, ['residents.assign_staff']],
  ['delete', `/residents/${id}/assignments/${id}`, ['residents.assign_staff']],
  ['post', `/residents/${id}/status`, ['residents.change_status']],
  ['post', `/residents/${id}/deactivate`, ['residents.deactivate']],
  ['post', `/residents/${id}/reactivate`, ['residents.deactivate']],
  ['post', `/residents/${id}/transfer`, ['residents.change_status']],
  ['post', `/residents/${id}/discharge`, ['residents.change_status']],
  ['get', '/admissions/enquiries', ['admissions.read', 'admission_enquiries.manage']],
  ['post', '/admissions/enquiries', ['admission_enquiries.manage']],
  ['patch', `/admissions/enquiries/${id}`, ['admission_enquiries.manage']],
  ['get', '/admissions/applications', ['admissions.read']],
  ['get', `/admissions/applications/${id}`, ['admissions.read']],
  ['post', '/admissions/applications', ['admissions.create']],
  ['patch', `/admissions/applications/${id}`, ['admissions.create']],
  ['post', `/admissions/applications/${id}/submit`, ['admissions.create']],
  ['post', `/admissions/applications/${id}/assessments`, ['assessments.create']],
  ['post', `/admissions/applications/${id}/approve`, ['admissions.approve']],
  ['post', `/admissions/applications/${id}/reject`, ['admissions.approve']],
  ['post', `/admissions/applications/${id}/withdraw`, ['admissions.create']],
  ['post', `/admissions/applications/${id}/admit`, ['admissions.approve']],
  ['delete', `/admissions/applications/${id}?version=1`, ['residents.register']],
  ['get', `/residents/${id}/documents`, ['documents.read']],
  ['post', `/residents/${id}/documents`, ['documents.upload']],
  ['get', `/admissions/applications/${id}/documents`, ['documents.read']],
  ['get', `/documents/${id}/download`, ['documents.read']],
  ['post', `/documents/${id}/archive`, ['documents.upload']],
  ['get', '/operations/departments', ['facilities.read', 'branches.read']],
  ['post', '/operations/departments', ['facilities.manage']],
  ['patch', `/operations/departments/${id}`, ['facilities.manage']],
  ['get', '/operations/services', ['facilities.read', 'branches.read']],
  ['post', '/operations/services', ['facilities.manage']],
  ['get', `/operations/facilities/${id}/staff`, ['facilities.manage']],
  ['put', `/operations/facilities/${id}/settings`, ['facility_settings.manage']],
  ['get', '/operations/organization', ['organization_profile.manage']],
  ['patch', '/operations/organization', ['organization_profile.manage']],
];

describe('resident and operations authorization', () => {
  it.each(ROLES)('%s reaches only what its permissions allow', async (role) => {
    const scope = role === 'SUPER_ADMIN' ? {} : a;
    const { browser } = await world.signedIn(role, scope);
    for (const [method, path, permissions] of ROUTES) {
      const response = await browser.send(method, path);
      const allowed = permissions.some((permission) => hasPermission(role, permission));
      expect(response.status === 403, `${role} ${method} ${path}: ${response.status}`).toBe(
        !allowed,
      );
    }
  });
});

describe('admission workflow', () => {
  it('runs from enquiry to admission with separate responsibilities', async () => {
    const tenant = await world.tenant();
    const people = await team(tenant);
    const { admin, manager, reception } = people;
    const enquiry = await ok(
      reception.browser.post('/admissions/enquiries', {
        facilityId: tenant.facilityId,
        branchId: tenant.branchId,
        prospectiveName: 'Amara Fictional',
        contactName: 'Nimal Fictional',
        contactPhone: '+94 11 000 0000',
      }),
      201,
    );
    expect(enquiry.reference).toMatch(/^ENQ-\d{4}-0001$/);

    // Reception may not record care needs.
    const refused = await reception.browser.post('/admissions/applications', {
      ...applicant(tenant),
      careRequirements: 'Fictional need',
    });
    expect(refused.status).toBe(403);

    const created = await ok(
      reception.browser.post('/admissions/applications', {
        facilityId: tenant.facilityId,
        branchId: tenant.branchId,
        enquiryId: enquiry.id,
        firstName: 'Amara',
        lastName: 'Fictional',
      }),
      201,
    );
    expect(created.reference).toMatch(/^ADM-\d{4}-0001$/);
    const path = `/admissions/applications/${created.id}`;
    // The enquiry cannot be used twice.
    const again = await reception.browser.post('/admissions/applications', {
      ...applicant(tenant),
      enquiryId: enquiry.id,
    });
    expect(again.body.error.code).toBe('ENQUIRY_UNAVAILABLE');

    const incomplete = await reception.browser.post(`${path}/submit`, { version: 1 });
    expect(incomplete.body.error.code).toBe('APPLICATION_INCOMPLETE');
    await ok(admin.browser.patch(path, { ...draft(), version: 1 }));
    const stale = await admin.browser.patch(path, { ...draft(), version: 1 });
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
    await ok(reception.browser.post(`${path}/submit`, { version: 2 }));
    // A submitted application is no longer editable.
    expect((await admin.browser.patch(path, { ...draft(), version: 3 })).status).toBe(409);

    // Approval needs an assessment first.
    const early = await admin.browser.post(`${path}/approve`, { version: 3 });
    expect(early.body.error.code).toBe('INVALID_TRANSITION');
    await ok(
      manager.browser.post(`${path}/assessments`, {
        version: 3,
        careLevel: 'HIGH',
        recommendation: 'ACCEPT',
        notes: 'Fictional assessment',
        assessedOn: today,
      }),
      201,
    );

    const forReception = await applicationOf(reception.browser, created.id);
    expect(forReception).not.toHaveProperty('careRequirements');
    expect(forReception).not.toHaveProperty('assessments');
    const forAdmin = await applicationOf(admin.browser, created.id);
    expect(forAdmin.assessments).toHaveLength(1);
    expect(forAdmin.careRequirements).toBe('Fictional care need');

    await ok(admin.browser.post(`${path}/approve`, { version: 4 }));
    const application = await applicationOf(admin.browser, created.id);
    expect(application.resident.status).toBe('PENDING_ADMISSION');
    expect(application.resident.reference).toMatch(/^RES-\d{4}-0001$/);

    const noConsent = await admin.browser.post(`${path}/admit`, { version: 5 });
    expect(noConsent.body.error.code).toBe('CONSENT_REQUIRED');
    await consent(admin.browser, application.resident.id);
    await ok(admin.browser.post(`${path}/admit`, { version: 5 }));

    const resident = await ok(admin.browser.get(`/residents/${application.resident.id}`));
    expect(resident.status).toBe('ACTIVE');
    expect(resident.contacts[0]).toMatchObject({ name: 'Nimal Fictional', isEmergency: true });
    const final = await applicationOf(admin.browser, created.id);
    expect(final.events.map((event: { status: string }) => event.status)).toEqual([
      'DRAFT',
      'SUBMITTED',
      'ASSESSED',
      'APPROVED',
      'ADMITTED',
    ]);

    // The audit trail identifies records without naming people or describing care.
    const audit = await world.prisma.auditLog.findMany({
      where: { organizationId: tenant.organizationId },
    });
    expect(audit.map((entry) => entry.action)).toContain('admission.admitted');
    expect(JSON.stringify(audit.map((entry) => entry.metadata))).not.toMatch(/Amara|care need/);
  });

  it('rejects, withdraws and releases the pending record', async () => {
    const tenant = await world.tenant();
    const people = await team(tenant);
    const application = await approved(tenant, people);
    const path = `/admissions/applications/${application.id}`;
    const body = { version: application.version, reason: 'Family changed plans' };
    expect((await people.reception.browser.post(`${path}/withdraw`, body)).status).toBe(403);
    await ok(people.admin.browser.post(`${path}/withdraw`, body));
    const resident = await ok(people.admin.browser.get(`/residents/${application.resident.id}`));
    expect(resident.status).toBe('ARCHIVED');
  });

  it('never exceeds the facility capacity', async () => {
    const tenant = await world.tenant();
    await world.prisma.facility.update({
      where: { id: tenant.facilityId },
      data: { capacity: 1 },
    });
    const people = await team(tenant);
    const [first, second] = [await approved(tenant, people), await approved(tenant, people)];
    for (const application of [first, second]) {
      await consent(people.admin.browser, application.resident.id);
    }
    const results = await Promise.all(
      [first, second].map((application) =>
        people.admin.browser.post(`/admissions/applications/${application.id}/admit`, {
          version: application.version,
        }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409)!.body.error.code).toBe('FACILITY_FULL');
  });

  it('respects closed admissions and the subscription resident limit', async () => {
    const tenant = await world.tenant();
    const people = await team(tenant);
    await ok(
      people.admin.browser.put(`/operations/facilities/${tenant.facilityId}/settings`, {
        admissionsOpen: false,
        version: 0,
      }),
    );
    const closed = await people.reception.browser.post(
      '/admissions/applications',
      applicant(tenant),
    );
    expect(closed.body.error.code).toBe('ADMISSIONS_CLOSED');
    await ok(
      people.admin.browser.put(`/operations/facilities/${tenant.facilityId}/settings`, {
        admissionsOpen: true,
        version: 1,
      }),
    );

    const plan = await world.prisma.subscriptionPlan.create({
      data: {
        code: `R-${randomUUID().slice(0, 8)}`,
        name: 'One resident',
        maxResidents: 1,
        monthlyPrice: '1',
        currency: 'USD',
      },
    });
    await world.prisma.organizationSubscription.create({
      data: {
        organizationId: tenant.organizationId,
        planId: plan.id,
        status: 'ACTIVE',
        startsOn: new Date(),
      },
    });
    await approved(tenant, people);
    await expect(approved(tenant, people)).rejects.toThrow(/PLAN_LIMIT_REACHED/);
  });
});

const draft = () => ({
  firstName: 'Amara',
  lastName: 'Fictional',
  dateOfBirth: '1941-03-09',
  gender: 'FEMALE',
  careRequirements: 'Fictional care need',
  contactName: 'Nimal Fictional',
  contactRelationship: 'Son',
  contactPhone: '+94 11 000 0000',
});

describe('resident access', () => {
  it('stays inside the tenant and the role', async () => {
    const tenant = await world.tenant();
    const people = await team(tenant);
    const residentId = await admitted(tenant, people);
    await world.prisma.resident.update({
      where: { id: residentId },
      data: { nationalId: 'FICTIONAL-ID-1' },
    });
    const outsider = await world.signedIn('ADMIN', { organizationId: b.organizationId });
    expect((await outsider.browser.get(`/residents/${residentId}`)).status).toBe(404);
    expect((await outsider.browser.get('/residents')).body.data).toEqual(
      expect.not.arrayContaining([expect.objectContaining({ id: residentId })]),
    );
    expect((await outsider.browser.get(`/residents/${residentId}/timeline`)).status).toBe(404);

    // Another facility of the same organization is just as closed to facility staff.
    const other = await world.facility(tenant.organizationId);
    const neighbour = await world.signedIn('NURSE', {
      organizationId: tenant.organizationId,
      facilityId: other.facilityId,
    });
    expect((await neighbour.browser.get(`/residents/${residentId}`)).status).toBe(404);

    // Field-level rules.
    const nurse = await world.signedIn('NURSE', facilityOf(tenant));
    const forNurse = await ok(nurse.browser.get(`/residents/${residentId}`));
    expect(forNurse).not.toHaveProperty('nationalId');
    expect(forNurse).not.toHaveProperty('applications.0');
    const forAdmin = await ok(people.admin.browser.get(`/residents/${residentId}`));
    expect(forAdmin.nationalId).toBe('FICTIONAL-ID-1');

    // The directory carries names and places only.
    const directory = await ok(people.reception.browser.get('/residents'));
    expect(directory).toHaveLength(1);
    expect(Object.keys(directory[0]).sort()).toEqual([
      'branch',
      'facility',
      'firstName',
      'id',
      'lastName',
      'preferredName',
      'reference',
      'status',
    ]);
    expect((await people.reception.browser.get(`/residents/${residentId}`)).status).toBe(403);
  });

  it('lists other current residents for a caregiver in outline only', async () => {
    const tenant = await world.tenant();
    const people = await team(tenant);
    const mine = await admitted(tenant, people);
    const other = await admitted(tenant, people);
    const caregiver = await world.signedIn('CAREGIVER', facilityOf(tenant));
    const elsewhere = await world.signedIn('CAREGIVER', facilityOf(b));
    await ok(
      people.manager.browser.post(`/residents/${mine}/assignments`, {
        userId: caregiver.user.id,
        careRole: 'CAREGIVER',
      }),
      201,
    );

    const all = await ok(caregiver.browser.get('/residents?reach=all'));
    expect(
      Object.fromEntries(all.map((r: { id: string; assigned: boolean }) => [r.id, r.assigned])),
    ).toEqual({ [mine]: true, [other]: false });
    expect(Object.keys(all[0]).sort()).toEqual([
      'assigned',
      'branch',
      'facility',
      'firstName',
      'id',
      'lastName',
      'preferredName',
      'reference',
      'room',
      'status',
    ]);
    // Pickers and every record keep to the assigned residents.
    const assigned = await ok(caregiver.browser.get('/residents'));
    expect(assigned.map((r: { id: string }) => r.id)).toEqual([mine]);
    expect((await caregiver.browser.get(`/residents/${other}`)).status).toBe(404);
    expect((await caregiver.browser.get(`/residents/${other}/timeline`)).status).toBe(404);
    // Daily reports need no assignment.
    await ok(caregiver.browser.post('/daily-reports', { residentId: other }), 201);
    const outside = await ok(elsewhere.browser.get('/residents?reach=all'));
    expect(outside.map((r: { id: string }) => r.id)).not.toContain(other);
  });

  it('shows a caregiver only the people assigned to them', async () => {
    const tenant = await world.tenant();
    const people = await team(tenant);
    const residentId = await admitted(tenant, people);
    const caregiver = await world.signedIn('CAREGIVER', facilityOf(tenant));
    expect((await caregiver.browser.get('/residents')).body.data).toEqual([]);
    expect((await caregiver.browser.get(`/residents/${residentId}`)).status).toBe(404);

    const options = await ok(people.manager.browser.get(`/residents/${residentId}/carers`));
    expect(options.map((o: { id: string }) => o.id)).toContain(caregiver.user.id);
    const wrongRole = await people.manager.browser.post(`/residents/${residentId}/assignments`, {
      userId: caregiver.user.id,
      careRole: 'NURSE',
    });
    expect(wrongRole.status).toBe(400);
    const assignment = { userId: caregiver.user.id, careRole: 'PRIMARY_CAREGIVER' };
    await ok(people.manager.browser.post(`/residents/${residentId}/assignments`, assignment), 201);
    const twice = await people.manager.browser.post(
      `/residents/${residentId}/assignments`,
      assignment,
    );
    expect(twice.body.error.code).toBe('ALREADY_ASSIGNED');

    const detail = await ok(caregiver.browser.get(`/residents/${residentId}`));
    expect(detail.assignments).toHaveLength(1);
    await ok(
      people.manager.browser.delete(
        `/residents/${residentId}/assignments/${detail.assignments[0].id}`,
      ),
    );
    expect((await caregiver.browser.get(`/residents/${residentId}`)).status).toBe(404);
  });
});

describe('resident lifecycle', () => {
  it('records transfers and discharge, then closes the record', async () => {
    const tenant = await world.tenant();
    const people = await team(tenant);
    const residentId = await admitted(tenant, people);
    const path = `/residents/${residentId}`;
    const caregiver = await world.signedIn('CAREGIVER', facilityOf(tenant));
    await ok(
      people.admin.browser.post(`${path}/assignments`, {
        userId: caregiver.user.id,
        careRole: 'CAREGIVER',
      }),
      201,
    );
    const version = async () => (await ok(people.admin.browser.get(path))).version;

    const impossible = await people.admin.browser.post(`${path}/status`, {
      status: 'ARCHIVED',
      reason: 'Not possible',
      effectiveOn: today,
      version: await version(),
    });
    expect(impossible.body.error.code).toBe('INVALID_TRANSITION');
    await ok(
      people.admin.browser.post(`${path}/status`, {
        status: 'HOSPITALIZED',
        reason: 'Fictional admission to hospital',
        effectiveOn: today,
        version: await version(),
      }),
      201,
    );

    const foreign = await people.admin.browser.post(`${path}/transfer`, {
      facilityId: b.facilityId,
      reason: 'Another tenant',
      effectiveOn: today,
      version: await version(),
    });
    expect(foreign.status).toBe(404);
    const destination = await world.facility(tenant.organizationId);
    await ok(
      people.admin.browser.post(`${path}/transfer`, {
        facilityId: destination.facilityId,
        reason: 'Closer to family',
        effectiveOn: today,
        version: await version(),
      }),
      201,
    );
    // The old facility's staff lose access.
    expect((await caregiver.browser.get(path)).status).toBe(404);
    expect((await people.reception.browser.get('/residents')).body.data).toEqual([]);

    await ok(
      people.admin.browser.post(`${path}/discharge`, {
        dischargedOn: today,
        destination: 'Home',
        reason: 'Fictional recovery',
        version: await version(),
      }),
      201,
    );
    const detail = await ok(people.admin.browser.get(path));
    expect(detail).toMatchObject({ status: 'DISCHARGED', assignments: [] });
    expect(detail.discharge.destination).toBe('Home');
    const late = await people.admin.browser.post(`${path}/consents`, {
      type: 'PHOTOGRAPHY',
      decision: 'GRANTED',
      givenBy: 'Someone',
      effectiveOn: today,
    });
    // Admins and the facility and branch managers may correct a record at any time.
    expect(late.status, JSON.stringify(late.body.error)).toBe(201);

    const timeline = await ok(people.admin.browser.get(`${path}/timeline`));
    expect(new Set(timeline.map((entry: { kind: string }) => entry.kind))).toEqual(
      new Set(['STATUS', 'TRANSFER', 'CONSENT', 'ASSIGNMENT']),
    );
  });

  it('deactivates a resident off the list and reactivates them', async () => {
    const tenant = await world.tenant();
    const people = await team(tenant);
    const id = await admitted(tenant, people);
    const { browser } = people.admin;
    const path = `/residents/${id}`;
    const change = async (step: 'deactivate' | 'reactivate') =>
      browser.post(`${path}/${step}`, {
        reason: 'Fictional reason.',
        version: (await ok(browser.get(path))).version,
      });
    const listed = async (query: string) =>
      (await ok(browser.get(`/residents?pageSize=100${query}`))).map(
        (row: { id: string }) => row.id,
      );

    expect((await change('reactivate')).status).toBe(409);
    await ok(change('deactivate'), 201);
    expect(await listed('')).not.toContain(id);
    // An archived filter shows other archived records, not deactivated ones.
    expect(await listed('&status=ARCHIVED')).not.toContain(id);
    expect(await listed('&deactivated=true')).toContain(id);
    expect((await ok(browser.get(path))).status).toBe('ARCHIVED');
    expect(
      await world.prisma.bedAllocation.count({ where: { residentId: id, endsOn: null } }),
    ).toBe(0);
    expect(
      await world.prisma.residentAssignment.count({ where: { residentId: id, endedAt: null } }),
    ).toBe(0);
    expect((await change('deactivate')).status).toBe(409);

    await ok(change('reactivate'), 201);
    expect(await listed('')).toContain(id);
    expect(await listed('&deactivated=true')).not.toContain(id);
    expect(await ok(browser.get(path))).toMatchObject({
      status: 'ACTIVE',
      endedOn: null,
      deactivatedAt: null,
    });
  });

  it('cannot rewrite consent or status history', async () => {
    const tenant = await world.tenant();
    const people = await team(tenant);
    const residentId = await admitted(tenant, people);
    await expect(
      world.prisma.residentConsent.updateMany({
        where: { residentId },
        data: { decision: 'REFUSED' },
      }),
    ).rejects.toThrow();
    await expect(
      world.prisma.residentStatusHistory.deleteMany({ where: { residentId } }),
    ).rejects.toThrow();

    // A withdrawal is a new record; the newest is current.
    await consent(people.admin.browser, residentId, 'WITHDRAWN');
    const detail = await ok(people.admin.browser.get(`/residents/${residentId}`));
    expect(
      detail.consents.map((c: { decision: string; current: boolean }) => [c.decision, c.current]),
    ).toEqual([
      ['WITHDRAWN', true],
      ['GRANTED', false],
    ]);
  });
});

describe('documents', () => {
  it('stores privately, restricts by category and records every download', async () => {
    const tenant = await world.tenant();
    const people = await team(tenant);
    const residentId = await admitted(tenant, people);
    const path = `/residents/${residentId}/documents`;
    const nurse = await world.signedIn('NURSE', facilityOf(tenant));

    const script = await upload(
      people.admin.browser,
      path,
      { category: 'OTHER', title: 'Not a PDF' },
      Buffer.from('<html><script>alert(1)</script>'),
    );
    expect(script.body.error.code).toBe('FILE_REFUSED');
    const huge = await upload(
      people.admin.browser,
      path,
      { category: 'OTHER', title: 'Too large' },
      Buffer.concat([PDF, Buffer.alloc(8 * 1024 * 1024)]),
    );
    expect(huge.status).toBe(413);
    const noCsrf = await upload(people.admin.browser, path, {
      category: 'OTHER',
      title: 'Forged',
    }).set('x-csrf-token', 'wrong');
    expect(noCsrf.status).toBe(403);

    const medicalByManager = await upload(people.manager.browser, path, {
      category: 'MEDICAL_REPORT',
      title: 'Report',
    });
    expect(medicalByManager.status).toBe(403);
    const report = await upload(nurse.browser, path, {
      category: 'MEDICAL_REPORT',
      title: 'Report',
    });
    expect(report.status).toBe(201);
    const reportId = report.body.data.id;
    // Neither listed nor downloadable without access to the category.
    expect((await ok(people.manager.browser.get(path))).length).toBe(0);
    expect((await people.manager.browser.get(`/documents/${reportId}/download`)).status).toBe(404);

    const download = await request(app.getHttpServer())
      .get(`/api/v1/documents/${reportId}/download`)
      .set('cookie', [...nurse.browser.cookies].map(([k, v]) => `${k}=${v}`).join('; '))
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      });
    expect(download.status).toBe(200);
    expect(download.body).toEqual(PDF);
    expect(download.headers['content-disposition']).toContain('attachment');
    expect(download.headers['cache-control']).toBe('no-store');
    expect(
      await world.prisma.auditLog.count({
        where: { action: 'document.downloaded', resourceId: reportId },
      }),
    ).toBe(1);

    const outsider = await world.signedIn('NURSE', facilityOf(b));
    expect((await outsider.browser.get(`/documents/${reportId}/download`)).status).toBe(404);

    const next = await upload(nurse.browser, path, {
      category: 'MEDICAL_REPORT',
      title: 'Report, revised',
      replacesId: reportId,
    });
    expect(next.status).toBe(201);
    await ok(nurse.browser.post(`/documents/${reportId}/archive`, { reason: 'Superseded' }));
    const listed = await ok(nurse.browser.get(path));
    expect(listed.find((d: { id: string }) => d.id === reportId)).toMatchObject({
      replaced: true,
      archivedReason: 'Superseded',
    });
    const stored = await world.prisma.residentDocument.findUniqueOrThrow({
      where: { id: reportId },
    });
    expect(stored.storageKey).not.toContain('record');
  });

  it('follows an application to the resident record', async () => {
    const tenant = await world.tenant();
    const people = await team(tenant);
    const created = await ok(
      people.reception.browser.post('/admissions/applications', applicant(tenant)),
      201,
    );
    const attached = await upload(
      people.admin.browser,
      `/admissions/applications/${created.id}/documents`,
      { category: 'ADMISSION', title: 'Application form' },
    );
    expect(attached.status).toBe(201);
    const path = `/admissions/applications/${created.id}`;
    await ok(people.reception.browser.post(`${path}/submit`, { version: 1 }));
    await ok(
      people.manager.browser.post(`${path}/assessments`, {
        version: 2,
        careLevel: 'LOW',
        recommendation: 'ACCEPT',
        notes: 'Fictional',
        assessedOn: today,
      }),
      201,
    );
    await ok(people.admin.browser.post(`${path}/approve`, { version: 3 }));
    const application = await applicationOf(people.admin.browser, created.id);
    const documents = await ok(
      people.admin.browser.get(`/residents/${application.resident.id}/documents`),
    );
    expect(documents).toHaveLength(1);
  });
});

describe('facility operations', () => {
  it('manages departments, services and settings within scope', async () => {
    const tenant = await world.tenant();
    const manager = await world.signedIn('FACILITY_MANAGER', facilityOf(tenant));
    const outsiderStaff = await world.user('NURSE', facilityOf(b));
    const department = {
      facilityId: tenant.facilityId,
      code: 'care',
      name: 'Care team',
    };
    const badHead = await manager.browser.post('/operations/departments', {
      ...department,
      headUserId: outsiderStaff.id,
    });
    expect(badHead.status).toBe(400);
    const made = await ok(manager.browser.post('/operations/departments', department), 201);
    expect(made.code).toBe('CARE');
    expect((await manager.browser.post('/operations/departments', department)).status).toBe(409);
    expect(
      (
        await manager.browser.post('/operations/departments', {
          ...department,
          facilityId: b.facilityId,
        })
      ).status,
    ).toBe(404);

    const service = { facilityId: tenant.facilityId, name: 'Laundry', category: 'ACCOMMODATION' };
    await ok(manager.browser.post('/operations/services', service), 201);

    const settings = `/operations/facilities/${tenant.facilityId}/settings`;
    const values = { admissionsOpen: true, visitingFrom: '09:00', visitingTo: '18:00' };
    await ok(manager.browser.put(settings, { ...values, version: 0 }));
    expect((await manager.browser.put(settings, { ...values, version: 7 })).status).toBe(409);
    expect(
      (await manager.browser.put(settings, { ...values, visitingTo: '08:00', version: 1 })).status,
    ).toBe(400);

    const summary = await ok(manager.browser.get('/operations/summary'));
    expect(summary).toMatchObject({ facilities: 1, departments: 1, services: 1 });
    // Facility managers take part in admissions, so they see how many are waiting.
    expect(summary.admissions).not.toBeNull();
    expect(summary.capacity[0].occupied).toBe(0);

    const branchManager = await world.signedIn('BRANCH_MANAGER', tenant);
    const scoped = await ok(branchManager.browser.get('/operations/summary'));
    expect(scoped.capacity[0].capacity).toBeNull();
    expect(scoped.branches).toBe(1);
  });

  it('lets only an organization-wide administrator edit the organization profile', async () => {
    const tenant = await world.tenant();
    const wide = await world.signedIn('ADMIN', { organizationId: tenant.organizationId });
    const current = await ok(wide.browser.get('/operations/organization'));
    await ok(
      wide.browser.patch('/operations/organization', {
        name: 'Renamed Fictional Care',
        version: current.version,
      }),
    );
    const status = await wide.browser.patch('/operations/organization', {
      name: 'Renamed',
      status: 'SUSPENDED',
      version: current.version + 1,
    });
    expect(status.status).toBe(400);
    const narrow = await world.signedIn('ADMIN', facilityOf(tenant));
    const refused = await narrow.browser.patch('/operations/organization', {
      name: 'Renamed again',
      version: current.version + 1,
    });
    expect(refused.body.error.code).toBe('OUT_OF_SCOPE');
  });
});
