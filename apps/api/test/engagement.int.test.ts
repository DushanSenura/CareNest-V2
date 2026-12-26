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
const tomorrow = dayFromNow(1);
const date = (value: string) => new Date(`${value}T00:00:00Z`);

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
  const [coordinator, reception, driver, manager, carer] = await Promise.all([
    world.signedIn('ACTIVITIES_COORDINATOR', place),
    world.signedIn('RECEPTIONIST', place),
    world.signedIn('TRANSPORTATION_COORDINATOR', place),
    world.signedIn('CARE_MANAGER', place),
    world.signedIn('CAREGIVER', place),
  ]);
  const person = await resident(tenant);
  return { tenant, coordinator, reception, driver, manager, carer, person };
}
type Team = Awaited<ReturnType<typeof team>>;

type Method = 'get' | 'post' | 'put' | 'patch';
const ACTIVITY: Permission[] = ['activities.read', 'activities.manage'];
const VISIT: Permission[] = ['visitors.read', 'visitors.manage'];
const TRIPS: Permission[] = [
  'transportation.read',
  'transportation.request',
  'transportation.manage',
];
const FLEET: Permission[] = ['transportation.read', 'transportation.manage'];
const CLINICAL: Permission[] = ['care_plans.review', 'medical_history.manage'];
const DESK: Permission[] = ['visitors.manage'];
const OPERATE: Permission[] = ['transportation.manage'];
const ROUTES: [Method, string, Permission[]][] = [
  ['get', '/activities/options', ACTIVITY],
  ['get', '/activities/report', ACTIVITY],
  ['get', `/activities/residents/${id}/profile`, ACTIVITY],
  ['put', `/activities/residents/${id}/profile`, ['activities.manage']],
  ['post', `/activities/residents/${id}/restrictions`, CLINICAL],
  ['post', `/activities/restrictions/${id}/lift`, CLINICAL],
  ['get', '/activities', ACTIVITY],
  ['get', `/activities/${id}`, ACTIVITY],
  ['post', '/activities', ['activities.manage']],
  ['put', `/activities/${id}`, ['activities.manage']],
  ['post', `/activities/${id}/closure`, ['activities.manage']],
  ['post', `/activities/${id}/participants`, ['activities.manage']],
  ['put', `/activities/${id}/participants/${id}`, ['activities.manage']],
  ['get', '/visits/options', VISIT],
  ['get', '/visits', VISIT],
  ['post', '/visits', DESK],
  ['post', `/visits/${id}/decision`, DESK],
  ['post', `/visits/${id}/check-in`, DESK],
  ['post', `/visits/${id}/check-out`, DESK],
  ['post', `/visits/${id}/closure`, DESK],
  ['get', '/visitors', VISIT],
  ['put', `/visitors/${id}`, DESK],
  ['get', '/visits/report', VISIT],
  ['get', '/transport/availability', FLEET],
  ['post', `/transport/trips/${id}/boarding`, OPERATE],
  ['post', `/transport/vehicles/${id}/faults`, OPERATE],
  [
    'post',
    `/visitors/${id}/restrictions`,
    ['visitors.manage', 'residents.update', 'care_plans.review'],
  ],
  ['post', `/visitors/restrictions/${id}/lift`, ['residents.update', 'care_plans.review']],
  ['get', '/reception/summary', VISIT],
  ['get', '/reception/calls', DESK],
  ['post', '/reception/calls', DESK],
  ['post', `/reception/calls/${id}/follow-up`, DESK],
  ['get', '/reception/deliveries', DESK],
  ['post', '/reception/deliveries', DESK],
  ['post', `/reception/deliveries/${id}/handover`, DESK],
  ['get', '/transport/options', TRIPS],
  ['get', '/transport/summary', FLEET],
  ['get', '/transport/report', FLEET],
  ['get', '/transport/trips', TRIPS],
  ['get', `/transport/trips/${id}`, TRIPS],
  ['post', '/transport/trips', ['transportation.request', 'transportation.manage']],
  ['post', `/transport/trips/${id}/approval`, OPERATE],
  ['put', `/transport/trips/${id}/schedule`, OPERATE],
  ['post', `/transport/trips/${id}/assignment`, OPERATE],
  ['post', `/transport/trips/${id}/start`, OPERATE],
  ['post', `/transport/trips/${id}/completion`, OPERATE],
  [
    'post',
    `/transport/trips/${id}/cancellation`,
    ['transportation.request', 'transportation.manage'],
  ],
  ['get', '/transport/vehicles', FLEET],
  ['post', '/transport/vehicles', OPERATE],
  ['put', `/transport/vehicles/${id}`, OPERATE],
  ['get', '/transport/logs', FLEET],
  ['post', `/transport/vehicles/${id}/logs`, OPERATE],
  ['get', '/transport/drivers', FLEET],
  ['post', '/transport/drivers', OPERATE],
  ['put', `/transport/drivers/${id}`, OPERATE],
];

