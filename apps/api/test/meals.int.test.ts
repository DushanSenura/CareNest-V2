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
  const [nutritionist, cook, nurse, carer] = await Promise.all([
    world.signedIn('NUTRITIONIST', place),
    world.signedIn('KITCHEN_MANAGER', place),
    world.signedIn('NURSE', place),
    world.signedIn('CAREGIVER', place),
  ]);
  const person = await resident(tenant);
  return { tenant, nutritionist, cook, nurse, carer, person };
}
type Team = Awaited<ReturnType<typeof team>>;

const plan = (extra: object = {}) => ({
  texture: 'REGULAR',
  fluids: 'THIN',
  dietTypes: [],
  avoid: [],
  startsOn: today,
  reviewOn: dayFromNow(30),
  ...extra,
});

/** A dish made of one ingredient, offered and approved for today's lunch. */
async function lunch(t: Team, ingredientName = `Fictional grain ${randomUUID().slice(0, 6)}`) {
  const { id: ingredientId } = await ok(
    t.cook.browser.post('/kitchen/ingredients', {
      name: ingredientName,
      unit: 'kg',
      allergens: [],
    }),
    201,
  );
  const recipe = {
    name: `Fictional lunch ${randomUUID().slice(0, 6)}`,
    portions: 4,
    textures: ['REGULAR', 'SOFT'],
    dietTypes: ['VEGETARIAN'],
    ingredients: [{ ingredientId, quantity: 2 }],
  };
  const { id: recipeId } = await ok(t.cook.browser.post('/kitchen/recipes', recipe), 201);
  const menu = await ok(
    t.cook.browser.put('/meals/menus', {
      facilityId: t.tenant.facilityId,
      menuDate: today,
      items: [{ period: 'LUNCH', recipeId, isDefault: true }],
      version: 0,
    }),
  );
  await ok(
    t.nutritionist.browser.post(`/meals/menus/${menu.id}/approval`, { version: menu.version }),
  );
  return { ingredientId: ingredientId as string, recipeId: recipeId as string, recipe, menu };
}

const slot = (t: Team) => ({ facilityId: t.tenant.facilityId, mealDate: today, period: 'LUNCH' });
const sheetPath = (t: Team) =>
  `/meals/orders?facilityId=${t.tenant.facilityId}&mealDate=${today}&period=LUNCH`;
const ordersOf = async (t: Team) => (await ok(t.cook.browser.get(sheetPath(t)))).orders;

