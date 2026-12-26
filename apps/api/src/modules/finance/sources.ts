/**
 * Completed work a resident can be charged for. Only dates and references leave the source module:
 * why someone was seen or driven somewhere is not the finance officer's business.
 */
import type { BillableItem } from '@carenest/types';
import type { BILLABLE_SOURCES } from '@carenest/validation';
import type { Prisma } from '../../generated/prisma/client.js';
import { invalid } from '../hr/common.js';

type SourceType = (typeof BILLABLE_SOURCES)[number];

const day = (value: Date) => value.toISOString().slice(0, 10);

async function completed(
  db: Prisma.TransactionClient,
  residentId: string,
  ids?: Partial<Record<SourceType, string[]>>,
): Promise<BillableItem[]> {
  const only = (type: SourceType) => (ids ? { id: { in: ids[type] ?? [] } } : {});
  // One after the other: a transaction has a single connection.
  const trips = await db.trip.findMany({
    where: { residentId, status: 'COMPLETED', ...only('TRIP') },
    select: { id: true, reference: true, tripDate: true },
  });
  const sessions = await db.therapySession.findMany({
    where: { residentId, status: 'ATTENDED', ...only('THERAPY_SESSION') },
    select: { id: true, sessionDate: true },
  });
  const consultations = await db.consultation.findMany({
    where: { residentId, status: 'COMPLETED', ...only('CONSULTATION') },
    select: { id: true, startsAt: true },
  });
  return [
    ...trips.map((row) => ({
      sourceType: 'TRIP' as const,
      sourceId: row.id,
      date: day(row.tripDate),
      description: `Transport ${day(row.tripDate)} (${row.reference})`,
      category: 'TRANSPORT',
    })),
    ...sessions.map((row) => ({
      sourceType: 'THERAPY_SESSION' as const,
      sourceId: row.id,
      date: day(row.sessionDate),
      description: `Therapy session ${day(row.sessionDate)}`,
      category: 'THERAPY',
    })),
    ...consultations.map((row) => ({
      sourceType: 'CONSULTATION' as const,
      sourceId: row.id,
      date: day(row.startsAt),
      description: `Consultation ${day(row.startsAt)}`,
      category: 'CONSULTATION',
    })),
  ];
}

/** Completed work that is on no live invoice. */
export async function unbilled(
  db: Prisma.TransactionClient,
  residentId: string,
): Promise<BillableItem[]> {
  const items = await completed(db, residentId);
  const billed = await db.invoiceSource.findMany({
    where: { releasedAt: null, sourceId: { in: items.map((item) => item.sourceId) } },
    select: { sourceType: true, sourceId: true },
  });
  const taken = new Set(billed.map((row) => `${row.sourceType} ${row.sourceId}`));
  return items
    .filter((item) => !taken.has(`${item.sourceType} ${item.sourceId}`))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Each record must be completed, the resident's own, and billed nowhere else. */
export async function assertSources(
  db: Prisma.TransactionClient,
  residentId: string,
  sources: { sourceType: SourceType; sourceId: string }[],
) {
  if (sources.length === 0) return;
  const keys = sources.map((s) => `${s.sourceType} ${s.sourceId}`);
  if (new Set(keys).size !== keys.length) {
    throw invalid('lines', 'A record can be charged only once.');
  }
  const ids: Partial<Record<SourceType, string[]>> = {};
  for (const source of sources) (ids[source.sourceType] ??= []).push(source.sourceId);
  const available = new Set(
    (await completed(db, residentId, ids)).map((item) => `${item.sourceType} ${item.sourceId}`),
  );
  const billed = await db.invoiceSource.count({
    where: { releasedAt: null, OR: sources },
  });
  if (billed || keys.some((key) => !available.has(key))) {
    throw invalid('lines', 'A chosen record is already billed or is not this resident’s.');
  }
}
