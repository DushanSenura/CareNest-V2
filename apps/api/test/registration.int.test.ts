import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, ORIGIN, type Tenant, testEnv, World } from './support.js';

let app: NestExpressApplication;
let world: World;
const today = new Date().toISOString().slice(0, 10);
const PDF = Buffer.from('%PDF-1.7\nfictional document\n');
const BASE = '/admissions/registrations';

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

const refused = async (call: PromiseLike<Response>, status: number, code?: string) => {
  const response = await call;
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  if (code) expect(response.body.error.code).toBe(code);
};

async function team() {
  const tenant = await world.tenant();
  const facility = { organizationId: tenant.organizationId, facilityId: tenant.facilityId };
  const [care, branch, manager, caregiver, reception] = await Promise.all([
    world.signedIn('CARE_MANAGER', facility),
    world.signedIn('BRANCH_MANAGER', tenant),
    world.signedIn('FACILITY_MANAGER', facility),
    world.signedIn('CAREGIVER', tenant),
    world.signedIn('RECEPTIONIST', tenant),
  ]);
  return { tenant, care, branch, manager, caregiver, reception };
}

const start = (browser: Browser, tenant: Tenant, lastName = `Fictional-${randomUUID()}`) =>
  browser.post(BASE, {
    facilityId: tenant.facilityId,
    branchId: tenant.branchId,
    firstName: 'Amara',
    lastName: lastName.slice(0, 40),
  });

async function version(browser: Browser, id: string): Promise<number> {
  return (await ok(browser.get(`${BASE}/${id}`))).version;
}

async function step(browser: Browser, id: string, key: string, data: object) {
  return ok(
    browser.patch(`${BASE}/${id}/steps/${key}`, { version: await version(browser, id), data }),
  );
}

async function complete(browser: Browser, id: string, lastName: string, caregiverId: string) {
  await step(browser, id, 'personal', {
    firstName: 'Amara',
    lastName,
    dateOfBirth: '1941-03-09',
    nationalId: `NIC-${lastName}`,
  });
  await step(browser, id, 'family', {
    guardians: [{ name: 'Nimal Fictional', relationship: 'SON', phone: '+94 11 000 0000' }],
    members: [{ name: 'Kamala Fictional', relationship: 'DAUGHTER', isEmergency: true }],
  });
  await step(browser, id, 'admission', {
    admissionType: 'PERMANENT_RESIDENCE',
    requestedStartOn: today,
  });
  await step(browser, id, 'medical', { conditionStatus: 'HISTORY_UNKNOWN' });
  await step(browser, id, 'medication', {
    allergyStatus: 'ALLERGIES_LISTED',
    allergies: [{ substance: 'Peanut', category: 'FOOD', severity: 'SEVERE' }],
  });
  await step(browser, id, 'care', {
    careRequirements: 'Help with bathing.',
  });
  await step(browser, id, 'consent', {
    consents: [{ type: 'CARE', decision: 'GRANTED', givenBy: 'Amara', effectiveOn: today }],
  });
}

