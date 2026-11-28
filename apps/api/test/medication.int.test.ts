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
const yesterday = dayFromNow(-1);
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

/** A critical request with its idempotency key. */
const once = (browser: Browser, path: string, body: object, key: string = randomUUID()) =>
  browser.send('post', path, body, { 'idempotency-key': key });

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
  const [nurse, doctor, pharmacist, admin] = await Promise.all([
    world.signedIn('NURSE', place),
    world.signedIn('DOCTOR', place),
    world.signedIn('PHARMACIST', place),
    world.signedIn('ADMIN', { organizationId: tenant.organizationId }),
  ]);
  const person = await resident(tenant);
  return { tenant, nurse, doctor, pharmacist, admin, person };
}
type Team = Awaited<ReturnType<typeof team>>;

async function medicine({ pharmacist }: Team, name = `Fictionol ${randomUUID().slice(0, 8)}`) {
  const { id: medicineId } = await ok(
    pharmacist.browser.post('/medication/catalogue', {
      name,
      strength: '100 mg',
      form: 'TABLET',
      unit: 'tablet',
      ingredients: [name],
    }),
    201,
  );
  return medicineId as string;
}

async function stock(t: Team, medicationId: string, quantity: number, expiresOn = dayFromNow(90)) {
  const { batchId } = await ok(
    once(t.pharmacist.browser, '/medication/batches', {
      facilityId: t.tenant.facilityId,
      medicationId,
      batchNumber: `B-${randomUUID().slice(0, 8)}`,
      expiresOn,
      quantity,
    }),
    201,
  );
  return batchId as string;
}

const scheduled = (medicationId: string, extra: object = {}) => ({
  medicationId,
  dose: 1,
  route: 'ORAL',
  asNeeded: false,
  times: ['00:00', '23:59'],
  weekdays: [1, 2, 3, 4, 5, 6, 7],
  startsOn: yesterday,
  reviewOn: dayFromNow(30),
  ...extra,
});
const asNeeded = (medicationId: string, extra: object = {}) =>
  scheduled(medicationId, {
    asNeeded: true,
    times: [],
    weekdays: [],
    indication: 'Fictional discomfort',
    maxPerDay: 2,
    minHoursBetween: 4,
    ...extra,
  });

async function prescribe(t: Team, body: object) {
  const { id: prescriptionId } = await ok(
    t.doctor.browser.post('/medication/prescriptions', { residentId: t.person.id, ...body }),
    201,
  );
  return prescriptionId as string;
}

/** Prescriptions written "now" expect no dose from earlier; backdate one for the tests. */
async function writtenYesterday(prescriptionId: string) {
  await world.prisma.$transaction([
    world.prisma.$executeRawUnsafe(`SET LOCAL session_replication_role = replica`),
    world.prisma
      .$executeRaw`UPDATE prescriptions SET created_at = now() - interval '2 days' WHERE id = ${prescriptionId}::uuid`,
  ]);
}

const batchQuantity = async (batchId: string) =>
  Number(
    (await world.prisma.medicationBatch.findUniqueOrThrow({ where: { id: batchId } })).quantity,
  );

