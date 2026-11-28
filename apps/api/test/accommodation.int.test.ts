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

const facilityOf = (t: Tenant) => ({
  organizationId: t.organizationId,
  facilityId: t.facilityId,
});

/** A facility with one building, one floor and two rooms of two beds. */
async function estate() {
  const tenant = await world.tenant();
  const admin = await world.signedIn('ADMIN', { organizationId: tenant.organizationId });
  const { browser } = admin;
  const building = await ok(
    browser.post('/accommodation/buildings', {
      facilityId: tenant.facilityId,
      code: 'MAIN',
      name: 'Main',
    }),
    201,
  );
  const floor = await ok(
    browser.post('/accommodation/floors', { buildingId: building.id, name: 'Ground', level: 0 }),
    201,
  );
  const room = async (number: string) =>
    (
      await ok(
        browser.post('/accommodation/rooms', {
          floorId: floor.id,
          number,
          features: ['WHEELCHAIR_ACCESS'],
          beds: 2,
        }),
        201,
      )
    ).id as string;
  const rooms = [await room('101'), await room('102')];
  const beds: string[] = [];
  for (const roomId of rooms) {
    const detail = await ok(browser.get(`/accommodation/rooms/${roomId}`));
    beds.push(...detail.beds.map((bed: { id: string }) => bed.id));
  }
  return { tenant, admin, browser, building, floor, rooms, beds };
}

const resident = (tenant: Tenant, data: object = {}) =>
  world.prisma.resident.create({
    data: {
      ...facilityOf(tenant),
      reference: `R-${randomUUID().slice(0, 12)}`,
      firstName: 'Fictional',
      lastName: `Person-${randomUUID().slice(0, 6)}`,
      dateOfBirth: new Date('1940-01-01'),
      status: 'ACTIVE',
      admittedOn: new Date(dayFromNow(-30)),
      ...data,
    },
  });

const stay = (bedId: string, residentId: string, extra: object = {}) => ({
  bedId,
  residentId,
  startsOn: today,
  temporary: false,
  ...extra,
});

const allocate = (browser: Browser, body: object) =>
  browser.post('/accommodation/allocations', body);
const reserve = (browser: Browser, bedId: string, residentId: string, from: number, to: number) =>
  browser.post('/accommodation/reservations', {
    bedId,
    residentId,
    startsOn: dayFromNow(from),
    endsOn: dayFromNow(to),
  });

type Method = 'get' | 'post' | 'patch' | 'delete';
const ROUTES: [Method, string, Permission[]][] = [
  ['get', `/accommodation/layout?facilityId=${id}`, ['rooms.read']],
  ['get', `/accommodation/rooms/${id}`, ['rooms.read']],
  ['get', '/accommodation/room-types', ['rooms.read']],
  ['get', '/accommodation/reservations', ['rooms.read']],
  ['get', '/accommodation/occupancy', ['rooms.read']],
  ['get', `/accommodation/calendar?facilityId=${id}&from=${today}`, ['rooms.read']],
  ['post', '/accommodation/occupancy/export', ['reports.export']],
  ['post', '/accommodation/buildings', ['rooms.manage']],
  ['patch', `/accommodation/buildings/${id}`, ['rooms.manage']],
  ['post', '/accommodation/floors', ['rooms.manage']],
  ['post', '/accommodation/room-types', ['rooms.manage']],
  ['patch', `/accommodation/room-types/${id}`, ['rooms.manage']],
  ['post', '/accommodation/rooms', ['rooms.manage']],
  ['patch', `/accommodation/rooms/${id}`, ['rooms.manage']],
  [
    'post',
    `/accommodation/rooms/${id}/cleaning`,
    ['rooms.manage', 'rooms.allocate', 'maintenance.manage'],
  ],
  ['post', `/accommodation/rooms/${id}/inspections`, ['rooms.manage', 'maintenance.manage']],
  ['post', `/accommodation/rooms/${id}/beds`, ['rooms.manage']],
  ['post', `/accommodation/beds/${id}/condition`, ['rooms.manage', 'maintenance.manage']],
  ['delete', `/accommodation/beds/${id}?version=1`, ['rooms.manage']],
  ['get', `/accommodation/beds/${id}/candidates`, ['rooms.allocate']],
  ['post', '/accommodation/allocations', ['rooms.allocate']],
  ['post', `/accommodation/allocations/${id}/end`, ['rooms.allocate']],
  ['post', '/accommodation/reservations', ['rooms.allocate']],
  ['post', `/accommodation/reservations/${id}/cancel`, ['rooms.allocate']],
  ['get', `/accommodation/residents/${id}`, ['residents.read', 'rooms.allocate']],
];