type Method = 'get' | 'post' | 'put' | 'patch';
const MEAL_READ: Permission[] = ['meals.read', 'kitchen.manage', 'menus.approve'];
const ROUTES: [Method, string, Permission[]][] = [
  ['get', '/nutrition/requirements', ['diet_requirements.read', 'nutrition.read']],
  ['get', `/nutrition/residents/${id}`, ['nutrition.read']],
  ['post', `/nutrition/residents/${id}/assessments`, ['nutrition.manage']],
  ['post', `/nutrition/residents/${id}/plans`, ['nutrition.manage']],
  ['put', `/nutrition/plans/${id}`, ['nutrition.manage']],
  ['post', `/nutrition/plans/${id}/activation`, ['nutrition.manage']],
  ['post', `/nutrition/plans/${id}/reviews`, ['nutrition.manage']],
  ['post', `/nutrition/plans/${id}/ending`, ['nutrition.manage']],
  ['get', '/nutrition/templates', ['nutrition.read', 'nutrition.manage']],
  ['post', '/nutrition/templates', ['nutrition.manage']],
  ['put', `/nutrition/templates/${id}`, ['nutrition.manage']],
  ['post', `/nutrition/residents/${id}/entries`, ['meals.serve', 'nutrition.manage']],
  ['put', '/meals/times', ['kitchen.manage']],
  ['get', '/meals/options', [...MEAL_READ, 'inventory.read']],
  ['get', '/meals/summary', [...MEAL_READ, 'nutrition.read']],
  ['get', '/meals/report', ['nutrition.read', 'kitchen.manage']],
  ['get', '/meals/menus', MEAL_READ],
  ['put', '/meals/menus', ['kitchen.manage']],
  ['post', `/meals/menus/${id}/approval`, ['menus.approve']],
  ['get', '/meals/orders', ['meals.read']],
  ['post', '/meals/orders/generation', ['kitchen.manage']],
  ['put', `/meals/orders/${id}`, ['kitchen.manage', 'meals.serve', 'nutrition.manage']],
  ['post', `/meals/orders/${id}/review`, ['nutrition.manage', 'allergies.manage']],
  ['post', `/meals/orders/${id}/preparation`, ['kitchen.manage']],
  ['post', `/meals/orders/${id}/service`, ['meals.serve']],
  ['post', `/meals/orders/${id}/cancellation`, ['kitchen.manage']],
  ['get', '/kitchen/ingredients', MEAL_READ],
  ['post', '/kitchen/ingredients', ['kitchen.manage']],
  ['put', `/kitchen/ingredients/${id}`, ['kitchen.manage']],
  ['get', '/kitchen/recipes', MEAL_READ],
  ['post', '/kitchen/recipes', ['kitchen.manage']],
  ['put', `/kitchen/recipes/${id}`, ['kitchen.manage']],
  ['get', '/kitchen/stock', ['kitchen.manage', 'inventory.read']],
  ['post', '/kitchen/stock/movements', ['kitchen.manage']],
  ['put', '/kitchen/stock/reorder-level', ['kitchen.manage']],
  ['get', '/kitchen/log', ['kitchen.manage', 'inventory.read']],
  ['post', '/kitchen/waste', ['kitchen.manage']],
  ['get', '/kitchen/safety', ['kitchen.manage', 'meals.read']],
  ['post', '/kitchen/safety/schedules', ['kitchen.manage']],
  ['post', `/kitchen/safety/schedules/${id}/retirement`, ['kitchen.manage']],
  ['post', '/kitchen/safety/checks', ['kitchen.manage']],
];

