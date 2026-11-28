import type { NestExpressApplication } from '@nestjs/platform-express';
import { hasPermission, type Permission, ROLES } from '@carenest/permissions';
import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type Tenant, testEnv, World } from './support.js';

let app: NestExpressApplication;
let world: World;
const id = '0b0f7d43-3f0e-4b8e-9d35-4a0f2f1b6a11';

// The test facilities use UTC.
const dayFromNow = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const today = dayFromNow(0);
const date = (value: string) => new Date(`${value}T00:00:00Z`);
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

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
      statusHistory: {
        create: {
          toStatus: 'ACTIVE',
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
  const place = facilityOf(tenant);
  const [nurse, doctor, physio, carer, otherCarer, manager, admin] = await Promise.all([
    world.signedIn('NURSE', place),
    world.signedIn('DOCTOR', place),
    world.signedIn('PHYSIOTHERAPIST', place),
    world.signedIn('CAREGIVER', place),
    world.signedIn('CAREGIVER', place),
    world.signedIn('CARE_MANAGER', place),
    world.signedIn('ADMIN', { organizationId: tenant.organizationId }),
  ]);
  const person = await resident(tenant);
  await world.prisma.residentAssignment.create({
    data: {
      residentId: person.id,
      userId: carer.user.id,
      careRole: 'CAREGIVER',
      assignedById: manager.user.id,
    },
  });
  return { tenant, nurse, doctor, physio, carer, otherCarer, manager, admin, person };
}

type Method = 'get' | 'post' | 'put' | 'patch';
const CLINICAL_READ: Permission[] = [
  'medical_history.read',
  'diagnoses.read',
  'treatment_plans.read',
  'clinical_notes.read',
  'health_reports.read',
  'rehabilitation.read',
];
const CLINICAL_WRITE: Permission[] = [
  'medical_history.manage',
  'diagnoses.manage',
  'treatment_plans.manage',
  'clinical_notes.create',
  'health_reports.create',
  'rehabilitation.manage',
];
const ESCALATIONS: Permission[] = ['clinical_escalations.create', 'clinical_escalations.respond'];
const ROUTES: [Method, string, Permission[]][] = [
  ['get', '/clinical/records', CLINICAL_READ],
  ['get', `/clinical/records/${id}`, CLINICAL_READ],
  ['post', `/clinical/residents/${id}/records`, CLINICAL_WRITE],
  ['put', `/clinical/records/${id}`, CLINICAL_WRITE],
  ['post', `/clinical/records/${id}/sign`, CLINICAL_WRITE],
  ['post', `/clinical/records/${id}/amendments`, CLINICAL_WRITE],
  ['post', `/clinical/records/${id}/review`, ['medical_history.manage']],
  ['get', `/clinical/residents/${id}/allergies`, ['allergies.read']],
  ['post', `/clinical/residents/${id}/allergies`, ['allergies.manage']],
  ['post', `/clinical/residents/${id}/allergies/none-known`, ['allergies.manage']],
  ['patch', `/clinical/allergies/${id}`, ['allergies.manage']],
  ['get', '/clinical/vitals', ['vitals.read']],
  ['post', `/clinical/residents/${id}/vitals`, ['vitals.create']],
  ['post', `/clinical/vitals/${id}/corrections`, ['vitals.create']],
  ['get', '/clinical/thresholds', ['vitals.read']],
  ['post', '/clinical/thresholds', ['vitals.create']],
  ['post', `/clinical/thresholds/${id}/approve`, ['clinical_thresholds.approve']],
  ['post', `/clinical/thresholds/${id}/retire`, ['clinical_thresholds.approve']],
  ['get', '/clinical/escalations', ESCALATIONS],
  ['post', '/clinical/escalations', ['clinical_escalations.create']],
  ['post', `/clinical/escalations/${id}/acknowledgement`, ['clinical_escalations.respond']],
  ['post', `/clinical/escalations/${id}/resolution`, ['clinical_escalations.respond']],
  ['get', '/clinical/labs', ['lab_requests.read']],
  ['post', '/clinical/labs', ['lab_requests.manage']],
  ['post', `/clinical/labs/${id}/collection`, ['lab_requests.read']],
  ['post', `/clinical/labs/${id}/results`, ['lab_requests.manage']],
  ['post', `/clinical/labs/${id}/review`, ['lab_requests.manage']],
  ['post', `/clinical/labs/${id}/cancellation`, ['lab_requests.manage']],
  ['get', '/clinical/summary', [...CLINICAL_READ, 'vitals.read']],
  ['get', `/clinical/residents/${id}/timeline`, [...CLINICAL_READ, 'vitals.read']],
  ['get', '/rehab/summary', ['rehabilitation.read']],
  ['get', '/rehab/plans', ['rehabilitation.read']],
  ['get', `/rehab/plans/${id}`, ['rehabilitation.read']],
  ['post', '/rehab/plans', ['rehabilitation.manage']],
  ['put', `/rehab/plans/${id}`, ['rehabilitation.manage']],
  ['post', `/rehab/plans/${id}/activation`, ['rehabilitation.manage']],
  ['post', `/rehab/plans/${id}/closure`, ['rehabilitation.manage']],
  ['post', `/rehab/goals/${id}/progress`, ['rehabilitation.manage']],
  ['get', '/rehab/sessions', ['rehabilitation.read']],
  ['post', '/rehab/sessions', ['rehabilitation.manage']],
  ['post', `/rehab/sessions/${id}/outcome`, ['rehabilitation.manage']],
  ['get', '/rehab/equipment', ['rehabilitation.read']],
  ['post', '/rehab/equipment', ['rehabilitation.manage']],
  ['post', `/rehab/equipment/${id}/return`, ['rehabilitation.manage']],
  ['get', '/incidents', ['incidents.read']],
  ['get', `/incidents/${id}`, ['incidents.read']],
  ['get', `/incidents/${id}/assignees`, ['incidents.review']],
  ['post', '/incidents', ['incidents.create']],
  ['post', `/incidents/${id}/notes`, ['incidents.create', 'incidents.review']],
  ['post', `/incidents/${id}/review`, ['incidents.review']],
  ['post', `/incidents/${id}/actions`, ['incidents.review']],
  ['post', `/incidents/actions/${id}/completion`, ['incidents.read']],
  ['post', `/incidents/${id}/resolution`, ['incidents.review']],
  ['post', `/incidents/${id}/reopening`, ['incidents.review']],
  ['get', '/emergencies', ['emergencies.raise']],
  ['get', '/emergencies/active', ['emergencies.raise']],
  ['get', '/emergencies/options', ['emergencies.raise']],
  ['get', '/emergencies/instructions', ['emergencies.raise']],
  ['put', '/emergencies/instructions', ['emergencies.manage']],
  ['get', `/emergencies/${id}`, ['emergencies.raise']],
  ['post', '/emergencies', ['emergencies.raise']],
  ['post', `/emergencies/${id}/acknowledgement`, ['emergencies.respond']],
  ['post', `/emergencies/${id}/status`, ['emergencies.raise']],
  ['post', `/emergencies/${id}/escalation`, ['emergencies.raise']],
  ['post', `/emergencies/${id}/responders`, ['emergencies.manage']],
  ['post', `/emergencies/${id}/notes`, ['emergencies.raise']],
  ['post', `/emergencies/${id}/review`, ['emergencies.manage']],
];

describe('clinical authorization', () => {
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
    expect(await statusOf(browser.get(`/clinical/reports?${range}`)), role).toBe(
      hasPermission(role, 'reports.read') && hasPermission(role, 'vitals.read') ? 200 : 403,
    );
    expect(
      await statusOf(browser.post('/incidents/report/export', { from: today, to: today })),
      role,
    ).toBe(
      hasPermission(role, 'reports.export') && hasPermission(role, 'incidents.read') ? 200 : 403,
    );
  });

  it('keeps another organization’s records out of reach', async () => {
    const mine = await team();
    const other = await team();
    const path = `/clinical/residents/${mine.person.id}`;
    expect(await statusOf(other.nurse.browser.get(`${path}/allergies`))).toBe(404);
    expect(await statusOf(other.doctor.browser.get(`${path}/timeline`))).toBe(404);
    expect(
      await statusOf(
        other.nurse.browser.post(`${path}/vitals`, { takenAt: minutesAgo(1), heartRate: 70 }),
      ),
    ).toBe(404);
  });
});