function upload(browser: Browser, id: string, category: string) {
  return request(app.getHttpServer())
    .post(`/api/v1/admissions/applications/${id}/documents`)
    .set({
      origin: ORIGIN,
      cookie: [...browser.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
      'x-csrf-token': browser.cookies.get('cn_csrf') ?? '',
    })
    .field('category', category)
    .field('title', 'Fictional report')
    .attach('file', PDF, 'report.pdf');
}

describe('resident registration', () => {
  it('is open to the registering roles only, within their own place', async () => {
    const people = await team();
    for (const person of [people.care, people.branch, people.manager]) {
      await ok(start(person.browser, people.tenant), 201);
    }
    await refused(start(people.caregiver.browser, people.tenant), 403);
    await refused(start(people.reception.browser, people.tenant), 403);

    const other = await team();
    const { id } = await ok(start(people.care.browser, people.tenant), 201);
    await refused(other.care.browser.get(`${BASE}/${id}`), 404);
    await refused(start(other.care.browser, people.tenant), 404);

    const wing = await world.prisma.branch.create({
      data: {
        organizationId: people.tenant.organizationId,
        facilityId: people.tenant.facilityId,
        code: randomUUID().slice(0, 8).toUpperCase(),
        name: 'Other wing',
      },
    });
    await refused(start(people.branch.browser, { ...people.tenant, branchId: wing.id }), 403);
  });

  it('saves drafts, validates steps and refuses stale or foreign changes', async () => {
    const people = await team();
    const other = await team();
    const { browser } = people.care;
    const { id } = await ok(start(browser, people.tenant), 201);
    const save = (key: string, data: object, at = 1) =>
      browser.patch(`${BASE}/${id}/steps/${key}`, { version: at, data });

    await refused(
      save('personal', { firstName: 'A', lastName: 'B', dateOfBirth: '2999-01-01' }),
      400,
    );
    await refused(save('medical', { invented: 'x' }), 400);
    await refused(
      save('care', { team: [{ careRole: 'PRIMARY_CAREGIVER', userId: other.caregiver.user.id }] }),
      400,
    );
    await refused(save('accommodation', { bedId: randomUUID() }), 400);
    await refused(save('financial', { payerName: 'Someone' }), 409, 'STEP_LOCKED');

    await ok(save('mental', { orientation: 'Knows the day.' }));
    await refused(save('mental', { orientation: 'Stale' }), 409, 'VERSION_CONFLICT');
    const draft = await ok(browser.get(`${BASE}/${id}`));
    expect(draft.data.mental.orientation).toBe('Knows the day.');
    expect(draft.visible).not.toContain('financial');
    expect(draft.gaps.length).toBeGreaterThan(0);

    await refused(
      browser.post(`/admissions/applications/${id}/submit`, { version: draft.version }),
      400,
    );
  });

  it('keeps intake documents to those who may see them', async () => {
    const people = await team();
    const { id } = await ok(start(people.care.browser, people.tenant), 201);
    const document = await ok(upload(people.care.browser, id, 'MEDICAL_REPORT'), 201);
    await refused(upload(people.care.browser, id, 'FINANCIAL'), 403);
    await ok(people.care.browser.get(`/admissions/applications/${id}/documents`));
    const nurse = await world.signedIn('NURSE', people.tenant);
    await refused(nurse.browser.get(`/documents/${document.id}/download`), 404);
    await refused(people.reception.browser.get(`/documents/${document.id}/download`), 403);
  });

  it('takes a registration through approval to a resident on Daily care', async () => {
    const people = await team();
    const { care, manager, caregiver } = people;
    const lastName = `Fictional-${randomUUID().slice(0, 8)}`;
    const { id } = await ok(start(care.browser, people.tenant, lastName), 201);
    await complete(care.browser, id, lastName, caregiver.user.id);
    const path = `/admissions/applications/${id}`;

    await ok(care.browser.post(`${path}/submit`, { version: await version(care.browser, id) }));
    // Submission puts the person on the Residents page, awaiting admission.
    const waiting = await ok(people.branch.browser.get(`/residents?search=${lastName}`));
    expect(waiting).toMatchObject([{ status: 'PENDING_ADMISSION' }]);
    // Managers keep editing, and the change reaches the resident record.
    await step(people.manager.browser, id, 'personal', {
      firstName: 'Amara',
      lastName,
      preferredName: 'Ammi',
      dateOfBirth: '1941-03-09',
      nationalId: `NIC-${lastName}`,
    });
    const synced = await ok(people.manager.browser.get(`/residents/${waiting[0].id}`));
    expect(synced.preferredName).toBe('Ammi');
    await refused(
      care.browser.patch(`${BASE}/${id}/steps/mental`, {
        version: await version(care.browser, id),
        data: {},
      }),
      409,
      'STEP_LOCKED',
    );
    await ok(
      care.browser.post(`${path}/assessments`, {
        version: await version(care.browser, id),
        careLevel: 'MEDIUM',
        recommendation: 'ACCEPT',
        notes: 'Fictional assessment',
        assessedOn: today,
      }),
      201,
    );
    const approve = { version: await version(care.browser, id) };
    await refused(care.browser.post(`${path}/approve`, approve), 403);
    await ok(manager.browser.post(`${path}/approve`, approve));
    await refused(manager.browser.post(`${path}/approve`, approve), 409);

    const admit = { version: await version(care.browser, id) };
    await ok(manager.browser.post(`${path}/admit`, admit));
    await refused(manager.browser.post(`${path}/admit`, admit), 409);

    const done = await ok(manager.browser.get(`${BASE}/${id}`));
    expect(done.status).toBe('ADMITTED');
    expect(done.confirmation).toMatchObject({ admittedOn: today, role: 'FACILITY_MANAGER' });
    expect(done.confirmation.by).toContain('FACILITY_MANAGER');
    // Opening the resident record, unlike daily care, still follows a caregiver's assignment.
    await world.prisma.residentAssignment.create({
      data: {
        residentId: done.resident.id,
        userId: caregiver.user.id,
        careRole: 'CAREGIVER',
        assignedById: manager.user.id,
      },
    });
    const resident = await ok(caregiver.browser.get(`/residents/${done.resident.id}`));
    expect(resident.careRequirements).toContain('not clinically verified: Peanut');
    expect(resident.contacts).toHaveLength(2);
    const board = await ok(caregiver.browser.get('/daily-reports?pageSize=50'));
    expect(board.rows.map((row: { id: string }) => row.id)).toContain(done.resident.id);
    expect(await world.prisma.resident.count({ where: { lastName } })).toBe(1);
    expect(await world.prisma.allergy.count({ where: { residentId: done.resident.id } })).toBe(0);

    // A family login, created afterwards, sees this resident and nobody else.
    await world.prisma.residentConsent.create({
      data: {
        residentId: done.resident.id,
        type: 'INFORMATION_SHARING',
        decision: 'GRANTED',
        givenBy: 'Amara',
        effectiveOn: new Date(`${today}T00:00:00Z`),
        recordedById: care.user.id,
      },
    });
    const email = `${randomUUID()}@example.test`;
    const account = await ok(
      care.browser.post('/family-access/links', {
        residentId: done.resident.id,
        firstName: 'Nimal',
        lastName: 'Fictional',
        email,
        relationship: 'Son',
        basis: 'RESIDENT_CONSENT',
        scopes: ['WELLBEING'],
      }),
      201,
    );
    const family = new Browser(app);
    await ok(family.login(email, account.temporaryPassword));
    await ok(
      family.post('/auth/change-password', {
        currentPassword: account.temporaryPassword,
        newPassword: 'a fictional family passphrase 7',
      }),
    );
    const mine = await ok(family.get('/family/residents'));
    expect(mine).toHaveLength(1);
    await refused(family.get(`/residents/${done.resident.id}`), 403);
    await refused(family.get(`${BASE}/${id}`), 403);

    const intake = await ok(caregiver.browser.get(`${BASE}/by-resident/${done.resident.id}`));
    expect(intake.visible).toContain('care');
    expect(intake.visible).not.toContain('medical');
    expect(intake.visible).not.toContain('financial');
    expect(intake.data.family).toBeUndefined();
  });

  it('asks for possible duplicates to be reviewed before submission', async () => {
    const people = await team();
    const { browser } = people.care;
    const lastName = `Fictional-${randomUUID().slice(0, 8)}`;
    const first = await ok(start(browser, people.tenant, lastName), 201);
    await complete(browser, first.id, lastName, people.caregiver.user.id);
    const second = await ok(start(browser, people.tenant, lastName), 201);
    await complete(browser, second.id, lastName, people.caregiver.user.id);

    const submit = async () =>
      browser.post(`/admissions/applications/${second.id}/submit`, {
        version: await version(browser, second.id),
      });
    await refused(submit(), 409, 'DUPLICATE_REVIEW_REQUIRED');
    const matches = await ok(browser.get(`${BASE}/${second.id}/duplicates`));
    expect(matches).toHaveLength(1);
    await ok(
      browser.post(`${BASE}/${second.id}/duplicates/review`, {
        version: await version(browser, second.id),
        note: 'A different person.',
      }),
    );
    await ok(submit());
  });

  it('deletes a draft with its files, and nothing that was submitted', async () => {
    const people = await team();
    const { browser } = people.care;
    const lastName = `Fictional-${randomUUID().slice(0, 8)}`;
    const { id } = await ok(start(browser, people.tenant, lastName), 201);
    await ok(upload(browser, id, 'MEDICAL_REPORT'), 201);
    const path = `/admissions/applications/${id}`;
    const current = `${path}?version=${await version(browser, id)}`;

    await refused(people.reception.browser.delete(current), 403);
    await refused((await team()).care.browser.delete(current), 404);
    await refused(browser.delete(`${path}?version=99`), 409, 'VERSION_CONFLICT');
    await ok(browser.delete(current));
    await refused(browser.get(path), 404);
    expect(await world.prisma.residentDocument.count({ where: { applicationId: id } })).toBe(0);

    const kept = await ok(start(browser, people.tenant, `${lastName}b`), 201);
    await complete(browser, kept.id, `${lastName}b`, people.caregiver.user.id);
    const at = await version(browser, kept.id);
    await ok(browser.post(`/admissions/applications/${kept.id}/submit`, { version: at }));
    await refused(
      browser.delete(`/admissions/applications/${kept.id}?version=${at + 1}`),
      409,
      'NOT_DELETABLE',
    );
  });

  it('deletes a withdrawn application and keeps the archived resident and documents', async () => {
    const people = await team();
    const { browser } = people.care;
    const lastName = `Fictional-${randomUUID().slice(0, 8)}`;
    const { id } = await ok(start(browser, people.tenant, lastName), 201);
    await complete(browser, id, lastName, people.caregiver.user.id);
    await ok(upload(browser, id, 'MEDICAL_REPORT'), 201);
    const path = `/admissions/applications/${id}`;
    await ok(browser.post(`${path}/submit`, { version: await version(browser, id) }));
    await ok(
      browser.post(`${path}/withdraw`, {
        version: await version(browser, id),
        reason: 'Chose another residence.',
      }),
    );
    const { residentId } = await world.prisma.admissionApplication.findUniqueOrThrow({
      where: { id },
    });
    const documents = await world.prisma.residentDocument.count({ where: { applicationId: id } });
    expect(documents).toBeGreaterThan(0);

    await ok(browser.delete(`${path}?version=${await version(browser, id)}`));
    await refused(browser.get(path), 404);
    const resident = await world.prisma.resident.findUniqueOrThrow({
      where: { id: residentId! },
    });
    expect(resident.status).toBe('ARCHIVED');
    expect(
      await world.prisma.residentDocument.count({ where: { residentId, applicationId: null } }),
    ).toBe(documents);
    expect(
      await world.prisma.auditLog.count({
        where: { action: 'admission.withdrawn_deleted', resourceId: id },
      }),
    ).toBe(1);
  });

  it('exports a PDF and records it', async () => {
    const people = await team();
    const { id } = await ok(start(people.manager.browser, people.tenant), 201);
    const response = await people.manager.browser.get(`${BASE}/${id}/pdf`);
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe('application/pdf');
    expect(
      await world.prisma.auditLog.count({
        where: { action: 'registration.exported', resourceId: id },
      }),
    ).toBe(1);
    await refused(people.caregiver.browser.get(`${BASE}/${id}/pdf`), 403);
  });
});