describe('meals authorization', () => {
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

describe('nutrition', () => {
  it('keeps one draft, fixes a plan in force and supersedes it with the next', async () => {
    const t = await team();
    const { browser } = t.nutritionist;
    const base = `/nutrition/residents/${t.person.id}`;
    await ok(
      browser.post(`${base}/assessments`, {
        assessedOn: today,
        weightKg: 60,
        heightCm: 160,
        appetite: 'GOOD',
        risk: 'LOW',
        findings: 'Fictional findings',
      }),
      201,
    );
    const first = await ok(browser.post(`${base}/plans`, plan()), 201);
    expect(await codeOf(browser.post(`${base}/plans`, plan()))).toBe('DRAFT_EXISTS');
    await ok(browser.post(`/nutrition/plans/${first.id}/activation`, { version: 1 }));
    expect(
      await codeOf(browser.put(`/nutrition/plans/${first.id}`, { ...plan(), version: 2 })),
    ).toBe('PLAN_FIXED');
    await ok(
      browser.post(`/nutrition/plans/${first.id}/reviews`, {
        note: 'Reviewed',
        nextReviewOn: dayFromNow(60),
        version: 2,
      }),
      201,
    );
    const second = await ok(browser.post(`${base}/plans`, plan({ texture: 'SOFT' })), 201);
    await ok(browser.post(`/nutrition/plans/${second.id}/activation`, { version: 1 }));
    const record = await ok(browser.get(base));
    expect(record.assessments[0].bmi).toBe(23.4);
    expect(record.weights[0]).toMatchObject({ kilograms: 60, source: 'ASSESSMENT' });
    expect(record.plans.map((p: { status: string }) => p.status).sort()).toEqual([
      'ACTIVE',
      'SUPERSEDED',
    ]);
    await expect(world.prisma.nutritionAssessment.deleteMany()).rejects.toThrow();
    await expect(
      world.prisma.dietPlan.update({ where: { id: second.id }, data: { texture: 'LIQUID' } }),
    ).rejects.toThrow();
  });

  it('shows the kitchen only what it needs, and another facility nothing', async () => {
    const t = await team();
    await world.prisma.allergy.createMany({
      data: [
        {
          residentId: t.person.id,
          substance: 'Peanut',
          category: 'FOOD',
          severity: 'SEVERE',
          recordedById: t.nurse.user.id,
        },
        {
          residentId: t.person.id,
          substance: 'Penicillin',
          category: 'MEDICATION',
          severity: 'SEVERE',
          recordedById: t.nurse.user.id,
        },
      ],
    });
    const [row] = await ok(t.cook.browser.get('/nutrition/requirements'));
    expect(row.allergies.items.map((a: { substance: string }) => a.substance)).toEqual(['Peanut']);
    expect(Object.keys(row).sort()).toEqual(
      ['allergies', 'facility', 'id', 'plan', 'profileNote', 'resident', 'room'].sort(),
    );
    expect(await statusOf(t.cook.browser.get(`/nutrition/residents/${t.person.id}`))).toBe(403);
    // A caregiver sees only the people assigned to them.
    expect(await ok(t.carer.browser.get('/nutrition/requirements'))).toEqual([]);
    const other = await team();
    expect(
      await statusOf(other.nutritionist.browser.get(`/nutrition/residents/${t.person.id}`)),
    ).toBe(404);
    expect(
      await statusOf(other.cook.browser.get(`/kitchen/stock?facilityId=${t.tenant.facilityId}`)),
    ).toBe(404);
  });
});

describe('menus and meals', () => {
  it('needs a second person to approve a menu, and approval again after changes', async () => {
    const t = await team();
    const made = await lunch(t);
    const menus = `/meals/menus?facilityId=${t.tenant.facilityId}&from=${today}&to=${today}`;
    expect((await ok(t.cook.browser.get(menus)))[0].status).toBe('APPROVED');
    await ok(
      t.cook.browser.put(`/kitchen/recipes/${made.recipeId}`, {
        ...made.recipe,
        active: true,
        version: 1,
      }),
    );
    const [day] = await ok(t.cook.browser.get(menus));
    expect(day.status).toBe('DRAFT');
    expect(await codeOf(t.cook.browser.post('/meals/orders/generation', slot(t)))).toBe(
      'MENU_NOT_APPROVED',
    );
    const admin = await world.signedIn('NUTRITIONIST', facilityOf(t.tenant));
    await world.prisma.menu.update({ where: { id: day.id }, data: { editedById: admin.user.id } });
    expect(
      await codeOf(admin.browser.post(`/meals/menus/${day.id}/approval`, { version: day.version })),
    ).toBe('OWN_RECORD');
  });

  it('holds a warned meal until it is reviewed, and again when the diet changes', async () => {
    const t = await team();
    const made = await lunch(t, `Fictional peanut ${randomUUID().slice(0, 6)}`);
    await world.prisma.allergy.create({
      data: {
        residentId: t.person.id,
        substance: 'Peanut',
        category: 'FOOD',
        severity: 'SEVERE',
        recordedById: t.nurse.user.id,
      },
    });
    expect(await ok(t.cook.browser.post('/meals/orders/generation', slot(t)))).toEqual({
      created: 1,
    });
    // Generating again orders nothing twice.
    expect(await ok(t.cook.browser.post('/meals/orders/generation', slot(t)))).toEqual({
      created: 0,
    });
    let [order] = await ordersOf(t);
    expect(order.warnings).toEqual(['Recorded allergy: Peanut']);
    expect(order.recipe.id).toBe(made.recipeId);
    const path = () => `/meals/orders/${order.id}`;
    const prepare = () => t.cook.browser.post(`${path()}/preparation`, { version: order.version });
    expect(await codeOf(prepare())).toBe('REVIEW_REQUIRED');
    expect(
      await statusOf(
        t.cook.browser.post(`${path()}/review`, { note: 'Fine', version: order.version }),
      ),
    ).toBe(403);
    await ok(
      t.nurse.browser.post(`${path()}/review`, {
        note: 'Checked the packet',
        version: order.version,
      }),
    );
    [order] = await ordersOf(t);
    expect(order.review.note).toBe('Checked the packet');
    await ok(prepare());
    // A new diet plan brings a new warning: the earlier review no longer covers it.
    const { id: planId } = await ok(
      t.nutritionist.browser.post(
        `/nutrition/residents/${t.person.id}/plans`,
        plan({ texture: 'PUREED' }),
      ),
      201,
    );
    await ok(t.nutritionist.browser.post(`/nutrition/plans/${planId}/activation`, { version: 1 }));
    [order] = await ordersOf(t);
    expect(order.review).toBeNull();
    const serve = (body: object) =>
      t.nurse.browser.post(`${path()}/service`, { ...body, version: order.version });
    expect(await codeOf(serve({ delivered: true }))).toBe('REVIEW_REQUIRED');
    expect(await statusOf(serve({ delivered: false }))).toBe(400);
    await ok(serve({ delivered: false, missedReason: 'Held back for the nutritionist' }));
    const record = await ok(t.nutritionist.browser.get(`/nutrition/residents/${t.person.id}`));
    expect(record.intake).toMatchObject({ meals: 0, missed: 1 });
  });

  it('records delivery and intake once, only after preparation', async () => {
    const t = await team();
    await lunch(t);
    await ok(t.cook.browser.post('/meals/orders/generation', slot(t)));
    let [order] = await ordersOf(t);
    const serve = () =>
      t.nurse.browser.post(`/meals/orders/${order.id}/service`, {
        delivered: true,
        intakePercent: 75,
        fluidMl: 200,
        version: order.version,
      });
    expect(await codeOf(serve())).toBe('NOT_PREPARED');
    await ok(
      t.cook.browser.post(`/meals/orders/${order.id}/preparation`, { version: order.version }),
    );
    // An unassigned caregiver cannot reach the order.
    expect(
      await statusOf(
        t.carer.browser.post(`/meals/orders/${order.id}/service`, {
          delivered: true,
          version: 2,
        }),
      ),
    ).toBe(404);
    [order] = await ordersOf(t);
    await ok(serve());
    [order] = await ordersOf(t);
    expect(await codeOf(serve())).toBe('ORDER_CLOSED');
    const sheet = await ok(t.cook.browser.get(sheetPath(t)));
    expect(sheet.requirements[0]).toMatchObject({ needed: 0.5, available: 0 });
    const report = await ok(t.cook.browser.get(`/meals/report?from=${today}&to=${today}`));
    expect(report.meals).toEqual({ delivered: 1, missed: 0, refused: 0, averageIntake: 75 });
  });

  it('cancels meals and closes diets when a residency ends', async () => {
    const t = await team();
    await lunch(t);
    await ok(t.cook.browser.post('/meals/orders/generation', slot(t)));
    await ok(t.nutritionist.browser.post(`/nutrition/residents/${t.person.id}/plans`, plan()), 201);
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
    const order = await world.prisma.mealOrder.findFirstOrThrow({
      where: { residentId: t.person.id },
    });
    expect(order.status).toBe('CANCELLED');
    const draft = await world.prisma.dietPlan.findFirstOrThrow({
      where: { residentId: t.person.id },
    });
    expect(draft.status).toBe('ENDED');
  });
});

describe('kitchen', () => {
  it('keeps a stock ledger that never goes below zero', async () => {
    const t = await team();
    const { ingredientId } = await lunch(t);
    const move = (body: object) =>
      t.cook.browser.post('/kitchen/stock/movements', {
        facilityId: t.tenant.facilityId,
        ingredientId,
        ...body,
      });
    await ok(move({ kind: 'RECEIVED', quantity: 5, expiresOn: dayFromNow(10) }), 201);
    expect(await codeOf(move({ kind: 'USED', quantity: 6, reason: 'Lunch' }))).toBe(
      'INSUFFICIENT_STOCK',
    );
    const results = await Promise.all([
      move({ kind: 'USED', quantity: 4, reason: 'Lunch' }),
      move({ kind: 'WASTED', quantity: 4, reason: 'Spilled' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    await ok(
      t.cook.browser.put('/kitchen/stock/reorder-level', {
        facilityId: t.tenant.facilityId,
        ingredientId,
        reorderLevel: 2,
      }),
    );
    const [row] = await ok(t.cook.browser.get('/kitchen/stock'));
    expect(row).toMatchObject({ quantity: 1, low: true, earliestExpiry: dayFromNow(10) });
    await expect(world.prisma.kitchenMovement.deleteMany()).rejects.toThrow();
    await expect(
      world.prisma.kitchenStock.update({
        where: {
          facilityId_ingredientId: {
            facilityId: t.tenant.facilityId,
            ingredientId,
          },
        },
        data: { quantity: 100 },
      }),
    ).rejects.toThrow();
  });

  it('fails a reading outside its limits and asks what was done', async () => {
    const t = await team();
    const { id: scheduleId } = await ok(
      t.cook.browser.post('/kitchen/safety/schedules', {
        facilityId: t.tenant.facilityId,
        name: 'Fictional fridge',
        kind: 'TEMPERATURE',
        frequency: 'DAILY',
        minimum: 0,
        maximum: 5,
      }),
      201,
    );
    expect((await ok(t.cook.browser.get('/kitchen/safety'))).schedules[0].due).toBe(true);
    const check = (extra: object) =>
      t.cook.browser.post('/kitchen/safety/checks', {
        facilityId: t.tenant.facilityId,
        scheduleId,
        kind: 'TEMPERATURE',
        subject: 'Fridge',
        passed: true,
        ...extra,
      });
    expect(await statusOf(check({}))).toBe(400);
    expect(await statusOf(check({ reading: 9 }))).toBe(400);
    expect(await ok(check({ reading: 9, action: 'Door closed, rechecking' }), 201)).toMatchObject({
      passed: false,
    });
    const safety = await ok(t.cook.browser.get('/kitchen/safety'));
    expect(safety.schedules[0].due).toBe(false);
    await expect(world.prisma.safetyCheck.deleteMany()).rejects.toThrow();
    const summary = await ok(t.cook.browser.get('/meals/summary'));
    expect(summary.checksDue).toBe(0);
    expect(summary.menusToApprove).toBeNull();
  });
});

describe('between meals, targets and templates', () => {
  const at = (offset: number, extra: object = {}) => ({
    kind: 'FLUID',
    occurredOn: dayFromNow(offset),
    occurredTime: '10:30',
    detail: 'Fictional tea',
    fluidMl: 200,
    ...extra,
  });

  it('totals drinks by day against the target set for this resident', async () => {
    const t = await team();
    const { browser } = t.nutritionist;
    const base = `/nutrition/residents/${t.person.id}`;
    const draft = await ok(
      browser.post(
        `${base}/plans`,
        plan({
          fluidTargetMl: 1500,
          calorieTarget: 1800,
          proteinTargetG: 60,
          intolerances: ['Lactose'],
          culturalRequirements: 'Fictional fasting day',
          feedingAssistance: 'PARTIAL_ASSISTANCE',
        }),
      ),
      201,
    );
    await ok(browser.post(`/nutrition/plans/${draft.id}/activation`, { version: 1 }));
    await ok(t.nurse.browser.post(`${base}/entries`, at(-1)), 201);
    await ok(t.nurse.browser.post(`${base}/entries`, at(-1, { fluidMl: 300 })), 201);
    expect(await statusOf(t.nurse.browser.post(`${base}/entries`, at(1)))).toBe(400);
    expect(await statusOf(t.nurse.browser.post(`${base}/entries`, at(0, { fluidMl: null })))).toBe(
      400,
    );
    // Not one of this caregiver's residents, and then another facility altogether.
    expect(await statusOf(t.carer.browser.post(`${base}/entries`, at(0)))).toBe(404);
    const other = await team();
    expect(await statusOf(other.nurse.browser.post(`${base}/entries`, at(0)))).toBe(404);

    const record = await ok(browser.get(base));
    expect(record.plans[0]).toMatchObject({
      calorieTarget: 1800,
      intolerances: ['Lactose'],
      feedingAssistance: 'PARTIAL_ASSISTANCE',
    });
    expect(record.days[1]).toMatchObject({ date: dayFromNow(-1), fluidMl: 500 });
    expect(record.days[0].fluidMl).toBeNull();
    expect(record.intake.fluidMl).toBe(500);
    expect(record.notices).toEqual([
      'Recorded fluid was below 1500 ml on 1 of the last 6 days.',
      'No fluid was recorded on 5 of the last 6 days.',
    ]);
    await expect(world.prisma.nutritionEntry.deleteMany()).rejects.toThrow();
  });

  it('warns about an intolerance, plans production and keeps a refusal apart', async () => {
    const t = await team();
    const { browser } = t.nutritionist;
    const draft = await ok(
      browser.post(
        `/nutrition/residents/${t.person.id}/plans`,
        plan({ intolerances: ['Fictional wheat'] }),
      ),
      201,
    );
    await ok(browser.post(`/nutrition/plans/${draft.id}/activation`, { version: 1 }));
    await lunch(t, 'Fictional wheat');
    await ok(
      t.cook.browser.put('/meals/times', {
        facilityId: t.tenant.facilityId,
        period: 'LUNCH',
        prepareBy: '11:30',
        serveAt: '12:00',
      }),
    );
    await ok(t.cook.browser.post('/meals/orders/generation', slot(t)));
    const sheet = await ok(t.cook.browser.get(sheetPath(t)));
    expect(sheet.time).toEqual({ prepareBy: '11:30', serveAt: '12:00' });
    expect(sheet.production).toEqual([
      expect.objectContaining({ texture: 'REGULAR', portions: 1 }),
    ]);
    const [order] = sheet.orders;
    expect(order.warnings).toContain('Recorded intolerance: Fictional wheat');
    await ok(
      t.nurse.browser.post(`/meals/orders/${order.id}/service`, {
        delivered: false,
        refused: true,
        missedReason: 'Did not want it',
        version: order.version,
      }),
      200,
    );
    const range = `from=${today}&to=${today}`;
    expect((await ok(t.cook.browser.get(`/meals/report?${range}`))).meals).toMatchObject({
      refused: 1,
      missed: 0,
    });
  });

  it('keeps templates inside their organization', async () => {
    const t = await team();
    const template = {
      name: 'Fictional soft diet',
      texture: 'SOFT',
      fluids: 'THIN',
      dietTypes: [],
      calorieTarget: 1700,
    };
    await ok(t.nutritionist.browser.post('/nutrition/templates', template), 201);
    expect(await codeOf(t.nutritionist.browser.post('/nutrition/templates', template))).toBe(
      'NAME_TAKEN',
    );
    const [saved] = await ok(t.nutritionist.browser.get('/nutrition/templates'));
    expect(saved).toMatchObject({ name: template.name, calorieTarget: 1700, active: true });
    const other = await team();
    expect(await ok(other.nutritionist.browser.get('/nutrition/templates'))).toEqual([]);
    expect(
      await statusOf(
        other.nutritionist.browser.put(`/nutrition/templates/${saved.id}`, {
          ...template,
          active: false,
          version: 1,
        }),
      ),
    ).toBe(409);
  });
});
