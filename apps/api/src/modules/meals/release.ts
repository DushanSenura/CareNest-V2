/** Stops meals that no longer apply. Used inside the residency change transaction. */
import type { Prisma } from '../../generated/prisma/client.js';
import { toDate } from '../residents/records.js';

/**
 * A change of facility or an ending cancels meals not yet served. An ending also closes diet plans;
 * a plan follows a resident who moves.
 */
export async function releaseMeals(
  tx: Prisma.TransactionClient,
  { residentId, on, ended }: { residentId: string; on: string; ended: boolean },
): Promise<void> {
  const reason = ended ? 'The residency ended.' : 'The resident moved to another facility.';
  await tx.mealOrder.updateMany({
    where: { residentId, status: { in: ['ORDERED', 'PREPARED'] }, mealDate: { gte: toDate(on) } },
    data: { status: 'CANCELLED', note: reason, version: { increment: 1 } },
  });
  if (!ended) return;
  await tx.dietPlan.updateMany({
    where: { residentId, status: { in: ['DRAFT', 'ACTIVE'] } },
    data: { status: 'ENDED', endedAt: new Date(), endNote: reason, version: { increment: 1 } },
  });
}
