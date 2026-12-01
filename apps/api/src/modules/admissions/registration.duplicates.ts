import type { DuplicateMatch } from '@carenest/types';
import type { Prisma } from '../../generated/prisma/client.js';
import { fromDate } from '../residents/records.js';

type Subject = {
  id: string;
  organizationId: string;
  residentId: string | null;
  firstName: string;
  lastName: string;
  dateOfBirth: Date | null;
  nationalId: string | null;
};
export type Found = DuplicateMatch & { facilityId: string; branchId: string | null };

/**
 * Records of the same organization with the same identity number, or the same name and date of
 * birth. A name alone is not a match, and nothing is ever merged.
 */
export async function findDuplicates(db: Prisma.TransactionClient, row: Subject): Promise<Found[]> {
  const same = (value: string) => ({ equals: value, mode: 'insensitive' as const });
  const or = [
    ...(row.nationalId ? [{ nationalId: same(row.nationalId) }] : []),
    ...(row.dateOfBirth
      ? [
          {
            firstName: same(row.firstName),
            lastName: same(row.lastName),
            dateOfBirth: row.dateOfBirth,
          },
        ]
      : []),
  ];
  if (!or.length) return [];
  const residents = await db.resident.findMany({
    where: {
      organizationId: row.organizationId,
      OR: or,
      ...(row.residentId ? { id: { not: row.residentId } } : {}),
    },
    take: 20,
  });
  const applications = await db.admissionApplication.findMany({
    where: {
      organizationId: row.organizationId,
      OR: or,
      id: { not: row.id },
      // An application with a resident is already represented by that record.
      residentId: null,
      status: { in: ['DRAFT', 'SUBMITTED', 'ASSESSED'] },
    },
    take: 20,
  });
  const match =
    (kind: DuplicateMatch['kind']) =>
    (item: (typeof residents)[number] | (typeof applications)[number]): Found => ({
      kind,
      reference: item.reference,
      name: `${item.firstName} ${item.lastName}`,
      dateOfBirth: item.dateOfBirth && fromDate(item.dateOfBirth),
      status: item.status,
      facilityId: item.facilityId,
      branchId: item.branchId,
      matchedOn: [
        row.nationalId && item.nationalId?.toLowerCase() === row.nationalId.toLowerCase()
          ? 'Identity number'
          : null,
        row.dateOfBirth &&
        item.dateOfBirth?.getTime() === row.dateOfBirth.getTime() &&
        item.lastName.toLowerCase() === row.lastName.toLowerCase()
          ? 'Name and date of birth'
          : null,
      ].filter((value): value is string => !!value),
    });
  return [...residents.map(match('RESIDENT')), ...applications.map(match('APPLICATION'))];
}