const dailyReport = (extra: object = {}) => ({
  kind: 'DAILY_HEALTH',
  title: 'Settled day',
  occurredOn: today,
  body: 'Fictional observations',
  data: {
    generalHealth: 'GOOD',
    mood: 'GOOD',
    mobility: 'FAIR',
    nutrition: 'GOOD',
    hydration: 'FAIR',
  },
  sign: false,
  ...extra,
});

describe('clinical records', () => {
  it('stay private as drafts, then are signed, reviewed and amended but never altered', async () => {
    const { nurse, doctor, person } = await team();
    const create = `/clinical/residents/${person.id}/records`;
    expect(await statusOf(nurse.browser.post(create, dailyReport({ data: {} })))).toBe(400);
    expect(
      await statusOf(nurse.browser.post(create, dailyReport({ occurredOn: dayFromNow(2) }))),
    ).toBe(400);
    const { id: recordId } = await ok(
      nurse.browser.post(create, dailyReport({ reviewRequested: true })),
      201,
    );
    const path = `/clinical/records/${recordId}`;
    // Nobody else sees a draft.
    expect(await statusOf(doctor.browser.get(path))).toBe(404);
    const { kind, sign, ...rest } = dailyReport();
    expect([kind, sign]).toEqual(['DAILY_HEALTH', false]);
    const base = { ...rest, title: 'Quiet day' };
    const update = { ...base, reviewRequested: true, version: 1 };
    await ok(nurse.browser.put(path, update));
    expect(await codeOf(nurse.browser.put(path, update))).toBe('VERSION_CONFLICT');
    await ok(nurse.browser.post(`${path}/sign`, { version: 2 }));
    expect(await codeOf(nurse.browser.put(path, { ...update, version: 3 }))).toBe('RECORD_SIGNED');

    const seen = await ok(doctor.browser.get(path));
    expect(seen.can).toMatchObject({ review: true, amend: false, edit: false });
    expect(await statusOf(nurse.browser.post(`${path}/review`, { note: 'x', version: 3 }))).toBe(
      403,
    );
    const content = { ...base, title: 'Unsettled evening', reason: 'Added later events' };
    expect(
      await codeOf(doctor.browser.post(`${path}/amendments`, { ...content, version: 3 })),
    ).toBe('NOT_AUTHOR');
    await ok(doctor.browser.post(`${path}/review`, { note: 'Seen', version: 3 }));
    const amended = await ok(
      nurse.browser.post(`${path}/amendments`, { ...content, version: 4 }),
      201,
    );
    expect(amended.versions.map((v: { number: number }) => v.number)).toEqual([2, 1]);
    // The new content has not been reviewed.
    expect(amended.review).toBeNull();
    expect(amended.versions[1].title).toBe('Quiet day');

    await expect(
      world.prisma.clinicalRecordVersion.updateMany({
        where: { recordId },
        data: { body: 'Changed' },
      }),
    ).rejects.toThrow();
    await expect(world.prisma.clinicalRecord.delete({ where: { id: recordId } })).rejects.toThrow();
    const trail = await world.prisma.auditLog.findMany({ where: { resourceId: recordId } });
    expect(trail.map((row) => row.action)).toContain('clinical_record.amended');
    expect(JSON.stringify(trail.map((row) => row.metadata))).not.toContain('observations');
  });

  it('are limited by role to the kinds that role may read and write', async () => {
    const { nurse, doctor, admin, physio, person } = await team();
    const create = `/clinical/residents/${person.id}/records`;
    const diagnosis = {
      kind: 'DIAGNOSIS',
      title: 'Fictional condition',
      occurredOn: today,
      body: 'Fictional basis',
      data: { state: 'ACTIVE' },
      sign: true,
    };
    expect(await statusOf(nurse.browser.post(create, diagnosis))).toBe(403);
    const { id: recordId } = await ok(doctor.browser.post(create, diagnosis), 201);
    await ok(nurse.browser.post(create, dailyReport({ sign: true })), 201);
    await ok(nurse.browser.get(`/clinical/records/${recordId}`));
    expect(await statusOf(admin.browser.get(`/clinical/records/${recordId}`))).toBe(404);
    const adminSees = await ok(admin.browser.get(`/clinical/records?residentId=${person.id}`));
    expect(adminSees.map((row: { kind: string }) => row.kind)).toEqual(['DAILY_HEALTH']);
    expect(await ok(physio.browser.get(`/clinical/records?residentId=${person.id}`))).toEqual([]);
  });
});