describe('accommodation authorization', () => {
  it.each(ROLES)('%s reaches only what its permissions allow', async (role) => {
    const tenant = await world.tenant();
    const { browser } = await world.signedIn(
      role,
      role === 'SUPER_ADMIN' ? {} : facilityOf(tenant),
    );
    for (const [method, path, permissions] of ROUTES) {
      const response = await browser.send(method, path);
      const allowed = permissions.some((permission) => hasPermission(role, permission));
      // Room categories are organization-wide: a facility-scoped manager is refused by scope.
      if (response.body.error?.code === 'OUT_OF_SCOPE') continue;
      expect(response.status === 403, `${role} ${method} ${path}: ${response.status}`).toBe(
        !allowed,
      );
    }
  });
});

describe('bed allocation', () => {
  it('never gives one bed to two people, even at the same moment', async () => {
    const { tenant, browser, beds } = await estate();
    const [first, second] = [await resident(tenant), await resident(tenant)];
    const results = await Promise.all(
      [first, second].map((person) => allocate(browser, stay(beds[0]!, person.id))),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409)!.body.error.code).toBe('BED_OCCUPIED');
  });

  it('never gives one person two beds, even at the same moment', async () => {
    const { tenant, browser, beds } = await estate();
    const person = await resident(tenant);
    const results = await Promise.all(
      [beds[0]!, beds[1]!].map((bed) => allocate(browser, stay(bed, person.id))),
    );
    // The loser either finds a move without a reason, or the other bed already taken up.
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(
      await world.prisma.bedAllocation.count({ where: { residentId: person.id, endsOn: null } }),
    ).toBe(1);
  });

  it('is also enforced by the database itself', async () => {
    const { tenant, beds, admin } = await estate();
    const [first, second] = [await resident(tenant), await resident(tenant)];
    const row = (residentId: string, startsOn: string, endsOn?: string) =>
      world.prisma.bedAllocation.create({
        data: {
          bedId: beds[0]!,
          residentId,
          startsOn: new Date(startsOn),
          endsOn: endsOn ? new Date(endsOn) : null,
          createdById: admin.user.id,
        },
      });
    await row(first.id, '2026-01-01', '2026-02-01');
    await expect(row(second.id, '2026-01-15', '2026-03-01')).rejects.toThrow();
    // The day a stay ends is free for the next one.
    await row(second.id, '2026-02-01');
  });

  it('moves a resident, keeps the history and marks the old room for cleaning', async () => {
    const { tenant, browser, beds, rooms } = await estate();
    const person = await resident(tenant);
    await ok(allocate(browser, stay(beds[0]!, person.id)), 201);
    expect(await codeOf(allocate(browser, stay(beds[0]!, person.id)))).toBe('ALREADY_THERE');
    expect(await codeOf(allocate(browser, stay(beds[2]!, person.id)))).toBe('VALIDATION_FAILED');
    await ok(allocate(browser, stay(beds[2]!, person.id, { reason: 'Closer to the nurses' })), 201);
    const accommodation = await ok(browser.get(`/accommodation/residents/${person.id}`));
    expect(accommodation.current.room).toBe('102');
    expect(accommodation.history).toHaveLength(2);
    expect(accommodation.history[1].endReason).toBe('Closer to the nurses');
    const old = await ok(browser.get(`/accommodation/rooms/${rooms[0]}`));
    expect(old.cleaningStatus).toBe('NEEDS_CLEANING');
    expect(old.beds[0].status).toBe('AVAILABLE');

    await ok(
      browser.post(`/accommodation/allocations/${accommodation.current.id}/end`, {
        endedOn: today,
        reason: 'Staying with family',
      }),
    );
    const after = await ok(browser.get(`/accommodation/residents/${person.id}`));
    expect(after.current).toBeNull();
  });

  it('refuses people who are not present, later dates and beds out of use', async () => {
    const { tenant, browser, beds } = await estate();
    const pending = await resident(tenant, { status: 'PENDING_ADMISSION', admittedOn: null });
    expect(await codeOf(allocate(browser, stay(beds[0]!, pending.id)))).toBe(
      'RESIDENT_NOT_PRESENT',
    );
    const person = await resident(tenant);
    const later = await allocate(browser, stay(beds[0]!, person.id, { startsOn: dayFromNow(3) }));
    expect(later.status).toBe(400);

    await ok(
      browser.post(`/accommodation/beds/${beds[0]}/condition`, {
        condition: 'MAINTENANCE',
        note: 'Broken rail',
        version: 1,
      }),
    );
    expect(await codeOf(allocate(browser, stay(beds[0]!, person.id)))).toBe('BED_UNAVAILABLE');
    await ok(allocate(browser, stay(beds[1]!, person.id)), 201);
    // An occupied bed cannot be taken out of use.
    expect(
      await codeOf(
        browser.post(`/accommodation/beds/${beds[1]}/condition`, {
          condition: 'UNAVAILABLE',
          version: 1,
        }),
      ),
    ).toBe('BED_OCCUPIED');
    expect(await codeOf(browser.delete(`/accommodation/beds/${beds[1]}?version=1`))).toBe(
      'BED_OCCUPIED',
    );
  });
});

