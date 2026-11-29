/**
 * Fictional meals, activities, visiting hours and fleet for the demonstration facility. Dishes,
 * limits, registrations and licences are invented.
 */
import type { PrismaService } from '../infrastructure/database/prisma.service.js';
import { addDays, todayIn } from '../modules/accommodation/state.js';

export async function seedDailyLife(
  prisma: PrismaService,
  place: { organizationId: string; facilityId: string },
  users: {
    kitchenId: string;
    nutritionistId: string;
    coordinatorId: string;
  },
): Promise<void> {
  const { organizationId, facilityId } = place;
  // Seeded once; later changes made by testers are left alone.
  if (await prisma.ingredient.count({ where: { organizationId } })) return;

  const { timezone } = await prisma.facility.findUniqueOrThrow({ where: { id: facilityId } });
  const today = todayIn(timezone);
  const date = (offset: number) => new Date(`${addDays(today, offset)}T00:00:00Z`);

  await prisma.facilitySettings.upsert({
    where: { facilityId },
    create: { organizationId, facilityId, visitingFrom: '09:00', visitingTo: '19:00' },
    update: {},
  });

  const ingredient = async (name: string, unit: string, allergens: string[], quantity: number) => {
    const row = await prisma.ingredient.create({
      data: { organizationId, name, unit, allergens },
    });
    // Stock and its first movement are written together, as the ledger requires.
    await prisma.kitchenStock.create({
      data: {
        organizationId,
        facilityId,
        ingredientId: row.id,
        quantity,
        reorderLevel: 2,
        movements: {
          create: {
            kind: 'RECEIVED',
            quantity,
            balanceAfter: quantity,
            expiresOn: date(60),
            reason: 'Demonstration stock',
            userId: users.kitchenId,
          },
        },
      },
    });
    return row.id;
  };
  const rice = await ingredient('Rice', 'kg', [], 25);
  const lentils = await ingredient('Red lentils', 'kg', [], 8);
  const fish = await ingredient('White fish', 'kg', ['Fish'], 4);
  const milk = await ingredient('Milk', 'litre', ['Milk'], 1.5);

  const recipe = (
    name: string,
    textures: ('REGULAR' | 'SOFT' | 'MINCED' | 'PUREED')[],
    dietTypes: ('LOW_SALT' | 'VEGETARIAN' | 'DIABETIC')[],
    lines: [string, number][],
  ) =>
    prisma.recipe.create({
      data: {
        organizationId,
        name,
        portions: 10,
        textures,
        dietTypes,
        ingredients: {
          create: lines.map(([ingredientId, quantity]) => ({ ingredientId, quantity })),
        },
      },
    });
  const breakfast = await recipe(
    'Milk rice',
    ['REGULAR', 'SOFT'],
    ['VEGETARIAN'],
    [
      [rice, 1],
      [milk, 1],
    ],
  );
  const dhal = await recipe(
    'Rice and dhal',
    ['REGULAR', 'SOFT', 'MINCED', 'PUREED'],
    ['VEGETARIAN', 'LOW_SALT'],
    [
      [rice, 1.2],
      [lentils, 0.6],
    ],
  );
  const curry = await recipe(
    'Fish curry with rice',
    ['REGULAR'],
    [],
    [
      [rice, 1.2],
      [fish, 1],
    ],
  );
  for (const offset of [0, 1]) {
    await prisma.menu.create({
      data: {
        organizationId,
        facilityId,
        menuDate: date(offset),
        status: 'APPROVED',
        editedById: users.kitchenId,
        approvedById: users.nutritionistId,
        approvedAt: new Date(),
        items: {
          create: [
            { period: 'BREAKFAST', recipeId: breakfast.id, isDefault: true },
            { period: 'LUNCH', recipeId: dhal.id, isDefault: true },
            { period: 'LUNCH', recipeId: curry.id },
            { period: 'DINNER', recipeId: dhal.id, isDefault: true },
          ],
        },
      },
    });
  }
  await prisma.kitchenCheckSchedule.create({
    data: {
      organizationId,
      facilityId,
      name: 'Walk-in fridge temperature',
      kind: 'TEMPERATURE',
      frequency: 'DAILY',
      minimum: 0,
      maximum: 5,
    },
  });

  const resident = (reference: string) =>
    prisma.resident.findFirst({ where: { organizationId, reference } });
  const sunil = await resident('RES-DEMO-002');
  if (sunil) {
    await prisma.nutritionAssessment.create({
      data: {
        residentId: sunil.id,
        assessedOn: date(-10),
        weightKg: 62,
        heightCm: 168,
        appetite: 'FAIR',
        risk: 'MEDIUM',
        findings: 'Fictional: eats better with smaller portions.',
        nextDueOn: date(20),
        assessedById: users.nutritionistId,
      },
    });
    await prisma.dietPlan.create({
      data: {
        residentId: sunil.id,
        status: 'ACTIVE',
        texture: 'SOFT',
        fluids: 'THIN',
        dietTypes: ['LOW_SALT'],
        avoid: [],
        instructions: 'Fictional: offer smaller portions.',
        startsOn: date(-10),
        reviewOn: date(60),
        authorId: users.nutritionistId,
        approvedById: users.nutritionistId,
        approvedAt: new Date(),
      },
    });
  }

  const activity = await prisma.activity.create({
    data: {
      organizationId,
      facilityId,
      title: 'Garden morning',
      category: 'RECREATION',
      activityDate: date(1),
      startTime: '10:00',
      endTime: '11:00',
      location: 'Courtyard',
      capacity: 10,
      leaderId: users.coordinatorId,
      createdById: users.coordinatorId,
    },
  });
  const kamala = await resident('RES-DEMO-001');
  if (kamala) {
    await prisma.activityParticipant.create({
      data: { activityId: activity.id, residentId: kamala.id, recordedById: users.coordinatorId },
    });
  }

  await prisma.vehicle.create({
    data: {
      organizationId,
      facilityId,
      registration: 'DEMO-VAN-1',
      name: 'Accessible van (fictional)',
      seats: 8,
      wheelchairSpaces: 1,
      serviceDueOn: date(20),
      insuranceExpiresOn: date(300),
    },
  });
  await prisma.driver.create({
    data: {
      organizationId,
      facilityId,
      name: 'Fictional Driver',
      licenceClass: 'B',
      licenceExpiresOn: date(400),
    },
  });
}
