import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';

export const GRACE_DAYS = 30;
const DAY = 86_400_000;

export type Expiry = 'NONE' | 'GRACE' | 'LAPSED';

/** `endsOn` is the last day covered. */
export function expiryOf(endsOn: Date | null, now = new Date(), graceDays = GRACE_DAYS): Expiry {
  if (!endsOn) return 'NONE';
  const overdue = Math.floor((now.getTime() - endsOn.getTime()) / DAY);
  if (overdue < 1) return 'NONE';
  return overdue <= graceDays ? 'GRACE' : 'LAPSED';
}

export async function countUsage(tx: Prisma.TransactionClient, organizationId: string) {
  // One after the other: a transaction has a single connection.
  // An archived facility gives its place back.
  const facilities = await tx.facility.count({ where: { organizationId, archivedAt: null } });
  const users = await tx.user.count({
    where: { status: 'ACTIVE', assignments: { some: { organizationId, testing: false } } },
  });
  const residents = await tx.resident.count({
    where: {
      organizationId,
      status: { in: ['PENDING_ADMISSION', 'ACTIVE', 'TEMPORARILY_ABSENT', 'HOSPITALIZED'] },
    },
  });
  return { facilities, users, residents };
}

const refused = (message: string) => new ConflictException({ code: 'PLAN_LIMIT_REACHED', message });

/**
 * Subscription limits apply only when something new is added. Nothing here ever blocks sign-in or
 * access to existing records: continuity of care comes before billing.
 */
@Injectable()
export class SubscriptionLimits {
  /** Call inside the transaction that creates the record, before creating it. */
  async assertCanAdd(
    tx: Prisma.TransactionClient,
    organizationId: string,
    kind: 'facilities' | 'users' | 'residents',
  ): Promise<void> {
    // Serializes additions for one organization so two requests cannot both take the last place.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`carenest.limits.${organizationId}`}))`;
    const current = await tx.organizationSubscription.findFirst({
      where: { organizationId, supersededAt: null, status: { not: 'CANCELLED' } },
      include: { plan: true },
    });
    if (!current) return;

    if (kind === 'facilities' && expiryOf(current.endsOn) === 'LAPSED') {
      throw refused(
        'The subscription has lapsed. Existing records remain available; renew it to add facilities.',
      );
    }
    const { maxFacilities, maxUsers, maxResidents } = current.plan;
    const limit = { facilities: maxFacilities, users: maxUsers, residents: maxResidents }[kind];
    if (limit === null) return;
    const usage = await countUsage(tx, organizationId);
    if (usage[kind] >= limit) {
      const noun = kind === 'users' ? 'active accounts' : kind;
      throw refused(`The ${current.plan.name} plan allows ${limit} ${noun}.`);
    }
  }
}