describe('allergies', () => {
  it('distinguish unknown from none, keep history and appear on the care checklist', async () => {
    const { nurse, carer, person } = await team();
    const path = `/clinical/residents/${person.id}/allergies`;
    expect((await ok(carer.browser.get(path))).state).toBe('NOT_RECORDED');
    expect(
      (await ok(nurse.browser.post(`${path}/none-known`, { note: 'Asked the family' }))).state,
    ).toBe('NONE_KNOWN');
    const allergy = { substance: 'Penicillin', category: 'MEDICATION', severity: 'SEVERE' };
    const { id: allergyId } = await ok(nurse.browser.post(path, allergy), 201);
    expect(await codeOf(nurse.browser.post(path, { ...allergy, substance: 'penicillin' }))).toBe(
      'ALREADY_EXISTS',
    );
    expect(await codeOf(nurse.browser.post(`${path}/none-known`, { note: 'x' }))).toBe(
      'ALLERGIES_RECORDED',
    );
    const checklist = await ok(carer.browser.get('/care/checklist'));
    expect(checklist.residents[0].allergies).toEqual({
      state: 'RECORDED',
      items: [{ substance: 'Penicillin', severity: 'SEVERE', category: 'MEDICATION' }],
    });
    const after = await ok(
      nurse.browser.patch(`/clinical/allergies/${allergyId}`, {
        category: 'MEDICATION',
        severity: 'SEVERE',
        status: 'INACTIVE',
        note: 'Disproved by testing',
        version: 1,
      }),
    );
    // Removing the only entry does not claim there are no allergies.
    expect(after.state).toBe('NOT_RECORDED');
    expect(after.history).toHaveLength(3);
    await expect(world.prisma.allergyEvent.deleteMany()).rejects.toThrow();
  });
});

