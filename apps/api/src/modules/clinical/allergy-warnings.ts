/** The short allergy statement shown wherever care or medication is about to be given. */
import type { AllergyWarning } from '@carenest/types';
import type { Prisma } from '../../generated/prisma/client.js';

export async function allergyWarnings(
  db: Prisma.TransactionClient,
  residentIds: string[],
): Promise<(residentId: string) => AllergyWarning> {
  const active = await db.allergy.findMany({
    where: { residentId: { in: residentIds }, status: 'ACTIVE' },
    orderBy: [{ severity: 'desc' }, { substance: 'asc' }],
  });
  // The newest entry per resident says whether "no known allergies" still holds.
  const latest = await db.allergyEvent.findMany({
    where: { residentId: { in: residentIds } },
    distinct: ['residentId'],
    orderBy: [{ residentId: 'asc' }, { createdAt: 'desc' }],
    select: { residentId: true, kind: true },
  });
  return (residentId) => {
    const items = active
      .filter((row) => row.residentId === residentId)
      .map(({ substance, severity, category }) => ({ substance, severity, category }));
    const confirmed = latest.some(
      (event) => event.residentId === residentId && event.kind === 'NO_KNOWN_ALLERGIES',
    );
    return {
      state: items.length > 0 ? 'RECORDED' : confirmed ? 'NONE_KNOWN' : 'NOT_RECORDED',
      items,
    };
  };
}