describe('reservations', () => {
  it('cannot overlap, even when requested at the same moment', async () => {
    const { tenant, browser, beds } = await estate();
    const [first, second] = [await resident(tenant), await resident(tenant)];
    const results = await Promise.all([
      reserve(browser, beds[0]!, first.id, 5, 10),
      reserve(browser, beds[0]!, second.id, 10, 12),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    // One person cannot hold two beds for the same days either.
    const winner = results[0]!.status === 201 ? first : second;
    expect(await codeOf(reserve(browser, beds[1]!, winner.id, 5, 12))).toBe('RESERVATION_OVERLAP');
    expect((await reserve(browser, beds[1]!, winner.id, -2, 1)).status).toBe(400);
  });

  it('holds the bed for the person it names', async () => {
    const { tenant, browser, beds } = await estate();
    const expected = await resident(tenant, { status: 'PENDING_ADMISSION', admittedOn: null });
    const other = await resident(tenant);
    await ok(reserve(browser, beds[0]!, expected.id, 4, 20), 201);

    expect(await codeOf(allocate(browser, stay(beds[0]!, other.id)))).toBe('BED_RESERVED');
    // A temporary stay that ends before the reservation starts is fine.
    await ok(
      allocate(
        browser,
        stay(beds[0]!, other.id, { temporary: true, expectedEndOn: dayFromNow(3) }),
      ),
      201,
    );
    await world.prisma.resident.update({
      where: { id: expected.id },
      data: { status: 'ACTIVE', admittedOn: new Date(today) },
    });
    // The temporary occupant is still there.
    expect(await codeOf(allocate(browser, stay(beds[0]!, expected.id)))).toBe('BED_OCCUPIED');
    await ok(allocate(browser, stay(beds[1]!, other.id, { reason: 'Making way' })), 201);
    await ok(allocate(browser, stay(beds[0]!, expected.id)), 201);
    const held = await ok(browser.get(`/accommodation/residents/${expected.id}`));
    expect(held.reservations[0].status).toBe('FULFILLED');
  });

  it('can be cancelled once', async () => {
    const { tenant, browser, beds } = await estate();
    const person = await resident(tenant);
    const made = await ok(reserve(browser, beds[0]!, person.id, 1, 2), 201);
    const path = `/accommodation/reservations/${made.id}/cancel`;
    await ok(browser.post(path, { reason: 'Plans changed' }));
    expect(await codeOf(browser.post(path, { reason: 'Again' }))).toBe('RESERVATION_CLOSED');
    await ok(reserve(browser, beds[0]!, person.id, 1, 2), 201);
  });
});

describe('residency changes free the bed', () => {
  it('on discharge, ending the stay and cancelling reservations', async () => {
    const { tenant, browser, beds, rooms } = await estate();
    const person = await resident(tenant);
    await ok(allocate(browser, stay(beds[0]!, person.id)), 201);
    await ok(reserve(browser, beds[2]!, person.id, 3, 6), 201);
    await ok(
      browser.post(`/residents/${person.id}/discharge`, {
        dischargedOn: today,
        destination: 'Home',
        reason: 'Recovered',
        version: 1,
      }),
      201,
    );
    const after = await ok(browser.get(`/accommodation/residents/${person.id}`));
    expect(after.current).toBeNull();
    expect(after.reservations[0].status).toBe('CANCELLED');
    expect((await ok(browser.get(`/accommodation/rooms/${rooms[0]}`))).cleaningStatus).toBe(
      'NEEDS_CLEANING',
    );
  });

  it('on a move to another facility, but not when the bed still suits', async () => {
    const { tenant, browser, beds } = await estate();
    const person = await resident(tenant);
    await ok(allocate(browser, stay(beds[0]!, person.id)), 201);
    // A branch change within the facility keeps a facility-wide room.
    await ok(
      browser.post(`/residents/${person.id}/transfer`, {
        facilityId: tenant.facilityId,
        branchId: tenant.branchId,
        reason: 'Joins the wing',
        effectiveOn: today,
        version: 1,
      }),
      201,
    );
    expect((await ok(browser.get(`/accommodation/residents/${person.id}`))).current).not.toBeNull();
    const destination = await world.facility(tenant.organizationId);
    await ok(
      browser.post(`/residents/${person.id}/transfer`, {
        facilityId: destination.facilityId,
        reason: 'New home',
        effectiveOn: today,
        version: 2,
      }),
      201,
    );
    expect((await ok(browser.get(`/accommodation/residents/${person.id}`))).current).toBeNull();
  });
});

describe('visibility', () => {
  it('stays inside the tenant, and names people only to those who may know', async () => {
    const mine = await estate();
    const theirs = await estate();
    const person = await resident(mine.tenant);
    await ok(allocate(mine.browser, stay(mine.beds[0]!, person.id)), 201);

    for (const path of [
      `/accommodation/rooms/${mine.rooms[0]}`,
      `/accommodation/layout?facilityId=${mine.tenant.facilityId}`,
      `/accommodation/beds/${mine.beds[0]}/candidates`,
      `/accommodation/residents/${person.id}`,
      `/accommodation/calendar?facilityId=${mine.tenant.facilityId}&from=${today}`,
    ]) {
      expect((await theirs.browser.get(path)).status, path).toBe(404);
    }
    const outsider = await resident(theirs.tenant);
    expect((await allocate(mine.browser, stay(mine.beds[1]!, outsider.id))).status).toBe(404);
    expect((await allocate(theirs.browser, stay(mine.beds[1]!, outsider.id))).status).toBe(404);

    const maintenance = await world.signedIn('MAINTENANCE_OFFICER', {
      organizationId: mine.tenant.organizationId,
    });
    const room = await ok(maintenance.browser.get(`/accommodation/rooms/${mine.rooms[0]}`));
    expect(room.beds[0].status).toBe('OCCUPIED');
    expect(room.beds[0].occupant.resident).toBeNull();
    expect(JSON.stringify(room)).not.toContain(person.lastName);

    const reception = await world.signedIn('RECEPTIONIST', facilityOf(mine.tenant));
    const seen = await ok(reception.browser.get(`/accommodation/rooms/${mine.rooms[0]}`));
    expect(seen.beds[0].occupant.resident.name).toContain(person.lastName);
  });

  it('limits a branch role to its own branch', async () => {
    const { tenant, rooms, beds } = await estate();
    const manager = await world.signedIn('BRANCH_MANAGER', tenant);
    expect((await manager.browser.get(`/accommodation/rooms/${rooms[0]}`)).status).toBe(404);
    const person = await resident(tenant, { branchId: tenant.branchId });
    expect((await allocate(manager.browser, stay(beds[0]!, person.id))).status).toBe(404);
    const layout = await ok(
      manager.browser.get(`/accommodation/layout?facilityId=${tenant.facilityId}`),
    );
    expect(layout.buildings).toEqual([]);
  });

  it('keeps room categories organization-wide and inspections permanent', async () => {
    const { tenant, browser, rooms } = await estate();
    const category = { name: 'Single', monthlyRate: '1200.50', currency: 'usd' };
    await ok(browser.post('/accommodation/room-types', category), 201);
    const manager = await world.signedIn('FACILITY_MANAGER', facilityOf(tenant));
    expect(
      await codeOf(manager.browser.post('/accommodation/room-types', { name: 'Double' })),
    ).toBe('OUT_OF_SCOPE');
    const types = await ok(manager.browser.get('/accommodation/room-types'));
    expect(types[0]).toMatchObject({ monthlyRate: '1200.50', currency: 'USD' });

    await ok(
      manager.browser.post(`/accommodation/rooms/${rooms[0]}/inspections`, {
        inspectedOn: today,
        outcome: 'PASSED',
      }),
      201,
    );
    await expect(world.prisma.roomInspection.deleteMany()).rejects.toThrow();
  });
});

describe('occupancy', () => {
  it('reports the same figures on screen, in the calendar and in the export', async () => {
    const { tenant, browser, beds } = await estate();
    const [person, next] = [await resident(tenant), await resident(tenant)];
    await ok(allocate(browser, stay(beds[0]!, person.id)), 201);
    await ok(reserve(browser, beds[1]!, next.id, 0, 2), 201);

    const report = await ok(
      browser.get(`/accommodation/occupancy?facilityId=${tenant.facilityId}`),
    );
    expect(report.facilities[0].totals).toEqual({
      beds: 4,
      occupied: 1,
      reserved: 1,
      available: 2,
      unavailable: 0,
      maintenance: 0,
    });
    expect(report.facilities[0].monthly.at(-1).occupied).toBe(1);

    const calendar = await ok(
      browser.get(`/accommodation/calendar?facilityId=${tenant.facilityId}&from=${today}&days=7`),
    );
    expect(calendar.days).toHaveLength(7);
    const cells = (bedId: string) =>
      calendar.beds
        .find((bed: { id: string }) => bed.id === bedId)
        .cells.map((cell: { status: string }) => cell.status);
    expect(cells(beds[0]!)).toEqual(Array(7).fill('OCCUPIED'));
    expect(cells(beds[1]!).slice(0, 4)).toEqual(['RESERVED', 'RESERVED', 'RESERVED', 'AVAILABLE']);

    const file = await ok(browser.post('/accommodation/occupancy/export', {}));
    expect(file.csv).toContain('"Fictional House","All","4","1","1","2","0","0"');
    expect(file.csv).not.toContain(person.lastName);
    expect(
      await world.prisma.auditLog.count({
        where: { action: 'occupancy.exported', organizationId: tenant.organizationId },
      }),
    ).toBe(1);
  });
});
