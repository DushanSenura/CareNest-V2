import type { NestExpressApplication } from '@nestjs/platform-express';
import { hasPermission, type Permission, ROLES } from '@carenest/permissions';
import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Browser, createTestApp, ORIGIN, type Tenant, testEnv, World } from './support.js';

let app: NestExpressApplication;
let world: World;
const id = '0b0f7d43-3f0e-4b8e-9d35-4a0f2f1b6a11';

// The test facilities use UTC.
const dayFromNow = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const today = dayFromNow(0);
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
const once = (browser: Browser, path: string, body: object, key: string = randomUUID()) =>
  browser.send('post', path, body, { 'idempotency-key': key });

const facilityOf = (t: Tenant) => ({
  organizationId: t.organizationId,
  facilityId: t.facilityId,
});

async function team() {
  const tenant = await world.tenant();
  const place = facilityOf(tenant);
  const [stores, admin, cook, technician, nurse] = await Promise.all([
    world.signedIn('INVENTORY_OFFICER', place),
    world.signedIn('ADMIN', { organizationId: tenant.organizationId }),
    world.signedIn('KITCHEN_MANAGER', place),
    world.signedIn('MAINTENANCE_OFFICER', place),
    world.signedIn('NURSE', place),
  ]);
  return { tenant, stores, admin, cook, technician, nurse };
}
type Team = Awaited<ReturnType<typeof team>>;

