/** A fictional care plan, template and task for the demonstration resident. */
import type { PrismaService } from '../infrastructure/database/prisma.service.js';

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

const ACTIVITIES = [
  {
    category: 'HYGIENE' as const,
    title: 'Morning wash and mouth care',
    priority: 'ROUTINE' as const,
    times: ['07:30'],
  },
  {
    category: 'HYDRATION' as const,
    title: 'Offer a drink',
    instructions: 'Record the amount in millilitres.',
    priority: 'IMPORTANT' as const,
    times: ['09:00', '14:00', '19:00'],
  },
  {
    category: 'MOBILITY' as const,
    title: 'Walk with the frame',
    instructions: 'One person alongside.',
    priority: 'IMPORTANT' as const,
    times: ['11:00'],
  },
].map((item, position) => ({ ...item, weekdays: EVERY_DAY, position }));

export async function seedCare(
  prisma: PrismaService,
  organizationId: string,
  users: { caregiverId: string; managerId: string },
): Promise<void> {
  await prisma.careTemplate.upsert({
    where: { organizationId_name: { organizationId, name: 'Daily personal care' } },
    create: {
      organizationId,
      name: 'Daily personal care',
      description: 'A starting point to adapt to each person (fictional).',
      activities: { create: ACTIVITIES },
    },
    update: {},
  });

  const resident = await prisma.resident.findUnique({
    where: { organizationId_reference: { organizationId, reference: 'RES-DEMO-001' } },
    include: { carePlans: true, facility: { select: { timezone: true } } },
  });
  if (!resident || resident.status !== 'ACTIVE' || resident.carePlans.length) return;

  const today = new Date(new Date().toISOString().slice(0, 10));
  const daysFromNow = (count: number) => new Date(today.getTime() + count * 86_400_000);
  await prisma.carePlan.create({
    data: {
      residentId: resident.id,
      title: 'Everyday care',
      revision: 1,
      status: 'ACTIVE',
      startsOn: daysFromNow(-1),
      activatedOn: daysFromNow(-1),
      reviewOn: daysFromNow(60),
      instructions: 'Explain each step before helping (fictional).',
      preferences: 'Prefers tea without sugar (fictional).',
      createdById: users.managerId,
      approvedById: users.managerId,
      approvedAt: new Date(),
      goals: { create: { description: 'Keeps walking indoors with the frame.', position: 0 } },
      activities: { create: ACTIVITIES },
    },
  });
  await prisma.careTask.create({
    data: {
      organizationId,
      facilityId: resident.facilityId,
      branchId: resident.branchId,
      residentId: resident.id,
      title: 'Check the walking frame',
      dueOn: today,
      recurrence: 'WEEKLY',
      assigneeId: users.caregiverId,
      createdById: users.managerId,
    },
  });
}
