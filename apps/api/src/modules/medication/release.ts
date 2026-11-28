/** Stops medication that no longer applies. Used inside the residency change transaction. */
import type { Prisma } from '../../generated/prisma/client.js';

/**
 * A residency that ends discontinues every current prescription. Any change of facility or ending
 * cancels waiting supply requests; prescriptions follow a resident who moves, and stock does not.
 */
export async function releaseMedication(
  tx: Prisma.TransactionClient,
  { residentId, ended, actorId }: { residentId: string; ended: boolean; actorId: string },
): Promise<void> {
  const reason = ended ? 'The residency ended.' : 'The resident moved to another facility.';
  await tx.dispenseRequest.updateMany({
    where: { prescription: { residentId }, status: 'OPEN' },
    data: { status: 'CANCELLED', closedAt: new Date(), closedById: actorId, closeReason: reason },
  });
  if (!ended) return;
  const current = await tx.prescription.findMany({
    where: { residentId, status: { in: ['ACTIVE', 'ON_HOLD'] } },
    select: { id: true },
  });
  for (const { id } of current) {
    await tx.prescription.update({
      where: { id },
      data: {
        status: 'DISCONTINUED',
        statusReason: reason,
        endedAt: new Date(),
        openQuery: null,
        version: { increment: 1 },
      },
    });
    await tx.prescriptionEvent.create({
      data: { prescriptionId: id, kind: 'DISCONTINUED', note: reason, userId: actorId },
    });
  }
}
