/** Closes care that no longer applies. Used inside the transaction that changes the residency. */
import type { Prisma } from '../../generated/prisma/client.js';
import { toDate } from '../residents/records.js';

/**
 * A residency that ends completes the plan in force, drops a plan still being prepared back to
 * nothing and cancels open tasks. A move to another facility only cancels the tasks.
 */
export async function releaseCare(
  tx: Prisma.TransactionClient,
  { residentId, on, ended }: { residentId: string; on: string; ended: boolean },
): Promise<void> {
  if (ended) {
    await tx.carePlan.updateMany({
      where: { residentId, status: 'ACTIVE' },
      data: { status: 'COMPLETED', endedOn: toDate(on), version: { increment: 1 } },
    });
    await tx.carePlan.updateMany({
      where: { residentId, status: { in: ['DRAFT', 'PENDING_REVIEW'] } },
      data: { status: 'COMPLETED', endedOn: toDate(on), version: { increment: 1 } },
    });
  }
  await tx.careTask.updateMany({
    where: { residentId, status: { in: ['OPEN', 'IN_PROGRESS'] } },
    data: {
      status: 'CANCELLED',
      outcomeNote: ended ? 'The residency ended.' : 'The resident moved to another facility.',
      version: { increment: 1 },
    },
  });
}
