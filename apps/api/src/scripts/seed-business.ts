/**
 * Fictional stock, suppliers, assets and billing set-up for the demonstration organization.
 * Prices, suppliers and asset tags are invented. No invoice or payment is seeded.
 */
import type { PrismaService } from '../infrastructure/database/prisma.service.js';
import { todayIn } from '../modules/accommodation/state.js';

export async function seedBusiness(
  prisma: PrismaService,
  place: { organizationId: string; facilityId: string },
  users: { storesId: string },
): Promise<void> {
  const { organizationId, facilityId } = place;
  // Seeded once; later changes made by testers are left alone.
  if (await prisma.inventoryItem.count({ where: { organizationId } })) return;

  const { timezone } = await prisma.facility.findUniqueOrThrow({ where: { id: facilityId } });
  const today = new Date(`${todayIn(timezone)}T00:00:00Z`);
  const daysFromNow = (count: number) => new Date(today.getTime() + count * 86_400_000);

  const store = await prisma.stockLocation.create({
    data: { organizationId, facilityId, name: 'Main store', kind: 'WAREHOUSE' },
  });
  await prisma.stockLocation.create({
    data: { organizationId, facilityId, name: 'Ward cupboard', kind: 'STORE' },
  });
  const items = [
    ['GLV-M', 'Examination gloves, medium', 'Consumables', 'piece', 'box', 100, 400, 8, 200],
    ['SOAP-5', 'Hand soap refill', 'Hygiene', 'litre', null, 1, 12, 450, 15],
    ['LIN-S', 'Bed sheet, single', 'Linen', 'piece', null, 1, 40, 1200, 20],
  ] as const;
  for (const [sku, name, category, unit, purchaseUnit, per, quantity, cost, level] of items) {
    const item = await prisma.inventoryItem.create({
      data: {
        organizationId,
        sku,
        name,
        category,
        unit,
        purchaseUnit,
        unitsPerPurchase: per,
      },
    });
    await prisma.reorderLevel.create({ data: { itemId: item.id, facilityId, level } });
    // Stock and its first movement are written together, as the ledger requires.
    await prisma.stockLot.create({
      data: {
        itemId: item.id,
        locationId: store.id,
        quantity,
        unitCost: cost,
        movements: {
          create: {
            kind: 'OPENING',
            quantity,
            balanceAfter: quantity,
            unitCost: cost,
            reason: 'Demonstration stock',
            userId: users.storesId,
          },
        },
      },
    });
  }
  const supplier = await prisma.supplier.create({
    data: {
      organizationId,
      name: 'Island Care Supplies (fictional)',
      contactName: 'Fictional Contact',
      email: 'orders@supplies.example.test',
    },
  });
  await prisma.asset.create({
    data: {
      organizationId,
      facilityId,
      tag: 'LS-HOIST-01',
      name: 'Mobile hoist (fictional)',
      category: 'MOBILITY',
      supplierId: supplier.id,
      warrantyExpiresOn: daysFromNow(45),
      location: 'Main Wing',
      events: {
        create: { kind: 'REGISTERED', note: 'Demonstration asset', userId: users.storesId },
      },
    },
  });
  await prisma.maintenanceSchedule.create({
    data: {
      organizationId,
      facilityId,
      title: 'Fire extinguisher inspection',
      kind: 'INSPECTION',
      everyDays: 30,
      nextDueOn: daysFromNow(10),
      checklist: ['Pressure in range', 'Seal intact', 'Access clear'],
    },
  });
  await prisma.contractor.create({
    data: { organizationId, name: 'Lakeside Electrical (fictional)', trade: 'Electrical' },
  });

  const charge = await prisma.serviceCharge.create({
    data: {
      organizationId,
      code: 'RES-FEE',
      name: 'Monthly residence fee (invented)',
      category: 'RESIDENCE',
      unitAmount: 60_000,
      currency: 'LKR',
    },
  });
  const plan = await prisma.billingPlan.create({
    data: {
      organizationId,
      name: 'Standard residence (invented)',
      currency: 'LKR',
      lines: { create: { chargeId: charge.id, quantity: 1 } },
    },
  });
  const sunil = await prisma.resident.findFirst({
    where: { organizationId, reference: 'RES-DEMO-002' },
  });
  if (sunil) {
    await prisma.billingProfile.create({
      data: {
        residentId: sunil.id,
        planId: plan.id,
        currency: 'LKR',
        payerName: 'Fictional Family Payer',
      },
    });
  }
}