type Method = 'get' | 'post' | 'put' | 'patch';
const ROUTES: [Method, string, Permission[]][] = [
  ['get', '/medication/catalogue', ['medication_stock.read', 'medications.dispense']],
  ['post', '/medication/catalogue', ['medications.dispense']],
  ['patch', `/medication/catalogue/${id}`, ['medications.dispense']],
  ['get', '/medication/stock', ['medication_stock.read']],
  ['put', '/medication/stock/reorder-level', ['medication_stock.manage']],
  ['get', '/medication/destinations', ['medication_stock.manage']],
  ['get', '/medication/batches', ['medication_stock.read']],
  ['get', '/medication/movements', ['medication_stock.read']],
  ['post', '/medication/batches', ['medication_stock.manage']],
  ['post', `/medication/batches/${id}/adjustment`, ['medication_stock.manage']],
  ['post', `/medication/batches/${id}/disposal`, ['medication_stock.manage']],
  ['post', `/medication/batches/${id}/transfer`, ['medication_stock.manage']],
  ['get', '/medication/prescriptions', ['medications.read']],
  ['get', '/medication/prescriptions/choices', ['medications.prescribe']],
  ['get', `/medication/prescriptions/${id}`, ['medications.read']],
  ['post', '/medication/prescriptions', ['medications.prescribe']],
  ['post', `/medication/prescriptions/${id}/amendments`, ['medications.prescribe']],
  ['post', `/medication/prescriptions/${id}/status`, ['medications.prescribe']],
  ['post', `/medication/prescriptions/${id}/verification`, ['medications.dispense']],
  ['post', `/medication/prescriptions/${id}/queries`, ['medications.review']],
  ['post', `/medication/prescriptions/${id}/answers`, ['medications.prescribe']],
  ['post', `/medication/prescriptions/${id}/reviews`, ['medications.review']],
  ['get', '/medication/requests', ['medications.read']],
  ['post', '/medication/requests', ['medications.administer', 'medications.prescribe']],
  [
    'post',
    `/medication/requests/${id}/cancellation`,
    ['medications.administer', 'medications.prescribe', 'medications.dispense'],
  ],
  ['get', '/medication/dispensings', ['medications.read']],
  ['post', '/medication/dispensings', ['medications.dispense']],
  ['post', `/medication/dispensings/${id}/returns`, ['medications.dispense']],
  ['get', '/medication/schedule', ['medications.read']],
  ['get', '/medication/administrations', ['medications.read']],
  ['post', '/medication/administrations', ['medications.administer']],
  ['post', `/medication/administrations/${id}/corrections`, ['medications.administer']],
  ['get', '/medication/summary', ['medications.read', 'medication_stock.read']],
];

describe('medication authorization', () => {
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
    expect(
      await statusOf(browser.post('/medication/reports/export', { from: today, to: today })),
      role,
    ).toBe(
      hasPermission(role, 'reports.export') && hasPermission(role, 'medication_stock.read')
        ? 200
        : 403,
    );
  });

  it('keeps another organization’s medication out of reach', async () => {
    const mine = await team();
    const other = await team();
    const medicationId = await medicine(mine);
    const batchId = await stock(mine, medicationId, 10);
    const prescriptionId = await prescribe(mine, scheduled(medicationId));
    expect(
      await statusOf(other.doctor.browser.get(`/medication/prescriptions/${prescriptionId}`)),
    ).toBe(404);
    expect(
      await statusOf(
        once(other.pharmacist.browser, `/medication/batches/${batchId}/disposal`, {
          quantity: 1,
          reason: 'x',
        }),
      ),
    ).toBe(404);
    expect(
      await statusOf(
        other.doctor.browser.post('/medication/prescriptions', {
          residentId: other.person.id,
          ...scheduled(medicationId),
        }),
      ),
    ).toBe(400);
  });
});