type Method = 'get' | 'post' | 'put' | 'patch';
const INVENTORY: Permission[] = ['inventory.read'];
const MANAGE_STOCK: Permission[] = ['inventory.manage'];
const ADJUST: Permission[] = ['inventory.adjust'];
const ORDERS: Permission[] = [
  'procurement.manage',
  'procurement.approve',
  'inventory.manage',
  'expenses.manage',
];
const WORK: Permission[] = ['maintenance.request', 'maintenance.read', 'maintenance.manage'];
const OVERSEE: Permission[] = ['maintenance.read', 'maintenance.manage'];
const FIX: Permission[] = ['maintenance.manage'];
const ASSETS: Permission[] = ['assets.read', 'assets.manage'];
const ROUTES: [Method, string, Permission[]][] = [
  [
    'get',
    '/inventory/options',
    ['inventory.read', 'procurement.request', 'procurement.manage', 'procurement.approve'],
  ],
  ['get', '/inventory/summary', INVENTORY],
  ['get', '/inventory/report', INVENTORY],
  ['get', '/inventory/items', INVENTORY],
  ['post', '/inventory/items', MANAGE_STOCK],
  ['put', `/inventory/items/${id}`, MANAGE_STOCK],
  ['get', '/inventory/locations', INVENTORY],
  ['post', '/inventory/locations', MANAGE_STOCK],
  ['put', `/inventory/locations/${id}`, MANAGE_STOCK],
  ['put', '/inventory/reorder-levels', MANAGE_STOCK],
  ['get', '/inventory/stock', INVENTORY],
  ['get', '/inventory/movements', INVENTORY],
  ['post', '/inventory/stock/opening', ADJUST],
  ['post', '/inventory/stock/issues', MANAGE_STOCK],
  ['post', '/inventory/stock/transfers', MANAGE_STOCK],
  ['post', '/inventory/stock/adjustments', ADJUST],
  ['get', '/inventory/counts', INVENTORY],
  ['post', '/inventory/counts', MANAGE_STOCK],
  ['put', `/inventory/counts/${id}`, MANAGE_STOCK],
  ['post', `/inventory/counts/${id}/posting`, ADJUST],
  ['post', `/inventory/counts/${id}/cancellation`, MANAGE_STOCK],
  [
    'get',
    '/procurement/suppliers',
    ['suppliers.manage', 'procurement.manage', 'procurement.approve', 'expenses.manage'],
  ],
  ['post', '/procurement/suppliers', ['suppliers.manage']],
  ['put', `/procurement/suppliers/${id}`, ['suppliers.manage']],
  [
    'get',
    '/procurement/requests',
    ['procurement.request', 'procurement.approve', 'procurement.manage'],
  ],
  ['post', '/procurement/requests', ['procurement.request']],
  ['post', `/procurement/requests/${id}/decision`, ['procurement.approve']],
  [
    'post',
    `/procurement/requests/${id}/cancellation`,
    ['procurement.request', 'procurement.manage'],
  ],
  ['get', '/procurement/orders', ORDERS],
  ['get', `/procurement/orders/${id}`, ORDERS],
  ['post', '/procurement/orders', ['procurement.manage']],
  ['put', `/procurement/orders/${id}`, ['procurement.manage']],
  ['post', `/procurement/orders/${id}/approval`, ['procurement.approve']],
  ['post', `/procurement/orders/${id}/closure`, ['procurement.manage']],
  ['post', `/procurement/orders/${id}/receipts`, MANAGE_STOCK],
  ['get', `/procurement/requests/${id}/quotations`, ['procurement.approve', 'procurement.manage']],
  ['post', `/procurement/requests/${id}/quotations`, ['procurement.manage']],
  ['post', `/procurement/quotations/${id}/selection`, ['procurement.manage']],
  ['post', `/procurement/orders/${id}/returns`, ['procurement.manage']],
  [
    'get',
    `/procurement/suppliers/${id}`,
    ['suppliers.manage', 'procurement.manage', 'procurement.approve', 'expenses.manage'],
  ],
  [
    'get',
    `/procurement/supplier-documents/${id}/download`,
    ['suppliers.manage', 'procurement.manage', 'procurement.approve', 'expenses.manage'],
  ],
  ['post', `/procurement/suppliers/${id}/products`, ['suppliers.manage']],
  ['post', `/procurement/suppliers/${id}/products/${id}/removal`, ['suppliers.manage']],
  ['post', `/procurement/suppliers/${id}/contracts`, ['suppliers.manage']],
  ['post', `/procurement/suppliers/${id}/documents`, ['suppliers.manage']],
  ['post', `/procurement/supplier-documents/${id}/archive`, ['suppliers.manage']],
  ['get', '/procurement/report', ['procurement.manage', 'procurement.approve', 'expenses.manage']],
  ['post', '/inventory/stock/kitchen-transfers', MANAGE_STOCK],
  ['get', `/assets/documents/${id}/download`, ASSETS],
  ['post', `/assets/documents/${id}/archive`, ['assets.manage']],
  ['post', `/assets/${id}/documents`, ['assets.manage']],
  ['get', '/assets', ASSETS],
  ['get', `/assets/${id}`, ASSETS],
  ['post', '/assets', ['assets.manage']],
  ['put', `/assets/${id}`, ['assets.manage']],
  ['post', `/assets/${id}/transfer`, ['assets.manage']],
  ['post', `/assets/${id}/retirement`, ['assets.manage']],
  ['get', '/maintenance/options', ['maintenance.request', 'maintenance.read', 'assets.read']],
  ['get', '/maintenance/summary', OVERSEE],
  ['get', '/maintenance/report', OVERSEE],
  ['get', '/maintenance/requests', WORK],
  ['post', '/maintenance/requests', ['maintenance.request']],
  ['post', `/maintenance/requests/${id}/answer`, ['maintenance.request', 'maintenance.manage']],
  ['get', '/maintenance/orders', WORK],
  ['get', `/maintenance/orders/${id}`, WORK],
  ['post', '/maintenance/orders', FIX],
  ['put', `/maintenance/orders/${id}`, FIX],
  ['post', `/maintenance/orders/${id}/step`, FIX],
  ['post', `/maintenance/orders/${id}/completion`, FIX],
  ['post', `/maintenance/orders/${id}/verification`, WORK],
  ['post', `/maintenance/orders/${id}/costs`, FIX],
  ['get', '/maintenance/schedules', OVERSEE],
  ['post', '/maintenance/schedules', FIX],
  ['put', `/maintenance/schedules/${id}`, FIX],
  ['post', '/maintenance/due-work', FIX],
  ['get', '/maintenance/contractors', OVERSEE],
  ['post', '/maintenance/contractors', FIX],
  ['put', `/maintenance/contractors/${id}`, FIX],
];