describe('vital signs', () => {
  it('are flagged only against approved limits and corrected without being overwritten', async () => {
    const { nurse, doctor, person } = await team();
    const record = (extra: object) =>
      nurse.browser.post(`/clinical/residents/${person.id}/vitals`, {
        takenAt: minutesAgo(5),
        ...extra,
      });
    expect(await ok(record({ heartRate: 150 }), 201)).toMatchObject({ checked: false, flags: [] });
    const limit = {
      measure: 'HEART_RATE',
      severity: 'ALERT',
      low: 50,
      high: 100,
      basis: 'Fictional protocol',
    };
    const { id: limitId } = await ok(nurse.browser.post('/clinical/thresholds', limit), 201);
    // A proposal changes nothing until a clinician approves it.
    expect((await ok(record({ heartRate: 150 }), 201)).checked).toBe(false);
    expect(await statusOf(nurse.browser.post(`/clinical/thresholds/${limitId}/approve`))).toBe(403);
    await ok(doctor.browser.post(`/clinical/thresholds/${limitId}/approve`));
    const flagged = await ok(record({ heartRate: 150 }), 201);
    expect(flagged.flags).toMatchObject([{ measure: 'HEART_RATE', severity: 'ALERT' }]);

    const { id: ownId } = await ok(
      nurse.browser.post('/clinical/thresholds', { ...limit, residentId: person.id, high: 160 }),
      201,
    );
    await ok(doctor.browser.post(`/clinical/thresholds/${ownId}/approve`));
    expect((await ok(record({ heartRate: 150 }), 201)).flags).toEqual([]);

    expect(await statusOf(record({}))).toBe(400);
    expect(await statusOf(record({ systolic: 120 }))).toBe(400);
    expect(
      await statusOf(record({ takenAt: new Date(Date.now() + 3_600_000).toISOString(), pain: 1 })),
    ).toBe(400);
    const correction = `/clinical/vitals/${flagged.id}/corrections`;
    const body = { takenAt: minutesAgo(5), heartRate: 90, reason: 'Misread' };
    await ok(nurse.browser.post(correction, body), 201);
    expect(await codeOf(nurse.browser.post(correction, body))).toBe('ALREADY_CORRECTED');
    const list = await ok(
      nurse.browser.get(`/clinical/vitals?residentId=${person.id}&flagged=true`),
    );
    expect(list).toEqual([]);
    await expect(
      world.prisma.vitalSet.update({ where: { id: flagged.id }, data: { heartRate: 80 } }),
    ).rejects.toThrow();
    await expect(
      world.prisma.vitalThreshold.update({ where: { id: limitId }, data: { high: 200 } }),
    ).rejects.toThrow();
  });
});

