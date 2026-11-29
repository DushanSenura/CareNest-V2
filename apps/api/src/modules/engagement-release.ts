/**
 * Withdraws a resident from activities, visits and trips that no longer apply. Used inside the
 * residency change transaction.
 */
import type { Prisma } from '../generated/prisma/client.js';
import { toDate } from './residents/records.js';

export async function releaseEngagement(
  tx: Prisma.TransactionClient,
  {
    residentId,
    on,
    ended,
    actorId,
  }: { residentId: string; on: string; ended: boolean; actorId: string },
): Promise<void> {
  const reason = ended ? 'The residency ended.' : 'The resident moved to another facility.';
  const from = { gte: toDate(on) };
  await tx.activityParticipant.updateMany({
    where: { residentId, status: 'ENROLLED', activity: { status: 'PLANNED', activityDate: from } },
    data: { status: 'WITHDRAWN', feedback: reason, recordedById: actorId },
  });
  await tx.visit.updateMany({
    where: { residentId, status: { in: ['REQUESTED', 'APPROVED'] }, visitDate: from },
    data: { status: 'CANCELLED', decisionNote: reason, version: { increment: 1 } },
  });
  const trips = await tx.trip.findMany({
    where: {
      residentId,
      status: { in: ['REQUESTED', 'APPROVED', 'SCHEDULED', 'ASSIGNED'] },
      tripDate: from,
    },
    select: { id: true },
  });
  for (const { id } of trips) {
    await tx.trip.update({
      where: { id },
      data: { status: 'CANCELLED', outcome: reason, version: { increment: 1 } },
    });
    await tx.tripEvent.create({
      data: { tripId: id, status: 'CANCELLED', note: reason, userId: actorId },
    });
  }
}