describe('inventory and maintenance authorization', () => {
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

async function catalogue(t: Team, extra: object = {}) {
  const { browser } = t.stores;
  const { id: itemId } = await ok(
    browser.post('/inventory/items', {
      sku: `fx-${randomUUID().slice(0, 8)}`,
      name: 'Fictional gloves',
      category: 'Consumables',
      unit: 'piece',
      purchaseUnit: 'box',
      unitsPerPurchase: 100,
      tracksExpiry: false,
      ...extra,
    }),
    201,
  );
  const location = async (name: string) =>
    (
      await ok(
        browser.post('/inventory/locations', {
          facilityId: t.tenant.facilityId,
          name,
          kind: 'STORE',
        }),
        201,
      )
    ).id as string;
  return { itemId: itemId as string, main: await location('Main'), ward: await location('Ward') };
}

const quantityOf = async (lotId: string) =>
  Number((await world.prisma.stockLot.findUniqueOrThrow({ where: { id: lotId } })).quantity);

describe('stock', () => {
  it('records each movement once, never below zero, and guards adjustments', async () => {
    const t = await team();
    const c = await catalogue(t);
    const { browser } = t.stores;
    const opening = {
      itemId: c.itemId,
      locationId: c.main,
      quantity: 10,
      unitCost: 2,
      reason: 'Opening',
    };
    const key = randomUUID();
    const first = await ok(once(browser, '/inventory/stock/opening', opening, key), 201);
    await ok(once(browser, '/inventory/stock/opening', opening, key), 201);
    expect(await quantityOf(first.id)).toBe(10);
    expect(await statusOf(browser.post('/inventory/stock/opening', opening))).toBe(400);
    const issue = (quantity: number) =>
      once(browser, '/inventory/stock/issues', {
        lotId: first.id,
        kind: 'ISSUED',
        quantity,
        reason: 'Ward use',
      });
    const results = await Promise.all([issue(7), issue(7)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await quantityOf(first.id)).toBe(3);
    const moved = await ok(
      once(browser, '/inventory/stock/transfers', {
        lotId: first.id,
        toLocationId: c.ward,
        quantity: 2,
        reason: 'Restock',
      }),
      201,
    );
    expect(await quantityOf(moved.id)).toBe(2);
    // A kitchen manager may look but not change.
    expect((await ok(t.cook.browser.get('/inventory/stock'))).length).toBe(2);
    expect(
      await statusOf(
        once(t.cook.browser, '/inventory/stock/adjustments', {
          lotId: first.id,
          increase: true,
          quantity: 5,
          reason: 'x',
        }),
      ),
    ).toBe(403);
    await ok(
      browser.put('/inventory/reorder-levels', {
        itemId: c.itemId,
        facilityId: t.tenant.facilityId,
        level: 5,
      }),
    );
    const [item] = await ok(browser.get('/inventory/items?stock=low'));
    expect(item).toMatchObject({ onHand: 3, low: true });
    await expect(world.prisma.inventoryMovement.deleteMany()).rejects.toThrow();
    await expect(
      world.prisma.stockLot.update({ where: { id: first.id }, data: { quantity: 99 } }),
    ).rejects.toThrow();
    const other = await team();
    expect(
      await statusOf(
        once(other.stores.browser, '/inventory/stock/issues', {
          lotId: first.id,
          kind: 'ISSUED',
          quantity: 1,
          reason: 'x',
        }),
      ),
    ).toBe(404);
  });

  it('refuses to post a count once stock has moved', async () => {
    const t = await team();
    const c = await catalogue(t);
    const { browser } = t.stores;
    const lot = await ok(
      once(browser, '/inventory/stock/opening', {
        itemId: c.itemId,
        locationId: c.main,
        quantity: 10,
        unitCost: 1,
        reason: 'Opening',
      }),
      201,
    );
    const start = () => browser.post('/inventory/counts', { locationId: c.main });
    const first = await ok(start(), 201);
    expect(await codeOf(start())).toBe('COUNT_OPEN');
    await ok(
      browser.put(`/inventory/counts/${first.id}`, {
        lines: [{ lotId: lot.id, counted: 8 }],
        version: 1,
      }),
    );
    await ok(
      once(browser, '/inventory/stock/issues', {
        lotId: lot.id,
        kind: 'ISSUED',
        quantity: 1,
        reason: 'Use',
      }),
      201,
    );
    const post = (countId: string, version: number) =>
      browser.post(`/inventory/counts/${countId}/posting`, { version });
    expect(await codeOf(post(first.id, 2))).toBe('STOCK_MOVED');
    await ok(browser.post(`/inventory/counts/${first.id}/cancellation`, { version: 2 }));
    const second = await ok(start(), 201);
    expect(await codeOf(post(second.id, 1))).toBe('COUNT_INCOMPLETE');
    await ok(
      browser.put(`/inventory/counts/${second.id}`, {
        lines: [{ lotId: lot.id, counted: 7 }],
        version: 1,
      }),
    );
    await ok(post(second.id, 2));
    expect(await quantityOf(lot.id)).toBe(7);
  });
});

describe('procurement', () => {
  it('needs a second person, receives each delivery once and converts purchase units', async () => {
    const t = await team();
    const c = await catalogue(t, { tracksExpiry: true });
    const facilityId = t.tenant.facilityId;
    const supplier = await ok(
      t.stores.browser.post('/procurement/suppliers', { name: 'Fictional Supplies' }),
      201,
    );
    const requested = await ok(
      t.cook.browser.post('/procurement/requests', {
        facilityId,
        justification: 'Running low',
        lines: [{ itemId: c.itemId, description: 'Gloves', quantity: 3 }],
      }),
      201,
    );
    const decide = (browser: Browser) =>
      browser.post(`/procurement/requests/${requested.id}/decision`, {
        decision: 'APPROVED',
        version: 1,
      });
    expect(await statusOf(decide(t.cook.browser))).toBe(403);
    await ok(decide(t.admin.browser));
    const order = {
      facilityId,
      requestId: requested.id,
      supplierId: supplier.id,
      currency: 'LKR',
      lines: [{ itemId: c.itemId, description: 'Gloves', quantity: 3, unitPrice: 500 }],
    };
    const made = await ok(t.stores.browser.post('/procurement/orders', order), 201);
    expect(await statusOf(t.stores.browser.post('/procurement/orders', order))).toBe(400);
    const path = `/procurement/orders/${made.id}`;
    const detail = await ok(t.stores.browser.get(path));
    const orderLineId = detail.lines[0].id;
    const receive = (deliveryNote: string, quantity: number, version: number, extra = {}) =>
      t.stores.browser.post(`${path}/receipts`, {
        locationId: c.main,
        deliveryNote,
        lines: [{ orderLineId, quantity, batchNumber: 'B1', expiresOn: dayFromNow(100), ...extra }],
        version,
      });
    expect(await codeOf(receive('DN-1', 1, 1))).toBe('INVALID_STATE');
    await ok(t.admin.browser.post(`${path}/approval`, { version: 1 }));
    expect(await statusOf(receive('DN-1', 1, 2, { expiresOn: null }))).toBe(400);
    expect(await codeOf(receive('DN-1', 4, 2))).toBe('OVER_RECEIPT');
    await ok(receive('DN-1', 1, 2), 201);
    expect(await codeOf(receive('DN-1', 1, 2))).toBe('DUPLICATE_RECEIPT');
    await ok(receive('DN-2', 2, 3), 201);
    const done = await ok(t.stores.browser.get(path));
    expect(done).toMatchObject({ status: 'RECEIVED', total: '1500.00' });
    const [lot] = await ok(t.stores.browser.get('/inventory/stock'));
    // Three boxes of a hundred, at five hundred a box.
    expect(lot).toMatchObject({ quantity: 300, unitCost: '5.00', value: '1500.00' });
    const suppliers = await ok(t.stores.browser.get('/procurement/suppliers'));
    expect(suppliers[0].performance.filledPercent).toBe(100);
    // Others see only their own requests.
    expect((await ok(t.technician.browser.get('/procurement/requests'))).length).toBe(0);
    expect((await ok(t.cook.browser.get('/procurement/requests')))[0].status).toBe('ORDERED');
  });
});

describe('quotations and supplier returns', () => {
  it('records each quotation once and keeps one choice, with its reason', async () => {
    const t = await team();
    const supplier = await ok(
      t.stores.browser.post('/procurement/suppliers', { name: 'Fictional Supplies' }),
      201,
    );
    const requested = await ok(
      t.cook.browser.post('/procurement/requests', {
        facilityId: t.tenant.facilityId,
        justification: 'Running low',
        lines: [{ description: 'Gloves', quantity: 3 }],
      }),
      201,
    );
    const path = `/procurement/requests/${requested.id}/quotations`;
    const quote = (supplierReference: string, amount: number, extra = {}) =>
      t.stores.browser.post(path, {
        supplierId: supplier.id,
        supplierReference,
        currency: 'LKR',
        amount,
        ...extra,
      });
    const first = await ok(quote('Q-1', 900), 201);
    const second = await ok(quote('Q-2', 800), 201);
    const old = await ok(quote('Q-3', 100, { validUntil: dayFromNow(-1) }), 201);
    expect(await codeOf(quote('Q-1', 900))).toBe('DUPLICATE_QUOTATION');
    expect(await statusOf(t.cook.browser.get(path))).toBe(403);
    const choose = (quotation: string) =>
      t.stores.browser.post(`/procurement/quotations/${quotation}/selection`, {
        reason: 'Delivers sooner',
      });
    expect(await codeOf(choose(old.id))).toBe('QUOTATION_EXPIRED');
    await ok(choose(second.id), 200);
    await ok(choose(first.id), 200);
    const listed = await ok(t.stores.browser.get(path));
    expect(
      listed.filter((q: { chosen: unknown }) => q.chosen).map((q: { id: string }) => q.id),
    ).toEqual([first.id]);

    const outside = await team();
    expect(await statusOf(outside.stores.browser.get(path))).toBe(404);
    expect(
      await statusOf(
        outside.stores.browser.post(`/procurement/quotations/${first.id}/selection`, {
          reason: 'x',
        }),
      ),
    ).toBe(404);
  });

  it('sends back no more than arrived and takes it out of stock', async () => {
    const t = await team();
    const c = await catalogue(t);
    const supplier = await ok(
      t.stores.browser.post('/procurement/suppliers', { name: 'Fictional Supplies' }),
      201,
    );
    const made = await ok(
      t.stores.browser.post('/procurement/orders', {
        facilityId: t.tenant.facilityId,
        supplierId: supplier.id,
        currency: 'LKR',
        lines: [{ itemId: c.itemId, description: 'Gloves', quantity: 1, unitPrice: 500 }],
      }),
      201,
    );
    const path = `/procurement/orders/${made.id}`;
    await ok(t.admin.browser.post(`${path}/approval`, { version: 1 }), 200);
    const { lines } = await ok(t.stores.browser.get(path));
    await ok(
      t.stores.browser.post(`${path}/receipts`, {
        locationId: c.main,
        deliveryNote: 'DN-1',
        lines: [{ orderLineId: lines[0].id, quantity: 1, batchNumber: 'B1', expiresOn: '' }],
        version: 2,
      }),
      201,
    );
    const { returnable } = await ok(t.stores.browser.get(path));
    const movementId = returnable[0].movementId;
    const send = (quantity: number) =>
      t.stores.browser.post(`${path}/returns`, {
        reason: 'Damaged',
        lines: [{ movementId, quantity }],
      });
    expect(await codeOf(send(101))).toBe('OVER_RETURN');
    await ok(send(40), 201);
    expect(await codeOf(send(61))).toBe('OVER_RETURN');
    const after = await ok(t.stores.browser.get(path));
    expect(after.returnable[0].quantity).toBe(60);
    expect(after.returns).toHaveLength(1);
    const [lot] = await ok(t.stores.browser.get('/inventory/stock'));
    expect(lot.quantity).toBe(60);
    const outside = await team();
    expect(
      await statusOf(
        outside.stores.browser.post(`${path}/returns`, {
          reason: 'x',
          lines: [{ movementId, quantity: 1 }],
        }),
      ),
    ).toBe(404);
  });
});

describe('maintenance', () => {
  async function room(t: Team) {
    const building = await world.prisma.building.create({
      data: { ...facilityOf(t.tenant), code: 'B', name: 'Block' },
    });
    const floor = await world.prisma.floor.create({
      data: { buildingId: building.id, level: 0, name: 'Ground' },
    });
    return world.prisma.room.create({
      data: { ...facilityOf(t.tenant), floorId: floor.id, number: '1', features: [] },
    });
  }

  it('takes a room out for the work, and returns it once someone else verifies', async () => {
    const t = await team();
    const target = await room(t);
    const facilityId = t.tenant.facilityId;
    const fault = await ok(
      t.nurse.browser.post('/maintenance/requests', {
        facilityId,
        title: 'Broken light',
        description: 'Fictional fault',
        priority: 'HIGH',
        roomId: target.id,
      }),
      201,
    );
    const made = await ok(
      t.technician.browser.post('/maintenance/orders', {
        facilityId,
        requestId: fault.id,
        kind: 'REPAIR',
        title: 'Fix light',
        priority: 'HIGH',
        roomId: target.id,
        dueOn: today,
        takesRoomOut: true,
        checklist: ['Power off', 'Tested'],
      }),
      201,
    );
    const path = `/maintenance/orders/${made.id}`;
    await ok(t.technician.browser.post(`${path}/step`, { status: 'IN_PROGRESS', version: 1 }));
    const inService = async () =>
      (await world.prisma.room.findUniqueOrThrow({ where: { id: target.id } })).inService;
    expect(await inService()).toBe(false);
    const complete = (checks: object[]) =>
      t.technician.browser.post(`${path}/completion`, { outcome: 'Replaced', checks, version: 2 });
    expect(await codeOf(complete([{ position: 0, result: 'PASS' }]))).toBe('CHECKLIST_INCOMPLETE');
    await ok(
      complete([
        { position: 0, result: 'PASS' },
        { position: 1, result: 'PASS' },
      ]),
    );
    expect(await inService()).toBe(false);
    const verify = (browser: Browser) =>
      browser.post(`${path}/verification`, { accepted: true, version: 3 });
    expect(await codeOf(verify(t.technician.browser))).toBe('OWN_RECORD');
    // The person who reported it may confirm it.
    await ok(verify(t.nurse.browser));
    expect(await inService()).toBe(true);
    const [request] = await ok(t.nurse.browser.get('/maintenance/requests'));
    expect(request.status).toBe('DONE');
    // Someone else's work is not visible to a reporter.
    expect(await statusOf(t.cook.browser.get(path))).toBe(404);
    await expect(world.prisma.workOrderEvent.deleteMany()).rejects.toThrow();
  });

  it('will not take an occupied room out of use, and opens routine work once', async () => {
    const t = await team();
    const target = await room(t);
    const bed = await world.prisma.bed.create({ data: { roomId: target.id, label: 'A' } });
    const person = await world.prisma.resident.create({
      data: {
        ...facilityOf(t.tenant),
        reference: `R-${randomUUID().slice(0, 12)}`,
        firstName: 'Fictional',
        lastName: 'Occupant',
        dateOfBirth: date('1940-01-01'),
        status: 'ACTIVE',
        admittedOn: date(dayFromNow(-30)),
      },
    });
    await world.prisma.bedAllocation.create({
      data: {
        bedId: bed.id,
        residentId: person.id,
        startsOn: date(dayFromNow(-30)),
        createdById: t.admin.user.id,
      },
    });
    const facilityId = t.tenant.facilityId;
    const made = await ok(
      t.technician.browser.post('/maintenance/orders', {
        facilityId,
        kind: 'REPAIR',
        title: 'Paint',
        priority: 'LOW',
        roomId: target.id,
        dueOn: today,
        takesRoomOut: true,
      }),
      201,
    );
    expect(
      await codeOf(
        t.technician.browser.post(`/maintenance/orders/${made.id}/step`, {
          status: 'IN_PROGRESS',
          version: 1,
        }),
      ),
    ).toBe('ROOM_OCCUPIED');
    const asset = await ok(
      t.technician.browser.post('/assets', {
        facilityId,
        tag: `a-${randomUUID().slice(0, 8)}`,
        name: 'Fictional hoist',
        category: 'MOBILITY',
        condition: 'GOOD',
      }),
      201,
    );
    await ok(
      t.technician.browser.post('/maintenance/schedules', {
        facilityId,
        title: 'Hoist service',
        kind: 'SERVICE',
        assetId: asset.id,
        everyDays: 30,
        nextDueOn: today,
        checklist: ['Sling'],
      }),
      201,
    );
    const due = () => t.technician.browser.post('/maintenance/due-work');
    expect(await ok(due(), 201)).toEqual({ created: 1 });
    expect(await ok(due(), 201)).toEqual({ created: 0 });
    const detail = await ok(t.technician.browser.get(`/assets/${asset.id}`));
    expect(detail.qr).toMatch(/^data:image\/png;base64,/);
    expect(detail.workOrders).toHaveLength(1);
    expect(
      await codeOf(
        t.technician.browser.post(`/assets/${asset.id}/retirement`, {
          reason: 'x',
          version: 1,
        }),
      ),
    ).toBe('WORK_OPEN');
    await expect(world.prisma.asset.delete({ where: { id: asset.id } })).rejects.toThrow();
  });
});

const PDF = Buffer.from('%PDF-1.4 fictional');
function upload(browser: Browser, path: string, title: string, file = PDF) {
  return request(app.getHttpServer())
    .post(`/api/v1${path}`)
    .set({
      origin: ORIGIN,
      cookie: [...browser.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
      'x-csrf-token': browser.cookies.get('cn_csrf') ?? '',
    })
    .field('title', title)
    .attach('file', file, 'fictional.pdf');
}

describe('supplier records', () => {
  it('keeps categories, products, contracts and documents inside the organization', async () => {
    const t = await team();
    const { browser } = t.stores;
    const { id: supplierId } = await ok(
      browser.post('/procurement/suppliers', {
        name: 'Fictional Traders',
        categories: ['Consumables'],
      }),
      201,
    );
    const base = `/procurement/suppliers/${supplierId}`;
    expect(await statusOf(browser.post(`${base}/products`, { name: 'x', unitPrice: 5 }))).toBe(400);
    const product = await ok(
      browser.post(`${base}/products`, { name: 'Gloves', unitPrice: 5, currency: 'LKR' }),
      201,
    );
    const contract = { reference: 'C-1', title: 'Supply', startsOn: today };
    await ok(browser.post(`${base}/contracts`, contract), 201);
    expect(await codeOf(browser.post(`${base}/contracts`, contract))).toBe('DUPLICATE_CONTRACT');
    expect(
      (await upload(browser, `${base}/documents`, 'Bad', Buffer.from('not a pdf'))).status,
    ).toBe(400);
    const document = (await upload(browser, `${base}/documents`, 'Agreement')).body.data;
    const detail = await ok(browser.get(base));
    expect(detail.categories).toEqual(['Consumables']);
    expect(detail.contracts[0].state).toBe('CURRENT');
    expect(detail.documents.map((d: { title: string }) => d.title)).toEqual(['Agreement']);
    const download = `/procurement/supplier-documents/${document.id}/download`;
    expect(await statusOf(browser.get(download))).toBe(200);
    await ok(browser.post(`${base}/products/${product.id}/removal`), 200);
    expect((await ok(browser.get(base))).products).toEqual([]);

    const other = await team();
    expect(await statusOf(other.stores.browser.get(base))).toBe(404);
    expect(await statusOf(other.stores.browser.get(download))).toBe(404);
    expect((await upload(other.stores.browser, `${base}/documents`, 'x')).status).toBe(404);
  });
});

describe('kitchen transfers and write-offs', () => {
  it('moves stock to the kitchen once and writes off only what has expired', async () => {
    const t = await team();
    const c = await catalogue(t);
    const { browser } = t.stores;
    const lot = await ok(
      once(browser, '/inventory/stock/opening', {
        itemId: c.itemId,
        locationId: c.main,
        quantity: 10,
        unitCost: 2,
        reason: 'Opening',
      }),
      201,
    );
    const ingredient = await world.prisma.ingredient.create({
      data: {
        organizationId: t.tenant.organizationId,
        name: 'Fictional flour',
        unit: 'g',
        allergens: [],
      },
    });
    const body = {
      lotId: lot.id,
      ingredientId: ingredient.id,
      quantity: 2,
      kitchenQuantity: 2000,
      reason: 'Baking',
    };
    const key = randomUUID();
    await ok(once(browser, '/inventory/stock/kitchen-transfers', body, key), 201);
    await ok(once(browser, '/inventory/stock/kitchen-transfers', body, key), 201);
    expect(await quantityOf(lot.id)).toBe(8);
    const shelf = await world.prisma.kitchenStock.findFirstOrThrow({
      where: { ingredientId: ingredient.id },
    });
    expect(Number(shelf.quantity)).toBe(2000);
    expect(
      await codeOf(once(browser, '/inventory/stock/kitchen-transfers', { ...body, quantity: 100 })),
    ).toBe('INSUFFICIENT_STOCK');
    const writeOff = (kind: string) =>
      once(browser, '/inventory/stock/issues', {
        lotId: lot.id,
        kind,
        quantity: 1,
        reason: 'Fictional',
      });
    expect(await codeOf(writeOff('EXPIRED'))).toBe('NOT_EXPIRED');
    await ok(writeOff('DAMAGED'), 201);
    expect(await quantityOf(lot.id)).toBe(7);
  });
});

describe('asset records and work on beds and vehicles', () => {
  it('records assignment, documents, disposal and where work is needed', async () => {
    const t = await team();
    const { browser } = t.technician;
    const facilityId = t.tenant.facilityId;
    const asset = {
      tag: `FX-${randomUUID().slice(0, 6)}`,
      name: 'Fictional hoist',
      category: 'MOBILITY',
      condition: 'GOOD',
    };
    const manager = browser;
    const { id: assetId } = await ok(manager.post('/assets', { facilityId, ...asset }), 201);
    await ok(manager.put(`/assets/${assetId}`, { ...asset, assignedTo: 'Ward A', version: 1 }));
    const document = (await upload(manager, `/assets/${assetId}/documents`, 'Manual')).body.data;
    await ok(
      manager.post(`/assets/${assetId}/retirement`, {
        reason: 'Fictional',
        disposalMethod: 'SOLD',
        version: 2,
      }),
    );
    const detail = await ok(manager.get(`/assets/${assetId}`));
    expect(detail).toMatchObject({ assignedTo: 'Ward A', disposalMethod: 'SOLD' });
    expect(detail.documents).toHaveLength(1);

    const building = await world.prisma.building.create({
      data: { ...facilityOf(t.tenant), code: 'B', name: 'Block' },
    });
    const floor = await world.prisma.floor.create({
      data: { buildingId: building.id, level: 0, name: 'Ground' },
    });
    const room = await world.prisma.room.create({
      data: { ...facilityOf(t.tenant), floorId: floor.id, number: '1', features: [] },
    });
    const bed = await world.prisma.bed.create({ data: { roomId: room.id, label: 'A' } });
    const vehicle = await world.prisma.vehicle.create({
      data: {
        ...facilityOf(t.tenant),
        registration: 'FX-1',
        name: 'Fictional van',
        seats: 4,
        wheelchairSpaces: 0,
      },
    });
    const work = {
      facilityId,
      kind: 'REPAIR',
      title: 'Fictional repair',
      priority: 'NORMAL',
      dueOn: today,
      takesRoomOut: false,
    };
    const onBed = await ok(browser.post('/maintenance/orders', { ...work, bedId: bed.id }), 201);
    expect(await ok(browser.get(`/maintenance/orders/${onBed.id}`))).toMatchObject({
      bed: { id: bed.id },
      room: { id: room.id },
    });
    const onVan = await ok(
      browser.post('/maintenance/orders', { ...work, vehicleId: vehicle.id, area: 'Garage' }),
      201,
    );
    expect(await ok(browser.get(`/maintenance/orders/${onVan.id}`))).toMatchObject({
      vehicle: { id: vehicle.id },
      area: 'Garage',
    });

    const other = await team();
    expect(
      await statusOf(other.technician.browser.get(`/assets/documents/${document.id}/download`)),
    ).toBe(404);
    expect(
      await statusOf(
        other.technician.browser.post('/maintenance/orders', {
          ...work,
          facilityId: other.tenant.facilityId,
          bedId: bed.id,
        }),
      ),
    ).toBe(400);
  });
});
