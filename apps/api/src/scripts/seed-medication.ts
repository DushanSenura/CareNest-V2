/**
 * Invented medicines, stock and prescriptions for the demonstration resident. The names are not
 * real products and nothing here is prescribing advice.
 */
import type { PrismaService } from '../infrastructure/database/prisma.service.js';

export async function seedMedication(
  prisma: PrismaService,
  place: { organizationId: string; facilityId: string },
  users: { doctorId: string; pharmacistId: string },
): Promise<void> {
  const { organizationId, facilityId } = place;
  // Seeded once; later changes made by testers are left alone.
  if (await prisma.medication.count({ where: { organizationId } })) return;
  const resident = await prisma.resident.findUnique({
    where: { organizationId_reference: { organizationId, reference: 'RES-DEMO-001' } },
  });
  if (!resident || resident.status !== 'ACTIVE') return;

  const day = 86_400_000;
  const today = new Date(new Date().toISOString().slice(0, 10));
  const daysFromNow = (count: number) => new Date(today.getTime() + count * day);

  const add = async (
    name: string,
    strength: string,
    quantity: number,
    expiresInDays: number,
    reorderLevel: number,
  ) => {
    const medication = await prisma.medication.create({
      data: {
        organizationId,
        name,
        strength,
        form: 'TABLET',
        unit: 'tablet',
        ingredients: [name.split(' ')[0]!],
        manufacturer: 'Example Laboratories (fictional)',
        storage: 'Room temperature (fictional)',
      },
    });
    // The batch and its first movement are written together, so the ledger always balances.
    await prisma.medicationBatch.create({
      data: {
        organizationId,
        facilityId,
        medicationId: medication.id,
        batchNumber: 'DEMO-001',
        expiresOn: daysFromNow(expiresInDays),
        quantity,
        movements: {
          create: {
            kind: 'RECEIVED',
            quantity,
            balanceAfter: quantity,
            reason: 'Demonstration stock',
            userId: users.pharmacistId,
          },
        },
      },
    });
    await prisma.medicationStockLevel.create({
      data: {
        facilityId,
        medicationId: medication.id,
        reorderLevel,
        updatedById: users.pharmacistId,
      },
    });
    return medication;
  };

  const regular = await add('Exampline (fictional)', '5 mg', 120, 400, 30);
  const occasional = await add('Demorelief (fictional)', '200 mg', 12, 20, 20);

  const written = new Date(Date.now() - 2 * day);
  const common = {
    residentId: resident.id,
    prescriberId: users.doctorId,
    route: 'ORAL' as const,
    startsOn: daysFromNow(-2),
    reviewOn: daysFromNow(45),
    verifiedById: users.pharmacistId,
    verifiedAt: new Date(),
    createdAt: written,
  };
  const events = {
    create: [
      { kind: 'PRESCRIBED' as const, userId: users.doctorId, createdAt: written },
      { kind: 'VERIFIED' as const, userId: users.pharmacistId },
    ],
  };
  await prisma.prescription.create({
    data: {
      ...common,
      medicationId: regular.id,
      dose: 1,
      times: ['08:00', '20:00'],
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      instructions: 'With water (fictional).',
      events,
    },
  });
  await prisma.prescription.create({
    data: {
      ...common,
      medicationId: occasional.id,
      dose: 1,
      asNeeded: true,
      times: [],
      weekdays: [],
      indication: 'Mild discomfort (fictional)',
      maxPerDay: 3,
      minHoursBetween: 6,
      events,
    },
  });
}