describe('activities, visitors and transport authorization', () => {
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
  });
});

describe('activities', () => {
  const activity = (t: Team, extra: object = {}) => ({
    facilityId: t.tenant.facilityId,
    title: 'Fictional chair exercise',
    category: 'GROUP_EXERCISE',
    activityDate: today,
    startTime: '10:00',
    endTime: '11:00',
    ...extra,
  });
  const plan = async (t: Team, extra: object = {}) =>
    (await ok(t.coordinator.browser.post('/activities', activity(t, extra)), 201)).id as string;

  it('respects capacity, preferences and clinical restrictions', async () => {
    const t = await team();
    const second = await resident(t.tenant);
    const activityId = await plan(t, { capacity: 1 });
    const enrol = (residentId: string, extra: object = {}) =>
      t.coordinator.browser.post(`/activities/${activityId}/participants`, {
        residentId,
        ...extra,
      });
    const results = await Promise.all([enrol(t.person.id), enrol(second.id)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);

    const open = await plan(t);
    const join = (extra: object = {}) =>
      t.coordinator.browser.post(`/activities/${open}/participants`, {
        residentId: t.person.id,
        ...extra,
      });
    await ok(
      t.coordinator.browser.put(`/activities/residents/${t.person.id}/profile`, {
        declines: ['GROUP_EXERCISE'],
      }),
    );
    expect(await codeOf(join())).toBe('PREFERENCE');
    await ok(join({ preferenceOverride: 'Asked to try it today' }), 201);
    // A coordinator cannot add or remove a clinical restriction.
    const restrictions = `/activities/residents/${t.person.id}/restrictions`;
    const body = { categories: ['GROUP_EXERCISE'], reason: 'Fictional recovery' };
    expect(await statusOf(t.coordinator.browser.post(restrictions, body))).toBe(403);
    const added = await ok(t.manager.browser.post(restrictions, body), 201);
    expect(added.withdrawn).toBeGreaterThanOrEqual(1);
    expect(await codeOf(join({ preferenceOverride: 'Asked again' }))).toBe('RESTRICTED');
    await ok(
      t.manager.browser.post(`/activities/restrictions/${added.id}/lift`, { note: 'Recovered' }),
    );
    await ok(join({ preferenceOverride: 'Asked again' }), 201);
  });

  it('takes only staff of the facility as helpers', async () => {
    const t = await team();
    const other = await team();
    const post = (assistantIds: string[]) =>
      t.coordinator.browser.post('/activities', activity(t, { assistantIds }));
    expect(await statusOf(post([other.carer.user.id]))).toBe(400);
    const { id: activityId } = await ok(post([t.carer.user.id]), 201);
    const detail = await ok(t.coordinator.browser.get(`/activities/${activityId}`));
    expect(detail.assistants.map((p: { id: string }) => p.id)).toEqual([t.carer.user.id]);
  });

  it('is completed only after attendance is recorded, and then stays closed', async () => {
    const t = await team();
    const activityId = await plan(t);
    const base = `/activities/${activityId}`;
    await ok(t.coordinator.browser.post(`${base}/participants`, { residentId: t.person.id }), 201);
    const close = () =>
      t.coordinator.browser.post(`${base}/closure`, {
        status: 'COMPLETED',
        outcome: 'Went well',
        version: 1,
      });
    expect(await codeOf(close())).toBe('ATTENDANCE_MISSING');
    await ok(
      t.coordinator.browser.put(`${base}/participants/${t.person.id}`, {
        status: 'ATTENDED',
        engagement: 'HIGH',
        enjoyment: 4,
      }),
    );
    await ok(close());
    expect(
      await codeOf(
        t.coordinator.browser.put(`${base}/participants/${t.person.id}`, { status: 'ABSENT' }),
      ),
    ).toBe('ACTIVITY_CLOSED');
    const report = await ok(
      t.coordinator.browser.get(`/activities/report?from=${today}&to=${today}`),
    );
    expect(report).toMatchObject({ activities: 1, attendances: 1, averageEnjoyment: 4 });
    // An unassigned caregiver sees the activity but not who attended.
    expect((await ok(t.carer.browser.get(base))).participants).toEqual([]);
    const other = await team();
    expect(await statusOf(other.coordinator.browser.get(base))).toBe(404);
    const events = await ok(
      t.coordinator.browser.get(`/calendar?from=${today}&to=${today}&source=ACTIVITY`),
    );
    expect(events).toHaveLength(1);
  });
});

describe('visitors and reception', () => {
  it('removes contact details without consent and counts visits without naming anyone', async () => {
    const t = await team();
    await ok(
      t.reception.browser.post('/visits', {
        facilityId: t.tenant.facilityId,
        residentId: t.person.id,
        visitorName: 'Fictional Consenting Visitor',
        visitorPhone: '0000000000',
        purpose: 'Visit',
        visitDate: today,
        startTime: '10:00',
        endTime: '11:00',
        partySize: 1,
        walkIn: true,
        hoursOverride: 'Fictional reason',
      }),
      201,
    );
    const [visitor] = await ok(t.reception.browser.get('/visitors'));
    const save = (contactConsent: boolean) =>
      t.reception.browser.put(`/visitors/${visitor.id}`, {
        name: visitor.name,
        phone: '0000000000',
        contactConsent,
        consentNote: 'Fictional note',
      });
    await ok(save(true));
    expect((await ok(t.reception.browser.get('/visitors')))[0]).toMatchObject({
      phone: '0000000000',
      consentOn: today,
    });
    await ok(save(false));
    expect((await ok(t.reception.browser.get('/visitors')))[0]).toMatchObject({
      phone: null,
      consentOn: null,
    });
    const report = await ok(t.reception.browser.get(`/visits/report?from=${today}&to=${today}`));
    expect(report).toMatchObject({ visits: 1, checkedIn: 1, visitors: 1 });
    expect(JSON.stringify(report)).not.toContain('Fictional Consenting');

    const other = await team();
    expect(
      await statusOf(
        other.reception.browser.put(`/visitors/${visitor.id}`, {
          name: 'Other',
          contactConsent: false,
        }),
      ),
    ).toBe(404);
    expect(
      await ok(other.reception.browser.get(`/visits/report?from=${today}&to=${today}`)),
    ).toMatchObject({ visits: 0, restrictionsAdded: 0 });
  });

  const visit = (t: Team, extra: object = {}) => ({
    facilityId: t.tenant.facilityId,
    residentId: t.person.id,
    visitorName: 'Fictional Visitor',
    purpose: 'Family visit',
    visitDate: today,
    startTime: '10:00',
    endTime: '11:00',
    partySize: 1,
    ...extra,
  });

  it('moves from request to departure with a pass, honouring visiting hours', async () => {
    const t = await team();
    await world.prisma.facilitySettings.create({
      data: { ...facilityOf(t.tenant), visitingFrom: '09:00', visitingTo: '17:00' },
    });
    const { browser } = t.reception;
    expect(
      await codeOf(browser.post('/visits', visit(t, { startTime: '18:00', endTime: '19:00' }))),
    ).toBe('OUTSIDE_HOURS');
    const { id: visitId } = await ok(browser.post('/visits', visit(t)), 201);
    const path = `/visits/${visitId}`;
    expect(await codeOf(browser.post(`${path}/check-in`, { version: 1 }))).toBe('INVALID_STATE');
    await ok(browser.post(`${path}/decision`, { decision: 'APPROVED', version: 1 }));
    await ok(browser.post(`${path}/check-in`, { version: 2 }));
    expect((await ok(browser.get('/reception/summary'))).today.onSite).toBe(1);
    await ok(browser.post(`${path}/check-out`, { version: 3 }));
    const [row] = await ok(browser.get('/visits?when=today'));
    expect(row).toMatchObject({ status: 'CHECKED_OUT' });
    expect(row.passNumber).toMatch(/^VIS-\d{4}-\d{4}$/);
    await expect(world.prisma.visit.delete({ where: { id: visitId } })).rejects.toThrow();
  });

  it('refuses restricted visitors, and the desk cannot lift the restriction', async () => {
    const t = await team();
    const { browser } = t.reception;
    const { id: visitId } = await ok(browser.post('/visits', visit(t)), 201);
    const [booked] = await ok(browser.get('/visits'));
    const visitorId = booked.visitor.id;
    const added = await ok(
      browser.post(`/visitors/${visitorId}/restrictions`, {
        residentId: t.person.id,
        reason: 'Fictional',
      }),
      201,
    );
    expect(added.cancelled).toBe(1);
    expect((await world.prisma.visit.findUniqueOrThrow({ where: { id: visitId } })).status).toBe(
      'CANCELLED',
    );
    expect(
      await codeOf(
        browser.post('/visits', visit(t, { visitorId, visitorName: null, walkIn: true })),
      ),
    ).toBe('VISITOR_RESTRICTED');
    const lift = `/visitors/restrictions/${added.id}/lift`;
    expect(await statusOf(browser.post(lift, { note: 'x' }))).toBe(403);
    await ok(t.manager.browser.post(lift, { note: 'Agreed with family' }));
    await ok(
      browser.post('/visits', visit(t, { visitorId, visitorName: null, walkIn: true })),
      201,
    );
    const other = await team();
    expect(await ok(other.reception.browser.get('/visitors'))).toEqual([]);
    expect(
      await statusOf(other.reception.browser.post(`/visits/${visitId}/check-in`, { version: 2 })),
    ).toBe(404);
  });

  it('logs calls to follow up and deliveries to hand over', async () => {
    const t = await team();
    const { browser } = t.reception;
    const facilityId = t.tenant.facilityId;
    const call = await ok(
      browser.post('/reception/calls', {
        facilityId,
        callerName: 'Fictional Caller',
        subject: 'Question',
        followUpNeeded: true,
      }),
      201,
    );
    await ok(browser.post(`/reception/calls/${call.id}/follow-up`));
    expect(await codeOf(browser.post(`/reception/calls/${call.id}/follow-up`))).toBe(
      'NOTHING_TO_FOLLOW_UP',
    );
    const parcel = await ok(
      browser.post('/reception/deliveries', {
        facilityId,
        recipient: 'Fictional Recipient',
        residentId: t.person.id,
        description: 'Parcel',
      }),
      201,
    );
    const handover = `/reception/deliveries/${parcel.id}/handover`;
    await ok(browser.post(handover, { handedTo: 'Fictional Recipient' }));
    expect(await codeOf(browser.post(handover, { handedTo: 'Someone' }))).toBe(
      'ALREADY_HANDED_OVER',
    );
  });
});

describe('transportation', () => {
  const trip = (t: Team, extra: object = {}) => ({
    facilityId: t.tenant.facilityId,
    residentId: t.person.id,
    purpose: 'Fictional clinic visit',
    pickup: 'Fictional House',
    destination: 'Fictional Clinic',
    tripDate: today,
    departTime: '09:00',
    returnTime: '11:00',
    passengers: 2,
    wheelchairRequired: true,
    ...extra,
  });

  async function fleet(t: Team, vehicle: object = {}, licence = dayFromNow(200)) {
    const { browser } = t.driver;
    const { id: vehicleId } = await ok(
      browser.post('/transport/vehicles', {
        facilityId: t.tenant.facilityId,
        registration: `FX-${randomUUID().slice(0, 6)}`,
        name: 'Fictional van',
        seats: 6,
        wheelchairSpaces: 1,
        status: 'AVAILABLE',
        ...vehicle,
      }),
      201,
    );
    const { id: driverId } = await ok(
      browser.post('/transport/drivers', {
        facilityId: t.tenant.facilityId,
        name: 'Fictional Driver',
        licenceExpiresOn: licence,
        active: true,
      }),
      201,
    );
    return { vehicleId: vehicleId as string, driverId: driverId as string };
  }

  /** Approves and schedules a new request, leaving it ready to assign (version 3). */
  async function scheduled(t: Team, extra: object = {}) {
    const body = trip(t, extra);
    const { id: tripId } = await ok(t.manager.browser.post('/transport/trips', body), 201);
    const path = `/transport/trips/${tripId}`;
    await ok(t.driver.browser.post(`${path}/approval`, { version: 1 }));
    const when: Record<string, unknown> = { ...body };
    delete when.facilityId;
    delete when.residentId;
    await ok(t.driver.browser.put(`${path}/schedule`, { ...when, version: 2 }));
    return path;
  }

  it('assigns only a suitable, licensed and free vehicle and driver, then records the trip', async () => {
    const t = await team();
    const small = await fleet(t, { wheelchairSpaces: 0 });
    const lapsed = await fleet(t, {}, dayFromNow(-1));
    const good = await fleet(t);
    const first = await scheduled(t);
    const second = await scheduled(t, { departTime: '10:00', returnTime: '12:00' });
    const assign = (path: string, pair: object, version = 3) =>
      t.driver.browser.post(`${path}/assignment`, { ...pair, version });
    expect(await codeOf(assign(first, small))).toBe('NOT_ACCESSIBLE');
    expect(await codeOf(assign(first, lapsed))).toBe('LICENCE_EXPIRED');
    const results = await Promise.all([assign(first, good), assign(second, good)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = results[0]!.status === 200 ? first : second;
    await ok(t.driver.browser.post(`${winner}/start`, { odometerStart: 100, version: 4 }));
    expect(
      await statusOf(
        t.driver.browser.post(`${winner}/completion`, {
          odometerEnd: 90,
          outcome: 'Back',
          version: 5,
        }),
      ),
    ).toBe(400);
    await ok(
      t.driver.browser.post(`${winner}/completion`, {
        odometerEnd: 130,
        outcome: 'Back safely',
        version: 5,
      }),
    );
    await ok(
      t.driver.browser.post(`/transport/vehicles/${good.vehicleId}/logs`, {
        kind: 'FUEL',
        loggedOn: today,
        litres: 20.5,
        cost: 6000,
        note: 'Fictional fuel',
      }),
      201,
    );
    const report = await ok(t.driver.browser.get(`/transport/report?from=${today}&to=${today}`));
    expect(report).toMatchObject({ distance: 30, litres: '20.50', cost: '6000.00' });
    const detail = await ok(t.driver.browser.get(winner));
    expect(detail.events.map((e: { status: string }) => e.status)).toEqual([
      'REQUESTED',
      'APPROVED',
      'SCHEDULED',
      'ASSIGNED',
      'IN_PROGRESS',
      'COMPLETED',
    ]);
    await expect(world.prisma.tripEvent.deleteMany()).rejects.toThrow();
    await expect(world.prisma.vehicleLog.deleteMany()).rejects.toThrow();
  });

  it('records pick-up and drop-off, availability and faults sent to maintenance', async () => {
    const t = await team();
    const pair = await fleet(t);
    const path = await scheduled(t);
    // A driver with an account is told of the trip; the notice names nobody.
    const account = await world.signedIn('CAREGIVER', {
      organizationId: t.tenant.organizationId,
      facilityId: t.tenant.facilityId,
    });
    await world.prisma.driver.update({
      where: { id: pair.driverId },
      data: { userId: account.user.id },
    });
    await ok(t.driver.browser.post(`${path}/assignment`, { ...pair, version: 3 }));
    expect(
      await world.prisma.notification.findMany({
        where: { userId: account.user.id },
        select: { title: true, path: true },
      }),
    ).toEqual([{ title: 'You have been assigned to a trip', path: 'trips' }]);
    const board = (stage: string, version: number) =>
      t.driver.browser.post(`${path}/boarding`, { stage, version });
    expect(await codeOf(board('PICKED_UP', 4))).toBe('INVALID_STATE');
    const free = (from: string, to: string) =>
      ok(t.driver.browser.get(`/transport/availability?date=${today}&from=${from}&to=${to}`));
    expect((await free('10:00', '10:30')).vehicles[0].unavailable).toContain('Out on');
    expect((await free('12:00', '13:00')).vehicles[0].unavailable).toBeNull();
    await ok(t.driver.browser.post(`${path}/start`, { odometerStart: 1, version: 4 }));
    expect(await codeOf(board('DROPPED_OFF', 5))).toBe('NOT_PICKED_UP');
    await ok(board('PICKED_UP', 5));
    expect(await codeOf(board('PICKED_UP', 6))).toBe('ALREADY_RECORDED');
    await ok(board('DROPPED_OFF', 6));
    const detail = await ok(t.driver.browser.get(path));
    expect(detail.pickedUpAt).not.toBeNull();
    expect(detail.droppedOffAt).not.toBeNull();

    const fault = (takeOutOfService: boolean) =>
      t.driver.browser.post(`/transport/vehicles/${pair.vehicleId}/faults`, {
        title: 'Fictional brake noise',
        description: 'Fictional',
        priority: 'HIGH',
        takeOutOfService,
      });
    expect(await codeOf(fault(true))).toBe('VEHICLE_ON_TRIP');
    await ok(fault(false), 201);
    const [vehicle] = await ok(t.driver.browser.get('/transport/vehicles'));
    expect(vehicle.faults).toHaveLength(1);
    expect(
      await world.prisma.maintenanceRequest.count({ where: { vehicleId: pair.vehicleId } }),
    ).toBe(1);
    const other = await team();
    expect(
      await statusOf(
        other.driver.browser.post(`/transport/vehicles/${pair.vehicleId}/faults`, {
          title: 'x',
          description: 'x',
          priority: 'LOW',
          takeOutOfService: true,
        }),
      ),
    ).toBe(404);
  });

  it('lets requesters see and withdraw their own requests, and only before approval', async () => {
    const t = await team();
    const desk = t.reception.browser;
    const mine = await ok(desk.post('/transport/trips', trip(t, { residentId: null })), 201);
    expect(mine.reference).toMatch(/^TRP-/);
    const options = await ok(desk.get('/transport/options'));
    expect(options.vehicles).toEqual([]);
    const path = `/transport/trips/${mine.id}`;
    await ok(t.driver.browser.post(`${path}/approval`, { version: 1 }));
    expect(await codeOf(desk.post(`${path}/cancellation`, { reason: 'x', version: 2 }))).toBe(
      'INVALID_STATE',
    );
    // Someone with no connection to a general request cannot see it.
    const nurse = await world.signedIn('NURSE', facilityOf(t.tenant));
    expect(await statusOf(nurse.browser.get(path))).toBe(404);
  });

  it('arranges transport for an appointment once, and releases it when a residency ends', async () => {
    const t = await team();
    const appointment = await world.prisma.appointment.create({
      data: {
        ...facilityOf(t.tenant),
        residentId: t.person.id,
        category: 'MEDICAL',
        title: 'Fictional appointment',
        startsAt: new Date(`${tomorrow}T09:00:00Z`),
        endsAt: new Date(`${tomorrow}T10:00:00Z`),
        transportRequired: true,
        createdById: t.manager.user.id,
      },
    });
    const body = trip(t, { appointmentId: appointment.id, tripDate: tomorrow });
    expect((await ok(t.driver.browser.get('/transport/options'))).appointments).toHaveLength(1);
    const made = await ok(t.driver.browser.post('/transport/trips', body), 201);
    expect(await codeOf(t.driver.browser.post('/transport/trips', body))).toBe('ALREADY_ARRANGED');
    const booked = await ok(
      t.reception.browser.post('/visits', {
        facilityId: t.tenant.facilityId,
        residentId: t.person.id,
        visitorName: 'Fictional Visitor',
        purpose: 'Visit',
        visitDate: tomorrow,
        startTime: '10:00',
        endTime: '11:00',
        partySize: 1,
      }),
      201,
    );
    const admin = await world.signedIn('ADMIN', { organizationId: t.tenant.organizationId });
    await ok(
      admin.browser.post(`/residents/${t.person.id}/discharge`, {
        dischargedOn: today,
        reason: 'Fictional',
        destination: 'Home',
        version: t.person.version,
      }),
      201,
    );
    expect((await world.prisma.trip.findUniqueOrThrow({ where: { id: made.id } })).status).toBe(
      'CANCELLED',
    );
    expect((await world.prisma.visit.findUniqueOrThrow({ where: { id: booked.id } })).status).toBe(
      'CANCELLED',
    );
  });
});
