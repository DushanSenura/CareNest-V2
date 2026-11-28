/** Closes clinical work that no longer applies. Used inside the residency change transaction. */
import type { Prisma } from '../../generated/prisma/client.js';
import { toDate } from '../residents/records.js';

/**
 * A residency that ends cancels open laboratory requests and discontinues rehabilitation. A move to
 * another facility cancels the therapy sessions booked with the old facility's staff. Clinical
 * records themselves are never changed.
 */
export async function releaseClinical(
  tx: Prisma.TransactionClient,
  { residentId, on, ended }: { residentId: string; on: string; ended: boolean },
): Promise<void> {
  const reason = ended ? 'The residency ended.' : 'The resident moved to another facility.';
  await tx.therapySession.updateMany({
    where: { residentId, status: 'SCHEDULED', sessionDate: { gte: toDate(on) } },
    data: { status: 'CANCELLED', notes: reason, version: { increment: 1 } },
  });
  if (!ended) return;
  await tx.rehabPlan.updateMany({
    where: { residentId, status: { in: ['DRAFT', 'ACTIVE'] } },
    data: {
      status: 'DISCONTINUED',
      endedAt: new Date(),
      closingNote: reason,
      version: { increment: 1 },
    },
  });
  await tx.labRequest.updateMany({
    where: { residentId, status: { in: ['REQUESTED', 'SAMPLE_COLLECTED'] } },
    data: { status: 'CANCELLED', cancelReason: reason, version: { increment: 1 } },
  });
}