describe('escalations and laboratory requests', () => {
  it('require acknowledgement before resolution and review after results', async () => {
    const { nurse, doctor, person } = await team();
    const { id: escalationId } = await ok(
      nurse.browser.post('/clinical/escalations', {
        residentId: person.id,
        urgency: 'URGENT',
        source: 'VITALS',
        summary: 'Fictional concern',
      }),
      201,
    );
    const path = `/clinical/escalations/${escalationId}`;
    expect(
      await codeOf(doctor.browser.post(`${path}/resolution`, { resolution: 'x', version: 1 })),
    ).toBe('ESCALATION_STATE');
    await ok(doctor.browser.post(`${path}/acknowledgement`, { response: 'Seeing', version: 1 }));
    expect((await ok(nurse.browser.get('/clinical/summary'))).escalations.acknowledged).toBe(1);
    await ok(doctor.browser.post(`${path}/resolution`, { resolution: 'Managed', version: 2 }));

    const { id: labId } = await ok(
      doctor.browser.post('/clinical/labs', {
        residentId: person.id,
        tests: 'Full blood count',
        reason: 'Fictional',
        priority: 'ROUTINE',
      }),
      201,
    );
    const lab = `/clinical/labs/${labId}`;
    await ok(nurse.browser.post(`${lab}/collection`, { version: 1 }));
    expect(await codeOf(doctor.browser.post(`${lab}/review`, { note: 'x', version: 2 }))).toBe(
      'REQUEST_STATE',
    );
    await ok(
      doctor.browser.post(`${lab}/results`, { summary: 'Fictional', abnormal: false, version: 2 }),
      201,
    );
    await ok(doctor.browser.post(`${lab}/review`, { note: 'Noted', version: 3 }));
    const [entry] = await ok(nurse.browser.get(`/clinical/labs?residentId=${person.id}`));
    expect(entry).toMatchObject({ status: 'REVIEWED', results: [{ summary: 'Fictional' }] });
    await expect(world.prisma.labResult.deleteMany()).rejects.toThrow();

    const timeline = await ok(nurse.browser.get(`/clinical/residents/${person.id}/timeline`));
    expect(timeline.map((item: { kind: string }) => item.kind)).toEqual(
      expect.arrayContaining(['Escalation', 'Laboratory request']),
    );
  });
});

