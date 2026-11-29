/**
 * Links the fictional family account to one demonstration resident, with the consent it rests on,
 * one published update and one announcement. No message or request is seeded.
 */
import type { PrismaService } from '../infrastructure/database/prisma.service.js';
import { todayIn } from '../modules/accommodation/state.js';

export async function seedFamily(
  prisma: PrismaService,
  place: { organizationId: string; facilityId: string },
  users: { guestId: string; adminId: string; nurseId: string },
): Promise<void> {
  const { organizationId, facilityId } = place;
  // Seeded once; later changes made by testers are left alone.
  if (await prisma.familyLink.count({ where: { userId: users.guestId } })) return;
  const resident = await prisma.resident.findFirst({
    where: { organizationId, facilityId, status: 'ACTIVE' },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  if (!resident) return;

  const { timezone } = await prisma.facility.findUniqueOrThrow({ where: { id: facilityId } });
  const effectiveOn = new Date(`${todayIn(timezone)}T00:00:00Z`);
  await prisma.residentConsent.create({
    data: {
      residentId: resident.id,
      type: 'INFORMATION_SHARING',
      decision: 'GRANTED',
      givenBy: 'Demonstration resident',
      effectiveOn,
      recordedById: users.adminId,
    },
  });
  await prisma.familyLink.create({
    data: {
      organizationId,
      userId: users.guestId,
      residentId: resident.id,
      relationship: 'Relative',
      basis: 'RESIDENT_CONSENT',
      scopes: ['WELLBEING', 'ACTIVITIES', 'APPOINTMENTS', 'VISITS', 'BILLING', 'DOCUMENTS'],
      createdById: users.adminId,
    },
  });
  await prisma.familyUpdate.create({
    data: {
      residentId: resident.id,
      kind: 'WELLBEING',
      title: 'Settling in well',
      body: 'A fictional update: a calm week, with good company in the garden.',
      authorId: users.nurseId,
      status: 'PUBLISHED',
      publishedById: users.adminId,
      publishedAt: new Date(),
    },
  });
  await prisma.announcement.create({
    data: {
      organizationId,
      facilityId,
      title: 'Visiting the garden',
      body: 'A fictional announcement: the garden is open to visitors in the afternoons.',
      roles: ['GUEST'],
      publishAt: new Date(),
      notifiedAt: new Date(),
      requiresAck: false,
      createdById: users.adminId,
    },
  });
}