describe('medication stock', () => {
  it('needs a request key and performs a repeated request once', async () => {
    const t = await team();
    const medicationId = await medicine(t);
    const body = {
      facilityId: t.tenant.facilityId,
      medicationId,
      batchNumber: 'ONE',
      expiresOn: dayFromNow(60),
      quantity: 20,
    };
    expect(await codeOf(t.pharmacist.browser.post('/medication/batches', body))).toBe(
      'IDEMPOTENCY_KEY_REQUIRED',
    );
    const key = randomUUID();
    const [first, second] = await Promise.all([
      once(t.pharmacist.browser, '/medication/batches', body, key),
      once(t.pharmacist.browser, '/medication/batches', body, key),
    ]);
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(first.body.data).toEqual(second.body.data);
    expect(await batchQuantity(first.body.data.batchId)).toBe(20);
    expect(
      await codeOf(
        once(t.pharmacist.browser, '/medication/batches', { ...body, quantity: 5 }, key),
      ),
    ).toBe('IDEMPOTENCY_MISMATCH');
    expect(
      await codeOf(
        once(t.pharmacist.browser, '/medication/batches', { ...body, expiresOn: dayFromNow(61) }),
      ),
    ).toBe('BATCH_MISMATCH');
    expect(
      await statusOf(
        once(t.pharmacist.browser, '/medication/batches', {
          ...body,
          batchNumber: 'OLD',
          expiresOn: today,
        }),
      ),
    ).toBe(400);
  });

  it('never goes negative and balances against its ledger', async () => {
    const t = await team();
    const medicationId = await medicine(t);
    const batchId = await stock(t, medicationId, 10);
    const path = `/medication/batches/${batchId}`;
    const results = await Promise.all(
      [7, 7].map((quantity) =>
        once(t.pharmacist.browser, `${path}/disposal`, { quantity, reason: 'Broken' }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await batchQuantity(batchId)).toBe(3);
    expect(
      await codeOf(
        once(t.pharmacist.browser, `${path}/adjustment`, {
          countedQuantity: 2,
          expectedQuantity: 10,
          reason: 'Count',
        }),
      ),
    ).toBe('STOCK_CHANGED');
    await ok(
      once(t.pharmacist.browser, `${path}/adjustment`, {
        countedQuantity: 2.5,
        expectedQuantity: 3,
        reason: 'Half tablet missing',
      }),
      201,
    );

    const second = await world.facility(t.tenant.organizationId);
    const admin = t.admin.browser;
    const { batchId: moved } = await ok(
      once(admin, `${path}/transfer`, {
        toFacilityId: second.facilityId,
        quantity: 2,
        reason: 'Needed there',
      }),
      201,
    );
    expect([await batchQuantity(batchId), await batchQuantity(moved)]).toEqual([0.5, 2]);

    // The database itself refuses a balance the movements do not explain.
    await expect(
      world.prisma.medicationBatch.update({ where: { id: batchId }, data: { quantity: 99 } }),
    ).rejects.toThrow();
    await expect(world.prisma.stockMovement.deleteMany()).rejects.toThrow();

    await ok(
      t.pharmacist.browser.put('/medication/stock/reorder-level', {
        facilityId: t.tenant.facilityId,
        medicationId,
        reorderLevel: 5,
      }),
    );
    const [level] = await ok(t.pharmacist.browser.get('/medication/stock'));
    expect(level).toMatchObject({ available: 0.5, low: true, reorderLevel: 5 });
    expect((await ok(t.nurse.browser.get('/medication/summary'))).stock.low).toBe(1);
  });
});

describe('prescriptions', () => {
  it('refuse allergy conflicts and duplicates, and change only by amendment', async () => {
    const t = await team();
    const medicationId = await medicine(t, `Penicillin ${randomUUID().slice(0, 6)}`);
    await ok(
      t.nurse.browser.post(`/clinical/residents/${t.person.id}/allergies`, {
        substance: 'Penicillin',
        category: 'MEDICATION',
        severity: 'SEVERE',
      }),
      201,
    );
    const body = { residentId: t.person.id, ...scheduled(medicationId) };
    const send = (extra: object = {}) =>
      t.doctor.browser.post('/medication/prescriptions', { ...body, ...extra });
    expect(await codeOf(send())).toBe('ALLERGY_CONFLICT');
    expect(await statusOf(t.nurse.browser.post('/medication/prescriptions', body))).toBe(403);
    const { id: prescriptionId } = await ok(
      send({ allergyOverride: 'Fictional specialist advice' }),
      201,
    );
    expect(await codeOf(send({ allergyOverride: 'x' }))).toBe('DUPLICATE_PRESCRIPTION');
    const path = `/medication/prescriptions/${prescriptionId}`;
    const first = await ok(t.nurse.browser.get(path));
    expect(first).toMatchObject({ allergyConflicts: ['Penicillin'], verified: null });
    expect(first.events.map((e: { kind: string }) => e.kind)).toEqual([
      'PRESCRIBED',
      'ALLERGY_OVERRIDE',
    ]);

    await expect(
      world.prisma.prescription.update({ where: { id: prescriptionId }, data: { dose: 9 } }),
    ).rejects.toThrow();
    const { id: nextId } = await ok(
      t.doctor.browser.post(`${path}/amendments`, {
        ...scheduled(medicationId, { dose: 2, allergyOverride: 'Same advice' }),
        reason: 'Dose raised',
        version: 1,
      }),
      201,
    );
    expect(await ok(t.doctor.browser.get(path))).toMatchObject({
      status: 'SUPERSEDED',
      replacedBy: nextId,
      dose: 1,
    });
    expect(
      await codeOf(
        t.doctor.browser.post(`${path}/status`, { status: 'ACTIVE', reason: 'x', version: 2 }),
      ),
    ).toBe('PRESCRIPTION_CLOSED');
  });

  it('are verified by the pharmacy before dispensing, and queries stop supply', async () => {
    const t = await team();
    const medicationId = await medicine(t);
    const batchId = await stock(t, medicationId, 30);
    const expired = await stock(t, medicationId, 5);
    const prescriptionId = await prescribe(t, scheduled(medicationId));
    const path = `/medication/prescriptions/${prescriptionId}`;
    const supply = { prescriptionId, batchId, quantity: 14 };
    expect(await codeOf(once(t.pharmacist.browser, '/medication/dispensings', supply))).toBe(
      'NOT_VERIFIED',
    );
    await ok(
      t.pharmacist.browser.post(`${path}/queries`, { note: 'Confirm dose', version: 1 }),
      201,
    );
    expect(await codeOf(t.pharmacist.browser.post(`${path}/verification`, { version: 2 }))).toBe(
      'QUERY_OPEN',
    );
    await ok(t.doctor.browser.post(`${path}/answers`, { note: 'Confirmed', version: 2 }), 201);
    await ok(t.pharmacist.browser.post(`${path}/verification`, { version: 3 }));

    const { id: requestId } = await ok(
      t.nurse.browser.post('/medication/requests', { prescriptionId, quantity: 14 }),
      201,
    );
    expect(
      await codeOf(t.nurse.browser.post('/medication/requests', { prescriptionId, quantity: 1 })),
    ).toBe('REQUEST_OPEN');
    await expect(
      world.prisma.medicationBatch.update({
        where: { id: expired },
        data: { expiresOn: date(dayFromNow(-1)) },
      }),
    ).rejects.toThrow();
    await world.prisma.$transaction([
      world.prisma.$executeRawUnsafe(`SET LOCAL session_replication_role = replica`),
      world.prisma
        .$executeRaw`UPDATE medication_batches SET expires_on = CURRENT_DATE - 1 WHERE id = ${expired}::uuid`,
    ]);
    expect(
      await codeOf(
        once(t.pharmacist.browser, '/medication/dispensings', {
          ...supply,
          batchId: expired,
          quantity: 1,
        }),
      ),
    ).toBe('BATCH_EXPIRED');
    expect(
      await codeOf(
        once(t.pharmacist.browser, '/medication/dispensings', { ...supply, quantity: 31 }),
      ),
    ).toBe('INSUFFICIENT_STOCK');
    const key = randomUUID();
    const dispensed = await ok(
      once(t.pharmacist.browser, '/medication/dispensings', { ...supply, requestId }, key),
      201,
    );
    await ok(
      once(t.pharmacist.browser, '/medication/dispensings', { ...supply, requestId }, key),
      201,
    );
    expect(await batchQuantity(batchId)).toBe(16);
    expect((await ok(t.nurse.browser.get(path))).supply).toBe(14);
    const [request] = await ok(t.pharmacist.browser.get('/medication/requests'));
    expect(request.status).toBe('FULFILLED');

    const returns = `/medication/dispensings/${dispensed.id}/returns`;
    expect(
      await codeOf(
        once(t.pharmacist.browser, returns, { quantity: 15, restock: true, reason: 'x' }),
      ),
    ).toBe('RETURN_TOO_LARGE');
    await ok(
      once(t.pharmacist.browser, returns, { quantity: 4, restock: true, reason: 'Unopened' }),
      201,
    );
    await ok(
      once(t.pharmacist.browser, returns, { quantity: 2, restock: false, reason: 'Damaged' }),
      201,
    );
    expect(await batchQuantity(batchId)).toBe(20);
    expect((await ok(t.nurse.browser.get(path))).supply).toBe(8);
  });
});

describe('medication administration', () => {
  const entry = (prescriptionId: string, extra: object = {}) => ({
    prescriptionId,
    scheduledDate: yesterday,
    scheduledTime: '23:59',
    outcome: 'ADMINISTERED',
    occurredAt: minutesAgo(1),
    dose: 1,
    ...extra,
  });

  it('records each scheduled dose once, even under concurrent requests', async () => {
    const t = await team();
    const medicationId = await medicine(t);
    const prescriptionId = await prescribe(t, scheduled(medicationId));
    await writtenYesterday(prescriptionId);
    const other = await world.signedIn('NURSE', facilityOf(t.tenant));
    const yesterdayAt = new Date(`${yesterday}T23:59:00Z`).toISOString();
    const body = entry(prescriptionId, { occurredAt: yesterdayAt });
    const results = await Promise.all([
      once(t.nurse.browser, '/medication/administrations', body),
      once(other.browser, '/medication/administrations', body),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const post = (extra: object) =>
      once(t.nurse.browser, '/medication/administrations', { ...body, ...extra });
    expect(await codeOf(post({}))).toBe('DOSE_ALREADY_RECORDED');
    expect(await codeOf(post({ scheduledTime: '12:00' }))).toBe('NOT_SCHEDULED');
    expect(await codeOf(post({ scheduledDate: dayFromNow(-5) }))).toBe('DATE_CLOSED');
    expect(await codeOf(post({ scheduledTime: '00:00', dose: 2 }))).toBe('DOSE_TOO_HIGH');
    expect(await statusOf(post({ scheduledTime: '00:00', dose: 0.5 }))).toBe(400);
    expect(await statusOf(post({ scheduledTime: '00:00', outcome: 'REFUSED', dose: null }))).toBe(
      400,
    );

    // An amendment does not let the same dose be given again.
    const path = `/medication/prescriptions/${prescriptionId}`;
    const { id: nextId } = await ok(
      t.doctor.browser.post(`${path}/amendments`, {
        ...scheduled(medicationId),
        reason: 'Clarified',
        version: 1,
      }),
      201,
    );
    await writtenYesterday(nextId);
    expect(await codeOf(post({ prescriptionId: nextId }))).toBe('DOSE_ALREADY_RECORDED');

    const schedule = await ok(t.nurse.browser.get(`/medication/schedule?date=${yesterday}`));
    const doses = schedule.residents[0].doses;
    expect(doses.map((d: { scheduledTime: string; state: string }) => d.state)).toContain(
      'ADMINISTERED',
    );
    expect(
      doses.filter((d: { scheduledTime: string }) => d.scheduledTime === '23:59'),
    ).toHaveLength(1);
  });

  it('still records a dose that fell due before the prescription was stopped', async () => {
    const t = await team();
    const medicationId = await medicine(t);
    const prescriptionId = await prescribe(t, scheduled(medicationId));
    await writtenYesterday(prescriptionId);
    await ok(
      t.doctor.browser.post(`/medication/prescriptions/${prescriptionId}/status`, {
        status: 'DISCONTINUED',
        reason: 'Fictional',
        version: 1,
      }),
    );
    const list = await ok(t.nurse.browser.get(`/medication/schedule?date=${yesterday}`));
    expect(list.residents[0].doses).toHaveLength(2);
    const post = (occurredAt: string) =>
      once(t.nurse.browser, '/medication/administrations', entry(prescriptionId, { occurredAt }));
    expect(await codeOf(post(minutesAgo(0)))).toBe('PRESCRIPTION_INACTIVE');
    await ok(post(new Date(`${yesterday}T23:59:00Z`).toISOString()), 201);
  });

  it('keeps corrections, escalates exceptions and refuses allergens', async () => {
    const t = await team();
    const medicationId = await medicine(t);
    const prescriptionId = await prescribe(t, scheduled(medicationId));
    await writtenYesterday(prescriptionId);
    const at = new Date(`${yesterday}T00:05:00Z`).toISOString();
    const refused = await ok(
      once(t.nurse.browser, '/medication/administrations', {
        ...entry(prescriptionId, { scheduledTime: '00:00', occurredAt: at }),
        outcome: 'REFUSED',
        dose: null,
        reason: 'Did not want it',
        escalate: true,
      }),
      201,
    );
    expect((await ok(t.doctor.browser.get('/clinical/escalations')))[0]).toMatchObject({
      source: 'MEDICATION',
      status: 'OPEN',
    });
    const correction = {
      outcome: 'ADMINISTERED',
      occurredAt: at,
      dose: 1,
      correctionReason: 'Took it after all',
    };
    const path = `/medication/administrations/${refused.id}/corrections`;
    await ok(once(t.nurse.browser, path, correction), 201);
    expect(await codeOf(once(t.nurse.browser, path, correction))).toBe('ALREADY_CORRECTED');
    const history = await ok(t.nurse.browser.get('/medication/administrations'));
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      outcome: 'ADMINISTERED',
      correction: { reason: 'Took it after all' },
    });
    await expect(world.prisma.medicationAdministration.deleteMany()).rejects.toThrow();

    // An allergy recorded after prescribing stops the next dose.
    const name = (await world.prisma.medication.findUniqueOrThrow({ where: { id: medicationId } }))
      .name;
    await ok(
      t.nurse.browser.post(`/clinical/residents/${t.person.id}/allergies`, {
        substance: name,
        category: 'MEDICATION',
        severity: 'MODERATE',
      }),
      201,
    );
    expect(
      await codeOf(
        once(
          t.nurse.browser,
          '/medication/administrations',
          entry(prescriptionId, {
            occurredAt: new Date(`${yesterday}T23:59:00Z`).toISOString(),
          }),
        ),
      ),
    ).toBe('ALLERGY_CONFLICT');
  });

  it('limits as-needed doses and stops everything when the residency ends', async () => {
    const t = await team();
    const medicationId = await medicine(t);
    const prescriptionId = await prescribe(t, asNeeded(medicationId));
    await writtenYesterday(prescriptionId);
    const give = (minutes: number) =>
      once(t.nurse.browser, '/medication/administrations', {
        prescriptionId,
        scheduledDate: today,
        scheduledTime: null,
        outcome: 'ADMINISTERED',
        occurredAt: minutesAgo(minutes),
        dose: 1,
        reason: 'Discomfort',
      });
    await ok(give(600), 201);
    expect(await codeOf(give(500))).toBe('PRN_TOO_SOON');
    await ok(give(300), 201);
    expect(await codeOf(give(1))).toBe('PRN_LIMIT');

    await ok(
      t.admin.browser.post(`/residents/${t.person.id}/discharge`, {
        dischargedOn: today,
        destination: 'Home',
        reason: 'Fictional',
        version: 1,
      }),
      201,
    );
    const closed = await ok(t.doctor.browser.get(`/medication/prescriptions/${prescriptionId}`));
    expect(closed.status).toBe('DISCONTINUED');
    expect(await codeOf(give(0))).toBeDefined();
    const trail = await world.prisma.auditLog.findMany({ where: { category: 'MEDICATION' } });
    expect(JSON.stringify(trail.map((row) => row.metadata))).not.toContain('Discomfort');
  });
});