describe('rehabilitation', () => {
  it('runs a plan with sessions and closes it when the residency ends', async () => {
    const { physio, nurse, admin, person } = await team();
    const header = { title: 'Mobility', startsOn: today, reviewOn: dayFromNow(30) };
    const { id: planId } = await ok(
      physio.browser.post('/rehab/plans', { residentId: person.id, ...header }),
      201,
    );
    const path = `/rehab/plans/${planId}`;
    expect(await codeOf(physio.browser.post(`${path}/activation`, { version: 1 }))).toBe(
      'PLAN_INCOMPLETE',
    );
    await ok(
      physio.browser.put(path, {
        ...header,
        goals: [{ description: 'Walks to the dining room' }],
        exercises: [{ name: 'Sit to stand', instructions: 'Slowly', frequency: 'Daily' }],
        version: 1,
      }),
    );
    const active = await ok(physio.browser.post(`${path}/activation`, { version: 2 }));
    expect(active.status).toBe('ACTIVE');
    expect(
      await codeOf(physio.browser.put(path, { ...header, goals: [], exercises: [], version: 3 })),
    ).toBe('PLAN_LOCKED');
    await ok(
      physio.browser.post(`/rehab/goals/${active.goals[0].id}/progress`, {
        rating: 'ON_TRACK',
        note: 'Managed ten steps',
      }),
      201,
    );
    // Nurses read rehabilitation; they do not write it.
    await ok(nurse.browser.get(path));

    const session = {
      residentId: person.id,
      planId,
      sessionDate: today,
      startTime: '10:00',
      durationMinutes: 30,
      purpose: 'Practise standing',
    };
    const { id: sessionId } = await ok(physio.browser.post('/rehab/sessions', session), 201);
    expect(
      await codeOf(physio.browser.post('/rehab/sessions', { ...session, startTime: '10:15' })),
    ).toBe('SESSION_CLASH');
    const later = await ok(
      physio.browser.post('/rehab/sessions', { ...session, sessionDate: dayFromNow(3) }),
      201,
    );
    expect(
      await codeOf(
        physio.browser.post(`/rehab/sessions/${later.id}/outcome`, {
          status: 'ATTENDED',
          notes: 'x',
          version: 1,
        }),
      ),
    ).toBe('SESSION_IN_FUTURE');
    const outcome = {
      status: 'ATTENDED',
      notes: 'Tolerated well',
      painBefore: 3,
      painAfter: 2,
      version: 1,
    };
    await ok(physio.browser.post(`/rehab/sessions/${sessionId}/outcome`, outcome));
    await expect(
      world.prisma.therapySession.update({ where: { id: sessionId }, data: { notes: 'Changed' } }),
    ).rejects.toThrow();

    await ok(
      physio.browser.post('/rehab/equipment', {
        residentId: person.id,
        item: 'Walking frame',
        assignedOn: today,
      }),
      201,
    );
    expect(await ok(physio.browser.get('/rehab/summary'))).toMatchObject({
      activePlans: 1,
      equipmentOut: 1,
      progress: { ON_TRACK: 1 },
    });

    await ok(
      admin.browser.post(`/residents/${person.id}/discharge`, {
        dischargedOn: today,
        destination: 'Home',
        reason: 'Fictional',
        version: 1,
      }),
      201,
    );
    expect((await ok(physio.browser.get(path))).status).toBe('DISCONTINUED');
    const sessions = await ok(physio.browser.get(`/rehab/sessions?residentId=${person.id}`));
    expect(sessions.map((s: { status: string }) => s.status).sort()).toEqual([
      'ATTENDED',
      'CANCELLED',
    ]);
  });
});

describe('incidents', () => {
  it('are reported, reviewed by someone else, followed up and resolved', async () => {
    const { tenant, carer, otherCarer, manager, nurse, person } = await team();
    const { id: incidentId, reference } = await ok(
      carer.browser.post('/incidents', {
        facilityId: tenant.facilityId,
        residentId: person.id,
        category: 'FALL',
        severity: 'MODERATE',
        occurredAt: minutesAgo(30),
        location: 'Lounge',
        description: 'Fictional fall',
      }),
      201,
    );
    expect(reference).toMatch(/^INC-\d{4}-\d{4}$/);
    const path = `/incidents/${incidentId}`;
    expect(await statusOf(otherCarer.browser.get(path))).toBe(404);
    expect(await ok(otherCarer.browser.get('/incidents'))).toEqual([]);
    expect(
      await codeOf(manager.browser.post(`${path}/resolution`, { resolution: 'x', version: 1 })),
    ).toBe('NOT_REVIEWED');
    await ok(
      manager.browser.post(`${path}/review`, { severity: 'HIGH', note: 'Looking', version: 1 }),
    );
    const withAction = await ok(
      manager.browser.post(`${path}/actions`, {
        description: 'Check the rug',
        assigneeId: nurse.user.id,
      }),
      201,
    );
    expect(
      await codeOf(manager.browser.post(`${path}/resolution`, { resolution: 'x', version: 2 })),
    ).toBe('ACTIONS_OPEN');
    const actionPath = `/incidents/actions/${withAction.actions[0].id}/completion`;
    expect(await statusOf(carer.browser.post(actionPath, { outcome: 'x' }))).toBe(403);
    await ok(nurse.browser.post(actionPath, { outcome: 'Rug removed' }));
    const resolved = await ok(
      manager.browser.post(`${path}/resolution`, { resolution: 'Hazard removed', version: 2 }),
    );
    expect(resolved.status).toBe('RESOLVED');
    expect(resolved.events.map((e: { kind: string }) => e.kind)).toEqual([
      'REPORTED',
      'REVIEW_STARTED',
      'SEVERITY_CHANGED',
      'ACTION_ADDED',
      'ACTION_COMPLETED',
      'RESOLVED',
    ]);
    expect(await codeOf(carer.browser.post(`${path}/notes`, { note: 'Late' }))).toBe(
      'INCIDENT_RESOLVED',
    );
    await ok(manager.browser.post(`${path}/reopening`, { reason: 'New facts', version: 3 }));
    await expect(
      world.prisma.incident.update({
        where: { id: incidentId },
        data: { description: 'Rewritten' },
      }),
    ).rejects.toThrow();
    const own = await ok(
      manager.browser.post('/incidents', {
        facilityId: tenant.facilityId,
        category: 'OPERATIONAL',
        severity: 'LOW',
        occurredAt: minutesAgo(5),
        location: 'Kitchen',
        description: 'Fictional',
      }),
      201,
    );
    expect(
      await codeOf(
        manager.browser.post(`/incidents/${own.id}/review`, {
          severity: 'LOW',
          note: 'x',
          version: 1,
        }),
      ),
    ).toBe('OWN_INCIDENT');
    const file = await ok(
      manager.browser.post('/incidents/report/export', { from: dayFromNow(-1), to: today }),
    );
    expect(file.csv).toContain(reference);
    expect(file.csv).not.toContain('Fictional fall');
  });
});

