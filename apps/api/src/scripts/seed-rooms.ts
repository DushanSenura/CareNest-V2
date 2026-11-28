/** One fictional building with two floors, and the first demonstration resident in a bed. */
import type { PrismaService } from '../infrastructure/database/prisma.service.js';

const FLOORS = [
  { name: 'Ground floor', level: 0, rooms: ['101', '102', '103'] },
  { name: 'First floor', level: 1, rooms: ['201', '202'] },
];

export async function seedRooms(
  prisma: PrismaService,
  { organizationId, facilityId }: { organizationId: string; facilityId: string },
  adminId: string,
): Promise<void> {
  if (await prisma.building.count({ where: { facilityId } })) return;

  const types = await Promise.all(
    ['Single room', 'Shared room'].map((name) =>
      prisma.roomType.upsert({
        where: { organizationId_name: { organizationId, name } },
        create: { organizationId, name },
        update: {},
      }),
    ),
  );
  const building = await prisma.building.create({
    data: { organizationId, facilityId, code: 'MAIN', name: 'Main House' },
  });
  for (const { name, level, rooms } of FLOORS) {
    const floor = await prisma.floor.create({ data: { buildingId: building.id, name, level } });
    for (const [index, number] of rooms.entries()) {
      const shared = index > 0;
      await prisma.room.create({
        data: {
          organizationId,
          facilityId,
          floorId: floor.id,
          roomTypeId: types[shared ? 1 : 0]!.id,
          number,
          features: level === 0 ? ['WHEELCHAIR_ACCESS', 'NURSE_CALL'] : ['NURSE_CALL'],
          cleaningStatus: number === '202' ? 'NEEDS_CLEANING' : 'CLEAN',
          beds: {
            create: (shared ? ['A', 'B'] : ['A']).map((label) => ({
              label,
              ...(number === '103' && label === 'B'
                ? { condition: 'MAINTENANCE' as const, conditionNote: 'Rail repair (fictional)' }
                : {}),
            })),
          },
        },
      });
    }
  }

  const resident = await prisma.resident.findUnique({
    where: { organizationId_reference: { organizationId, reference: 'RES-DEMO-001' } },
  });
  const bed = await prisma.bed.findFirst({
    where: { label: 'A', room: { facilityId, number: '101' } },
  });
  if (resident?.status === 'ACTIVE' && bed) {
    await prisma.bedAllocation.create({
      data: {
        residentId: resident.id,
        bedId: bed.id,
        startsOn: new Date('2026-01-15T00:00:00Z'),
        createdById: adminId,
      },
    });
  }
}
