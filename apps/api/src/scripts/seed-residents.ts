/**
 * Fictional residents, an enquiry, an application, departments and services for the demonstration
 * facility. Creates what is missing and never overwrites what someone has since changed.
 */
import type { PrismaService } from '../infrastructure/database/prisma.service.js';
import { seedCare } from './seed-care.js';
import { seedClinical } from './seed-clinical.js';
import { seedMedication } from './seed-medication.js';
import { seedRooms } from './seed-rooms.js';

interface Place {
  organizationId: string;
  facilityId: string;
  branchId: string;
}

const day = (value: string) => new Date(`${value}T00:00:00Z`);

const RESIDENTS = [
  {
    reference: 'RES-DEMO-003',
    firstName: 'Anoma',
    lastName: 'Jayasinghe (fictional)',
    dateOfBirth: day('1940-07-21'),
    gender: 'FEMALE' as const,
    assigned: false,
  },
  {
    reference: 'RES-DEMO-001',
    firstName: 'Kamala',
    lastName: 'Perera (fictional)',
    dateOfBirth: day('1938-04-12'),
    gender: 'FEMALE' as const,
    mobilityNeeds: 'Walks with a frame (fictional)',
    dietaryRequirements: 'Soft food (fictional)',
    assigned: true,
  },
  {
    reference: 'RES-DEMO-002',
    firstName: 'Sunil',
    lastName: 'Fernando (fictional)',
    dateOfBirth: day('1944-11-02'),
    gender: 'MALE' as const,
    assigned: false,
  },
];

export async function seedResidents(
  prisma: PrismaService,
  place: Place,
  users: {
    caregiverId: string;
    adminId: string;
    managerId: string;
    nurseId: string;
    doctorId: string;
    physiotherapistId: string;
    pharmacistId: string;
  },
): Promise<void> {
  const { organizationId, facilityId, branchId } = place;
  const ownership = { organizationId, facilityId };

  await prisma.department.upsert({
    where: { facilityId_code: { facilityId, code: 'CARE' } },
    create: { ...ownership, code: 'CARE', name: 'Care and nursing' },
    update: {},
  });
  await prisma.facilityService.upsert({
    where: { facilityId_name: { facilityId, name: 'Daily personal care' } },
    create: { ...ownership, name: 'Daily personal care', category: 'PERSONAL_CARE' },
    update: {},
  });

  for (const { assigned, ...data } of RESIDENTS) {
    const key = { organizationId_reference: { organizationId, reference: data.reference } };
    if (await prisma.resident.findUnique({ where: key })) continue;
    await prisma.resident.create({
      data: {
        ...data,
        ...ownership,
        branchId,
        status: 'ACTIVE',
        admittedOn: day('2026-01-15'),
        contacts: {
          create: {
            name: 'Family Contact (fictional)',
            relationship: 'Daughter',
            phone: '+94 11 000 0000',
            isEmergency: true,
          },
        },
        consents: {
          create: {
            type: 'CARE',
            decision: 'GRANTED',
            givenBy: `${data.firstName} ${data.lastName}`,
            effectiveOn: day('2026-01-15'),
            recordedById: users.adminId,
          },
        },
        statusHistory: {
          create: {
            toStatus: 'ACTIVE',
            reason: 'Demonstration record',
            effectiveOn: day('2026-01-15'),
            changedById: users.adminId,
          },
        },
        assignments: assigned
          ? {
              create: {
                userId: users.caregiverId,
                careRole: 'PRIMARY_CAREGIVER',
                assignedById: users.adminId,
              },
            }
          : undefined,
      },
    });
  }

  await seedRooms(prisma, place, users.adminId);
  await seedCare(prisma, organizationId, users);
  await seedClinical(prisma, organizationId, users);
  await seedMedication(prisma, place, users);

  const reference = 'ENQ-DEMO-001';
  await prisma.admissionEnquiry.upsert({
    where: { organizationId_reference: { organizationId, reference } },
    create: {
      ...ownership,
      branchId,
      reference,
      prospectiveName: 'Nanda Silva (fictional)',
      contactName: 'Enquiring Relative (fictional)',
      contactPhone: '+94 11 000 0001',
      createdById: users.adminId,
    },
    update: {},
  });
}