describe('emergency alerts', () => {
  it('are acknowledged by a colleague, followed to a close and reviewed', async () => {
    const { tenant, carer, nurse, manager, person } = await team();
    const kitchen = await world.signedIn('KITCHEN_MANAGER', facilityOf(tenant));
    const outsider = await team();
    await world.prisma.residentContact.create({
      data: {
        residentId: person.id,
        name: 'Fictional Relative',
        relationship: 'Child',
        phone: '000',
        isEmergency: true,
      },
    });
    await ok(
      manager.browser.put('/emergencies/instructions', {
        facilityId: tenant.facilityId,
        category: 'FALL',
        instructions: 'Do not move the person.',
      }),
    );
    const { id: alertId } = await ok(
      carer.browser.post('/emergencies', {
        facilityId: tenant.facilityId,
        residentId: person.id,
        category: 'FALL',
        location: 'Bathroom',
      }),
      201,
    );
    const path = `/emergencies/${alertId}`;
    expect(await statusOf(kitchen.browser.get(path))).toBe(404);
    expect(await ok(kitchen.browser.get('/emergencies/active'))).toEqual([]);
    expect(await statusOf(outsider.nurse.browser.get(path))).toBe(404);
    expect(await codeOf(carer.browser.post(`${path}/acknowledgement`))).toBe('OWN_ALERT');
    expect(
      await codeOf(manager.browser.post(`${path}/status`, { status: 'RESPONDING', version: 1 })),
    ).toBe('NOT_ACKNOWLEDGED');
    const seen = await ok(nurse.browser.post(`${path}/acknowledgement`));
    expect(seen).toMatchObject({
      status: 'ACKNOWLEDGED',
      acknowledgedByMe: true,
      instructions: 'Do not move the person.',
      contacts: [{ name: 'Fictional Relative' }],
    });
    const again = await ok(nurse.browser.post(`${path}/acknowledgement`));
    expect(again.events).toHaveLength(seen.events.length);
    await ok(
      manager.browser.post(`${path}/responders`, {
        userId: (await world.user('NURSE', facilityOf(tenant))).id,
      }),
      201,
    );
    expect(await codeOf(manager.browser.post(`${path}/review`, { review: 'x', version: 2 }))).toBe(
      'ALERT_OPEN',
    );
    await ok(nurse.browser.post(`${path}/status`, { status: 'RESPONDING', version: 2 }));
    await ok(manager.browser.post(`${path}/escalation`, { note: 'More help', version: 3 }));
    const closed = await ok(
      nurse.browser.post(`${path}/status`, { status: 'RESOLVED', note: 'Safe', version: 4 }),
    );
    expect(closed).toMatchObject({ status: 'RESOLVED', level: 2, contacts: [] });
    await ok(manager.browser.post(`${path}/review`, { review: 'Add a mat', version: 5 }));
    expect(
      await codeOf(manager.browser.post(`${path}/review`, { review: 'Again', version: 6 })),
    ).toBe('ALREADY_REVIEWED');
    await expect(world.prisma.emergencyEvent.deleteMany()).rejects.toThrow();
  });
});
