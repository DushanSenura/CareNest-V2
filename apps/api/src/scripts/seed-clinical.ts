/**
 * Fictional clinical information for the demonstration residents. Nothing here is clinical advice:
 * the alert limits are invented for demonstration and must not be used for real care.
 */
import type { PrismaService } from '../infrastructure/database/prisma.service.js';

export async function seedClinical(
  prisma: PrismaService,
  organizationId: string,
  users: { nurseId: string; doctorId: string; physiotherapistId: string },
): Promise<void> {
  const resident = await prisma.resident.findUnique({
    where: { organizationId_reference: { organizationId, reference: 'RES-DEMO-001' } },
    include: { allergyEvents: true },
  });
  // Seeded once; later changes made by testers are left alone.
  if (!resident || resident.status !== 'ACTIVE' || resident.allergyEvents.length) return;

  const now = new Date();
  const today = new Date(now.toISOString().slice(0, 10));
  const daysFromNow = (count: number) => new Date(today.getTime() + count * 86_400_000);
  const residentId = resident.id;

  const allergy = await prisma.allergy.create({
    data: {
      residentId,
      substance: 'Penicillin',
      category: 'MEDICATION',
      severity: 'SEVERE',
      reaction: 'Rash and swelling (fictional)',
      recordedById: users.nurseId,
    },
  });
  await prisma.allergyEvent.create({
    data: { residentId, allergyId: allergy.id, kind: 'ADDED', userId: users.nurseId },
  });

  await prisma.vitalThreshold.createMany({
    data: [
      { measure: 'SYSTOLIC' as const, low: 90, high: 160 },
      { measure: 'HEART_RATE' as const, low: 50, high: 110 },
      { measure: 'OXYGEN_SATURATION' as const, low: 92, high: null },
    ].map((limit) => ({
      ...limit,
      organizationId,
      severity: 'ALERT' as const,
      basis: 'Invented for demonstration only. Not for real care.',
      status: 'APPROVED' as const,
      proposedById: users.nurseId,
      approvedById: users.doctorId,
      approvedAt: now,
    })),
  });

  const signed = (
    kind: 'DIAGNOSIS' | 'NURSING_NOTE',
    authorId: string,
    title: string,
    body: string,
    data: object,
  ) =>
    prisma.clinicalRecord.create({
      data: {
        residentId,
        kind,
        authorId,
        signedAt: now,
        versions: {
          create: {
            number: 1,
            occurredOn: today,
            title,
            body,
            data,
            authorId,
            signedAt: now,
          },
        },
      },
    });
  await signed(
    'DIAGNOSIS',
    users.doctorId,
    'Reduced mobility (fictional)',
    'Demonstration entry. No real clinical information.',
    { state: 'ACTIVE', code: null },
  );
  await signed(
    'NURSING_NOTE',
    users.nurseId,
    'Morning round (fictional)',
    'Settled and eating well. Demonstration entry.',
    {},
  );

  await prisma.rehabPlan.create({
    data: {
      residentId,
      title: 'Walking confidence (fictional)',
      status: 'ACTIVE',
      startsOn: daysFromNow(-3),
      reviewOn: daysFromNow(39),
      precautions: 'Use the frame for every transfer (fictional).',
      createdById: users.physiotherapistId,
      approvedById: users.physiotherapistId,
      approvedAt: now,
      goals: { create: { position: 0, description: 'Walks to the dining room with the frame.' } },
      exercises: {
        create: {
          position: 0,
          name: 'Seated marching',
          instructions: 'Slowly, resting when tired (fictional).',
          frequency: 'Daily',
        },
      },
      sessions: {
        create: {
          residentId,
          sessionDate: today,
          startTime: '15:00',
          durationMinutes: 30,
          therapistId: users.physiotherapistId,
          createdById: users.physiotherapistId,
          purpose: 'Practise standing',
        },
      },
    },
  });
}
