import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DailyJobsService } from '../src/modules/daily-reports/jobs.service.js';
import { type Browser, createTestApp, type Tenant, testEnv, World } from './support.js';

let app: NestExpressApplication;
let world: World;
let jobs: DailyJobsService;

// The test facilities use UTC.
const dayFromNow = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const today = dayFromNow(0);
const date = (value: string) => new Date(`${value}T00:00:00Z`);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeAll(async () => {
  app = await createTestApp(testEnv());
  world = new World(app);
  jobs = app.get(DailyJobsService);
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

const placeOf = (t: Tenant) => ({ organizationId: t.organizationId, facilityId: t.facilityId });

async function resident(tenant: Tenant) {
  return world.prisma.resident.create({
    data: {
      ...placeOf(tenant),
      branchId: tenant.branchId,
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
  const place = placeOf(tenant);
  const [manager, carer, other, nurse, doctor, admin, facility] = await Promise.all([
    world.signedIn('CARE_MANAGER', place),
    world.signedIn('CAREGIVER', place),
    world.signedIn('CAREGIVER', place),
    world.signedIn('NURSE', place),
    world.signedIn('DOCTOR', place),
    world.signedIn('ADMIN', { organizationId: tenant.organizationId }),
    world.signedIn('FACILITY_MANAGER', place),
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
  return { tenant, manager, carer, other, nurse, doctor, admin, facility, person };
}
type Team = Awaited<ReturnType<typeof team>>;

const add = (browser: Browser, id: string, body: object, key: string = randomUUID()) =>
  browser.send('post', `/daily-reports/${id}/entries`, body, { 'idempotency-key': key });
const drink = (consumedMl = 200, extra: object = {}) => ({
  category: 'HYDRATION',
  time: '00:00',
  data: { fluid: 'WATER', consumedMl },
  ...extra,
});
const bowel = {
  category: 'ELIMINATION',
  time: '00:00',
  data: { kind: 'BOWEL', bristol: '4' },
};

/** Yesterday's report, left as a draft, with a drink, a bowel record and one check. */
async function expired(t: Team) {
  const schedule = await world.prisma.dailyReportSchedule.create({
    data: {
      residentId: t.person.id,
      category: 'SAFETY',
      title: 'Check the call bell',
      time: '09:00',
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      effectiveFrom: date(dayFromNow(-10)),
      createdById: t.manager.user.id,
    },
  });
  const report = await world.prisma.dailyResidentReport.create({
    data: {
      ...placeOf(t.tenant),
      branchId: t.tenant.branchId,
      reference: `DRR-${randomUUID().slice(0, 12)}`,
      residentId: t.person.id,
      reportDate: date(dayFromNow(-1)),
      timezone: 'UTC',
      // Long enough to write the entries, then past.
      editableUntil: new Date(Date.now() + 1_200),
      createdById: t.carer.user.id,
    },
  });
  const entry = (category: 'HYDRATION' | 'ELIMINATION', data: object) =>
    world.prisma.dailyReportEntry.create({
      data: {
        reportId: report.id,
        category,
        shift: 'MORNING',
        observedAt: new Date(`${dayFromNow(-1)}T08:00:00Z`),
        data,
        recordedById: t.carer.user.id,
        recordedByRole: 'CAREGIVER',
      },
    });
  const water = await entry('HYDRATION', { fluid: 'WATER', consumedMl: 200 });
  const stool = await entry('ELIMINATION', { kind: 'BOWEL', bristol: '4' });
  await sleep(1_300);
  return { report, water, stool, schedule };
}

describe('starting a report', () => {
  it('makes one report per resident per day, ending at the next local midnight', async () => {
    const t = await team();
    const start = () => t.carer.browser.post('/daily-reports', { residentId: t.person.id });
    const [first, second] = await Promise.all([start(), start()]);
    const a = await ok(first, 201);
    const b = await ok(second, 201);
    expect(a.id).toBe(b.id);
    expect([a.created, b.created].sort()).toEqual([false, true]);
    const report = await ok(t.carer.browser.get(`/daily-reports/${a.id}`));
    expect(report).toMatchObject({ date: today, status: 'DRAFT', locked: false });
    expect(report.editableUntil).toBe(`${dayFromNow(1)}T00:00:00.000Z`);
  });

  it('is limited to the roles and residents that may', async () => {
    const t = await team();
    const body = { residentId: t.person.id };
    await refused(t.nurse.browser.post('/daily-reports', body), 403);
    const guest = await world.signedIn('GUEST', placeOf(t.tenant));
    await refused(guest.browser.post('/daily-reports', body), 403);
    await refused(guest.browser.get('/daily-reports'), 403);
    const { id } = await ok(t.facility.browser.post('/daily-reports', body), 201);
    const elsewhere = await team();
    await refused(elsewhere.admin.browser.get(`/daily-reports/${id}`), 404);
    await refused(elsewhere.carer.browser.post('/daily-reports', body), 404);
    // No assignment is needed within the home, and the resident record stays closed.
    await ok(t.other.browser.post('/daily-reports', body), 201);
    await ok(t.other.browser.get(`/daily-reports/${id}`));
    await refused(t.other.browser.get(`/residents/${t.person.id}`), 404);
  });

  it('has no way to finalize or delete', async () => {
    const t = await team();
    const { id } = await ok(
      t.carer.browser.post('/daily-reports', { residentId: t.person.id }),
      201,
    );
    await refused(t.admin.browser.post(`/daily-reports/${id}/finalize`, {}), 404);
    await refused(t.admin.browser.delete(`/daily-reports/${id}`), 404);
    expect(await jobs.finalize(id)).toBe(false);
  });
});

describe('filling in a report', () => {
  let t: Team;
  let id: string;
  beforeAll(async () => {
    t = await team();
    ({ id } = await ok(t.carer.browser.post('/daily-reports', { residentId: t.person.id }), 201));
  });

  it('saves once however often the request is repeated', async () => {
    const key = randomUUID();
    const first = await ok(add(t.carer.browser, id, drink(), key), 201);
    const again = await ok(add(t.carer.browser, id, drink(), key), 201);
    expect(again.id).toBe(first.id);
    await refused(add(t.carer.browser, id, drink(300), key), 409, 'IDEMPOTENCY_MISMATCH');
    await refused(t.carer.browser.post(`/daily-reports/${id}/entries`, drink()), 400);
    expect(await world.prisma.dailyReportEntry.count({ where: { reportId: id } })).toBe(1);
  });

  it('keeps an unfinished form private until it is recorded', async () => {
    const draft = {
      time: '00:00',
      data: { fluid: 'TEA' },
      note: 'Half written',
      followUp: '',
      reviewReason: '',
      correctsId: null,
    };
    const path = `/daily-reports/${id}/drafts/HYDRATION`;
    await ok(t.nurse.browser.put(path, draft));
    await ok(t.nurse.browser.put(path, { ...draft, note: 'Still writing' }));
    const own = await ok(t.nurse.browser.get(`/daily-reports/${id}`));
    expect(own.drafts).toEqual([
      expect.objectContaining({ value: expect.objectContaining({ note: 'Still writing' }) }),
    ]);
    const others = await ok(t.carer.browser.get(`/daily-reports/${id}`));
    expect(others.drafts).toEqual([]);
    expect(JSON.stringify(others.content)).not.toContain('Still writing');
    await refused(t.doctor.browser.put(path, draft), 403);
    await ok(add(t.nurse.browser, id, drink(0)), 201);
    expect((await ok(t.nurse.browser.get(`/daily-reports/${id}`))).drafts).toEqual([]);
  });

  it('accepts several people at once and names each of them', async () => {
    await Promise.all([
      ok(add(t.nurse.browser, id, drink(100)), 201),
      ok(add(t.carer.browser, id, bowel), 201),
      ok(
        add(t.doctor.browser, id, {
          category: 'SYMPTOMS',
          time: '00:00',
          data: { noneReported: true },
        }),
        201,
      ),
    ]);
    const report = await ok(t.nurse.browser.get(`/daily-reports/${id}`));
    expect(report.content.entries).toHaveLength(5);
    expect(report.content.contributors.map((c: { role: string }) => c.role).sort()).toEqual([
      'CAREGIVER',
      'DOCTOR',
      'NURSE',
    ]);
    expect(report.content.hydration).toMatchObject({ totalMl: 300, targetMl: null, percent: null });
  });

  it('keeps each section to the roles that record it', async () => {
    const vitals = { category: 'VITALS', time: '00:00', data: { consciousness: 'ALERT' } };
    await refused(add(t.carer.browser, id, vitals), 403);
    await refused(add(t.doctor.browser, id, drink()), 403);
    await refused(add(t.admin.browser, id, drink()), 403);
    await refused(add(t.manager.browser, id, drink()), 403);
    const skin = {
      category: 'SKIN',
      time: '00:00',
      data: {
        findings: ['REDNESS_OR_DISCOLOURATION'],
        location: 'HEEL',
        description: 'Pink',
        classification: 'Grade 1',
      },
    };
    await refused(add(t.carer.browser, id, skin), 403);
    await ok(add(t.nurse.browser, id, skin), 201);
  });

  it('lets only the author correct an entry, once, keeping the original', async () => {
    const first = await ok(add(t.carer.browser, id, drink(500)), 201);
    const fix = drink(250, { correctsId: first.id });
    await refused(add(t.nurse.browser, id, fix), 403);
    await ok(add(t.carer.browser, id, fix), 201);
    await refused(add(t.carer.browser, id, fix), 409, 'ALREADY_CORRECTED');
    const report = await ok(t.carer.browser.get(`/daily-reports/${id}`));
    expect(report.content.entries.find((e: { id: string }) => e.id === first.id).replaced).toBe(
      true,
    );
    expect(report.content.hydration.totalMl).toBe(550);
  });

  it('keeps personal care as an ordinary care record', async () => {
    await ok(
      add(t.carer.browser, id, {
        category: 'PERSONAL_CARE',
        time: '00:00',
        data: { activity: 'ORAL', assistance: 'DECLINED' },
        note: 'Preferred to wait',
      }),
      201,
    );
    const record = await world.prisma.careRecord.findFirstOrThrow({
      where: { residentId: t.person.id },
    });
    expect(record).toMatchObject({ outcome: 'REFUSED', assistance: 'DECLINED' });
    const report = await ok(t.carer.browser.get(`/daily-reports/${id}`));
    expect(report.content.sources).toContainEqual(
      expect.objectContaining({ id: record.id, category: 'PERSONAL_CARE' }),
    );
  });

  it('tracks scheduled checks and why they were not done', async () => {
    const schedule = {
      category: 'SAFETY',
      title: 'Check the call bell',
      time: '23:59',
      weekdays: [1, 2, 3, 4, 5, 6, 7],
    };
    const path = `/residents/${t.person.id}/daily-schedule`;
    await refused(t.carer.browser.post(path, schedule), 403);
    const { id: scheduleId } = await ok(t.manager.browser.post(path, schedule), 201);
    const key = `schedule:${scheduleId}`;
    let report = await ok(t.carer.browser.get(`/daily-reports/${id}`));
    expect(report.content.checks).toEqual([
      expect.objectContaining({ key, state: expect.stringMatching(/PENDING|OVERDUE/) }),
    ]);
    const mark = { checkKey: key, status: 'REQUIRES_REVIEW', reason: 'Bell sounds faint' };
    await ok(t.carer.browser.post(`/daily-reports/${id}/marks`, mark), 201);
    report = await ok(t.manager.browser.get(`/daily-reports/${id}`));
    expect(report.content.checks[0].state).toBe('REQUIRES_REVIEW');
    expect(report.review.status).toBe('REVIEW_REQUIRED');
    await refused(
      t.manager.browser.post(`/daily-reports/${id}/review`, {
        status: 'REVIEWED',
        note: '',
        version: 1,
      }),
      409,
      'VERSION_CONFLICT',
    );
    await ok(
      t.manager.browser.post(`/daily-reports/${id}/review`, {
        status: 'REVIEWED',
        note: 'Seen',
        version: report.version,
      }),
    );
  });

  it('shows managers care detail but not clinical sections', async () => {
    const report = await ok(t.facility.browser.get(`/daily-reports/${id}`));
    const categories = new Set(report.content.entries.map((e: { category: string }) => e.category));
    expect([...categories]).toEqual(['HYDRATION']);
    expect(report.visible).not.toContain('ELIMINATION');
    expect(JSON.stringify(report.content)).not.toContain('Grade 1');
  });

  it('lists residents without a report as missing, creating nothing', async () => {
    const quiet = await resident(t.tenant);
    const board = await ok(t.manager.browser.get('/daily-reports?show=MISSING'));
    expect(board.rows.map((row: { id: string }) => row.id)).toEqual([quiet.id]);
    expect(await world.prisma.dailyResidentReport.count({ where: { residentId: quiet.id } })).toBe(
      0,
    );
    // A caregiver sees every current resident of the home, assigned or not.
    const mine = await ok(t.carer.browser.get('/daily-reports'));
    expect(mine.rows.map((row: { id: string }) => row.id).sort()).toEqual(
      [t.person.id, quiet.id].sort(),
    );
  });

  it('counts the day, and searches the home’s residents by name or bed', async () => {
    const mine = await ok(t.carer.browser.get('/daily-reports'));
    // Two in the home: one with the report started above, and one still without.
    expect(mine.counts).toEqual({ residents: 2, created: 1, drafts: 1, notStarted: 1 });
    const started = mine.rows.find((row: { id: string }) => row.id === t.person.id);
    expect(started.age).toBeGreaterThan(80);
    expect(started.report.outstanding).toEqual(
      expect.objectContaining({ pending: expect.any(Number), overdue: expect.any(Number) }),
    );
    const found = await ok(
      t.carer.browser.get(`/daily-reports?search=${t.person.lastName}&show=MISSING`),
    );
    // Filtering the list leaves the counts of the day as they are.
    expect(found.rows).toEqual([]);
    expect(found.counts).toEqual(mine.counts);
    const none = await ok(t.carer.browser.get('/daily-reports?search=no-such-bed'));
    expect(none.rows).toEqual([]);
    // A colleague without an assignment finds the same resident.
    const theirs = await ok(t.other.browser.get(`/daily-reports?search=${t.person.lastName}`));
    expect(theirs.rows).toHaveLength(1);
    expect(theirs.counts).toEqual(mine.counts);
  });

  it('reminds in the evening, once for each reminder time, without resident detail', async () => {
    await ok(
      t.manager.browser.post(`/residents/${t.person.id}/daily-schedule`, {
        category: 'SAFETY',
        title: 'Check the walkway',
        time: '23:59',
        weekdays: [1, 2, 3, 4, 5, 6, 7],
      }),
      201,
    );
    const evening = new Date(`${today}T22:05:00Z`);
    await jobs.remind(evening);
    await jobs.remind(evening);
    const notices = await world.prisma.notification.findMany({
      where: { userId: t.carer.user.id, path: 'daily-reports' },
    });
    expect(notices).toHaveLength(1);
    expect(notices[0]!.title).not.toContain(t.person.lastName);
  });
});

describe('the basic daily report', () => {
  it('is saved by whoever contributes, replacing only their own earlier entry', async () => {
    const t = await team();
    const { id } = await ok(
      t.carer.browser.post('/daily-reports', { residentId: t.person.id }),
      201,
    );
    const basic = (data: object, extra: object = {}) => ({
      category: 'BASIC',
      time: '00:00',
      data,
      ...extra,
    });
    await refused(add(t.carer.browser, id, basic({})), 400);
    const first = await ok(add(t.carer.browser, id, basic({ wellbeing: 'WELL' })), 201);
    await ok(
      add(
        t.carer.browser,
        id,
        basic({ wellbeing: 'OKAY', fluidMl: 800 }, { correctsId: first.id }),
      ),
      201,
    );
    await refused(
      add(t.nurse.browser, id, basic({ wellbeing: 'WELL' }, { correctsId: first.id })),
      403,
    );
    const report = await ok(t.facility.browser.get(`/daily-reports/${id}`));
    const standing = report.content.entries.filter((e: { replaced: boolean }) => !e.replaced);
    expect(standing).toEqual([
      expect.objectContaining({ data: { wellbeing: 'OKAY', fluidMl: 800 } }),
    ]);
  });
});

describe('the interim support plan', () => {
  const answer = (extra: object = {}) => ({
    options: [],
    level: 'NOT_ASSESSED',
    detail: '',
    service: '',
    ...extra,
  });
  const plan = (sections: object, version = 0) => ({
    doctor: 'Dr Fictional',
    diagnosis: 'Fictional condition',
    reviewOn: dayFromNow(30),
    sections,
    version,
  });
  const oral = answer({ options: ['NATURAL_TEETH'], service: 'Soft brush, morning and night' });
  const diet = answer({ options: ['DIABETIC'] });

  it('is drafted, confirmed by a clinician and approved', async () => {
    const t = await team();
    const path = `/care/residents/${t.person.id}/support-plan`;
    await refused(t.carer.browser.put(path, plan({ oral })), 403);
    // Clinical instructions are not a care manager's to write, nor the others a nurse's.
    await refused(t.manager.browser.put(path, plan({ diet })), 403);
    await refused(t.nurse.browser.put(path, plan({ oral })), 403);
    await refused(
      t.manager.browser.put(path, plan({ oral: answer({ options: ['UNKNOWN'] }) })),
      400,
    );
    const first = await ok(t.manager.browser.put(path, plan({ oral })));
    const second = await ok(t.nurse.browser.put(path, plan({ oral, diet }, first.version)));
    const approval = { version: second.version, effectiveFrom: today };
    await refused(
      t.manager.browser.post(`${path}/approval`, approval),
      409,
      'CLINICAL_SIGNATURE_NEEDED',
    );
    await refused(t.nurse.browser.post(`${path}/approval`, approval), 403);
    await ok(t.nurse.browser.post(`${path}/clinical-signature`, { version: second.version }));
    await ok(
      t.manager.browser.post(`${path}/approval`, { ...approval, version: second.version + 1 }),
    );

    const view = await ok(t.carer.browser.get(path));
    expect(view.current).toMatchObject({ number: 1, status: 'APPROVED', effectiveFrom: today });
    expect(view.draft).toBeNull();
    // A later draft changes nothing until it is approved, and the approved version stays.
    const next = await ok(t.manager.browser.put(path, plan({ diet, oral: answer() })));
    expect((await ok(t.manager.browser.get(path))).current.number).toBe(1);
    await ok(
      t.manager.browser.post(`${path}/approval`, {
        version: next.version,
        effectiveFrom: dayFromNow(1),
      }),
    );
    const after = await ok(t.manager.browser.get(path));
    expect(after.current.number).toBe(1);
    expect(after.history).toHaveLength(2);

    const outsider = await team();
    await refused(outsider.manager.browser.get(path), 404);
  });
});

describe('after midnight', () => {
  it('refuses changes before any job has run, in the API and the database', async () => {
    const t = await team();
    const { report } = await expired(t);
    await refused(add(t.carer.browser, report.id, drink()), 409, 'REPORT_LOCKED');
    await expect(
      world.prisma.dailyReportEntry.create({
        data: {
          reportId: report.id,
          category: 'HYDRATION',
          shift: 'NIGHT',
          observedAt: new Date(),
          data: {},
          recordedById: t.carer.user.id,
          recordedByRole: 'CAREGIVER',
        },
      }),
    ).rejects.toThrow(/locked/);
  });

  it('finalizes once, keeping what was there and marking only what was expected', async () => {
    const t = await team();
    const { report, water } = await expired(t);
    const results = await Promise.all([jobs.finalize(report.id), jobs.finalize(report.id)]);
    expect(results.sort()).toEqual([false, true]);
    const detail = await ok(t.nurse.browser.get(`/daily-reports/${report.id}`));
    expect(detail).toMatchObject({ status: 'FINALIZED', locked: true, revision: 1 });
    expect(detail.content.checks.map((c: { state: string }) => c.state)).toEqual(['MISSED']);
    expect(detail.content.entries).toHaveLength(2);
    expect(detail.revisions).toEqual([expect.objectContaining({ number: 1, by: 'System' })]);

    // A record added to its source module afterwards does not alter the revision.
    await world.prisma.careObservation.create({
      data: {
        residentId: t.person.id,
        category: 'MOOD',
        note: 'Late observation',
        createdAt: new Date(`${dayFromNow(-1)}T12:00:00Z`),
        recordedById: t.nurse.user.id,
      },
    });
    const later = await ok(t.nurse.browser.get(`/daily-reports/${report.id}`));
    expect(JSON.stringify(later.content)).not.toContain('Late observation');

    const row = { where: { id: report.id } };
    await expect(
      world.prisma.dailyResidentReport.update({ ...row, data: { status: 'DRAFT' } }),
    ).rejects.toThrow(/draft again/);
    await expect(world.prisma.dailyReportEntry.delete({ where: { id: water.id } })).rejects.toThrow(
      /append-only/,
    );
    await expect(world.prisma.dailyReportRevision.deleteMany({})).rejects.toThrow(/append-only/);
    await expect(
      world.prisma.dailyResidentReport.update({ ...row, data: { editableUntil: new Date() } }),
    ).rejects.toThrow(/cannot change/);
  });

  it('catches up after downtime and finalizes an expired draft on sight', async () => {
    const t = await team();
    const a = await expired(t);
    expect((await jobs.reconcile(t.tenant.organizationId)).finalized).toBe(1);
    expect((await jobs.reconcile(t.tenant.organizationId)).finalized).toBe(0);
    const u = await team();
    const b = await expired(u);
    const seen = await ok(u.manager.browser.get(`/daily-reports/${b.report.id}`));
    expect(seen.status).toBe('FINALIZED');
    const status = await ok(t.admin.browser.get('/daily-reports/jobs'));
    expect(status).toMatchObject({ overdueDrafts: 0, failures: [] });
    expect(status.lastFinalizedAt).toBeTruthy();
    await refused(t.admin.browser.post('/daily-reports/jobs/recovery', {}), 403);
    expect(a.report.id).not.toBe(b.report.id);
  });
});

describe('amendments', () => {
  let t: Team;
  let fixture: Awaited<ReturnType<typeof expired>>;
  let path: string;
  const reason = 'The amount was written down wrongly.';
  const versionNow = async () =>
    (await ok(t.admin.browser.get(`/daily-reports/${fixture.report.id}`))).version as number;
  const amend = async (browser: Browser, entries: object[], extra: object = {}) =>
    browser.post(`${path}/amendments`, {
      reason,
      entries,
      version: await versionNow(),
      ...extra,
    });

  beforeAll(async () => {
    t = await team();
    fixture = await expired(t);
    path = `/daily-reports/${fixture.report.id}`;
    await jobs.finalize(fixture.report.id);
  });

  it('belongs to authorized managers, with a reason and the current version', async () => {
    const fix = drink(300, { correctsId: fixture.water.id });
    await refused(await amend(t.carer.browser, [fix]), 403);
    await refused(await amend(t.nurse.browser, [fix]), 403);
    await refused(await amend(t.manager.browser, [fix]), 403);
    await refused(await amend(t.facility.browser, [fix], { reason: 'typo' }), 400);
    await refused(await amend(t.facility.browser, [fix], { version: 1 }), 409, 'VERSION_CONFLICT');
  });

  it('adds a revision and leaves the original exactly as it was', async () => {
    const original = await world.prisma.dailyReportRevision.findFirstOrThrow({
      where: { reportId: fixture.report.id, revisionNumber: 1 },
    });
    await ok(
      await amend(t.facility.browser, [
        drink(300, { time: '08:00', correctsId: fixture.water.id }),
      ]),
      201,
    );
    const now = await ok(t.admin.browser.get(path));
    expect(now).toMatchObject({ status: 'AMENDED', revision: 2 });
    expect(now.content.hydration.totalMl).toBe(300);
    expect(now.amendments[0]).toMatchObject({ reason, role: 'FACILITY_MANAGER', revision: 2 });
    expect(now.amendments[0].changes[0].before.join()).toContain('200');
    expect(now.amendments[0].changes[0].after.join()).toContain('300');
    const before = await ok(t.admin.browser.get(`${path}/revisions/1`));
    expect(before.content.hydration.totalMl).toBe(200);
    expect(
      await world.prisma.dailyReportRevision.findFirstOrThrow({
        where: { reportId: fixture.report.id, revisionNumber: 1 },
      }),
    ).toEqual(original);
  });

  it('gives no clinical power: a clinical section changes only as a clinician asked', async () => {
    const fix = {
      category: 'ELIMINATION',
      time: '08:00',
      data: { kind: 'BOWEL', bristol: '3' },
      correctsId: fixture.stool.id,
    };
    await refused(await amend(t.admin.browser, [fix]), 403);
    await refused(await amend(t.facility.browser, [fix]), 403);
    const request = {
      category: 'ELIMINATION',
      reason: 'Type recorded wrongly',
      correction: 'It was type 3',
    };
    await refused(t.doctor.browser.post(`${path}/correction-requests`, request), 403);
    const { id: requestId } = await ok(
      t.nurse.browser.post(`${path}/correction-requests`, request),
      201,
    );
    await refused(await amend(t.facility.browser, [fix], { requestId }), 403);
    await ok(await amend(t.admin.browser, [fix], { requestId }), 201);
    const requests = await ok(t.nurse.browser.get('/daily-reports/correction-requests'));
    expect(requests[0]).toMatchObject({ status: 'APPROVED', resolution: reason });
    await refused(await amend(t.admin.browser, [fix], { requestId }), 409, 'REQUEST_CLOSED');
    const hidden = await ok(t.facility.browser.get(path));
    expect(
      hidden.amendments.flatMap((a: { changes: { category: string }[] }) =>
        a.changes.map((c) => c.category),
      ),
    ).toEqual(['HYDRATION']);
  });

  it('takes a source category again only when asked', async () => {
    await world.prisma.careObservation.create({
      data: {
        residentId: t.person.id,
        category: 'MOOD',
        note: 'Recorded late',
        createdAt: new Date(`${dayFromNow(-1)}T12:00:00Z`),
        recordedById: t.nurse.user.id,
      },
    });
    await ok(await amend(t.admin.browser, [], { refresh: ['WELLBEING'] }), 201);
    const now = await ok(t.admin.browser.get(path));
    expect(JSON.stringify(now.content)).toContain('Recorded late');
    await refused(
      await amend(t.admin.browser, [], { refresh: ['WELLBEING'] }),
      409,
      'NOTHING_CHANGED',
    );
  });

  it('can be declined with an answer', async () => {
    const { id } = await ok(
      t.carer.browser.post(`${path}/correction-requests`, {
        category: 'HYDRATION',
        reason: 'Missing drink',
        correction: 'Add 100 ml',
      }),
      201,
    );
    const answer = { resolution: 'Already included' };
    await ok(t.admin.browser.post(`/daily-reports/correction-requests/${id}/rejection`, answer));
    await refused(
      t.admin.browser.post(`/daily-reports/correction-requests/${id}/rejection`, answer),
      409,
      'REQUEST_CLOSED',
    );
  });
});

describe('the printed report', () => {
  it('is marked as a draft until finalized, keeps to the role and is audited', async () => {
    const t = await team();
    const { id } = await ok(
      t.carer.browser.post('/daily-reports', { residentId: t.person.id }),
      201,
    );
    await ok(add(t.carer.browser, id, drink(150, { note: 'සිංහල தமிழ் Zażółć' })), 201);
    await refused(t.carer.browser.get(`/daily-reports/${id}/export`), 403);
    const draft = await t.nurse.browser.get(`/daily-reports/${id}/export`);
    expect(draft.status).toBe(200);
    expect(draft.headers['content-type']).toContain('application/pdf');
    expect(draft.headers['content-disposition']).toContain('-r0.pdf');
    expect(Number(draft.headers['content-length'])).toBeGreaterThan(5_000);
    const managers = await t.facility.browser.get(`/daily-reports/${id}/export`);
    expect(managers.status).toBe(200);
    expect(
      await world.prisma.auditLog.count({
        where: { resourceId: id, action: 'daily_report.exported' },
      }),
    ).toBe(2);
    const elsewhere = await team();
    await refused(elsewhere.nurse.browser.get(`/daily-reports/${id}/export`), 404);
  });
});

describe('exceptional access', () => {
  it('opens one resident to a platform administrator only with approval, for a time', async () => {
    const t = await team();
    const platform = await world.signedIn('SUPER_ADMIN');
    const { report } = await expired(t);
    const path = `/daily-reports/${report.id}`;
    await refused(platform.browser.get(path), 404);
    expect((await ok(platform.browser.get('/daily-reports'))).rows).toEqual([]);
    const totals = await ok(platform.browser.get('/daily-reports/statistics?days=2'));
    expect(totals).toMatchObject({ byFacility: [], contributors: [] });

    const ask = {
      organizationId: t.tenant.organizationId,
      residentReference: t.person.reference,
      reason: 'Support case: the report does not open for the organization.',
    };
    await refused(t.admin.browser.post('/report-access-grants', ask), 403);
    const { id } = await ok(platform.browser.post('/report-access-grants', ask), 201);
    await refused(platform.browser.get(path), 404);
    const decide = `/report-access-grants/${id}/decision`;
    await refused(platform.browser.post(decide, { decision: 'APPROVED' }), 403);
    await ok(t.admin.browser.post(decide, { decision: 'APPROVED' }));
    const opened = await ok(platform.browser.get(path));
    expect(opened.reference).toBe(report.reference);
    expect(opened.may.export).toBe(false);
    const audited = await world.prisma.auditLog.findFirst({
      where: { actorId: platform.user.id, action: 'daily_report.viewed', resourceId: report.id },
    });
    expect(audited?.severity).toBe('WARNING');
    await ok(t.admin.browser.post(`/report-access-grants/${id}/revocation`, {}));
    await refused(platform.browser.get(path), 404);
  });
});
