/** Small helpers shared by the resident, admission and document services. */
import { ConflictException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { OCCUPYING } from './access.js';

/** A calendar date (`YYYY-MM-DD`) as stored in a `date` column, and back. */
export const toDate = (value: string) => new Date(`${value}T00:00:00Z`);
export const fromDate = (value: Date) => value.toISOString().slice(0, 10);

/** `RES-2026-0001`. The counter row is locked by the update, so numbers are never repeated. */
export async function nextReference(
  tx: Prisma.TransactionClient,
  organizationId: string,
  kind:
    | 'RES'
    | 'ENQ'
    | 'ADM'
    | 'INC'
    | 'EMP'
    | 'VIS'
    | 'TRP'
    | 'PR'
    | 'PO'
    | 'GRN'
    | 'SR'
    | 'MR'
    | 'WO'
    | 'INV'
    | 'CN'
    | 'SUB'
    | 'RCT'
    | 'EXP',
  now = new Date(),
): Promise<string> {
  const year = now.getUTCFullYear();
  const key = { organizationId_kind_year: { organizationId, kind, year } };
  const counter = await tx.referenceCounter.upsert({
    where: key,
    create: { organizationId, kind, year, value: 1 },
    update: { value: { increment: 1 } },
  });
  return `${kind}-${year}-${String(counter.value).padStart(4, '0')}`;
}

/** Refuses to take a place at a full facility. Call inside the transaction that takes it. */
export async function assertFreePlace(
  tx: Prisma.TransactionClient,
  facilityId: string,
): Promise<void> {
  // Serializes arrivals so two requests cannot both take the last place.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`carenest.capacity.${facilityId}`}))`;
  const facility = await tx.facility.findUniqueOrThrow({ where: { id: facilityId } });
  if (facility.capacity === null) return;
  const occupied = await tx.resident.count({
    where: { facilityId, status: { in: [...OCCUPYING] } },
  });
  if (occupied >= facility.capacity) {
    throw new ConflictException({
      code: 'FACILITY_FULL',
      message: `${facility.name} is at its capacity of ${facility.capacity}.`,
    });
  }
}

/** Display names for the user IDs stored on history records. */
export async function namesOf(
  db: Prisma.TransactionClient,
  ids: Iterable<string>,
): Promise<(id: string) => string> {
  const users = await db.user.findMany({
    where: { id: { in: [...new Set(ids)] } },
    select: { id: true, firstName: true, lastName: true },
  });
  const names = new Map(users.map((user) => [user.id, `${user.firstName} ${user.lastName}`]));
  return (id) => names.get(id) ?? 'Unknown';
}

export const ref = (row: { id: string; name: string } | null) =>
  row ? { id: row.id, name: row.name } : null;
