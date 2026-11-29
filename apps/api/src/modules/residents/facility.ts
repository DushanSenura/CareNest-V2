/** Choosing a facility within the caller's reach, and locking decisions about it. */
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Principal } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { todayIn } from '../accommodation/state.js';

export interface OwnFacility {
  id: string;
  organizationId: string;
  name: string;
  timezone: string;
  /** The date at the facility now. */
  today: string;
}

export function organizationOf(actor: Principal): string {
  const { organizationId } = actor.scope;
  if (!organizationId) {
    throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Choose an organization role.' });
  }
  return organizationId;
}

/** Facilities of the role in use. */
export async function ownFacilities(
  db: Prisma.TransactionClient,
  actor: Principal,
): Promise<OwnFacility[]> {
  const { facilityId } = actor.scope;
  const rows = await db.facility.findMany({
    where: {
      organizationId: organizationOf(actor),
      status: 'ACTIVE',
      ...(facilityId ? { id: facilityId } : {}),
    },
    select: { id: true, organizationId: true, name: true, timezone: true },
    orderBy: { name: 'asc' },
  });
  return rows.map((row) => ({ ...row, today: todayIn(row.timezone) }));
}

/** A facility chosen by the client, or the caller's own. Anything out of reach does not exist. */
export async function ownFacility(
  db: Prisma.TransactionClient,
  actor: Principal,
  facilityId?: string | null,
): Promise<OwnFacility> {
  const reachable = await ownFacilities(db, actor);
  const found = facilityId
    ? reachable.find((row) => row.id === facilityId)
    : reachable.length === 1
      ? reachable[0]
      : undefined;
  if (!found) {
    throw new NotFoundException(facilityId ? 'Facility not found.' : 'Choose a facility.');
  }
  return found;
}

/** Serializes decisions about one thing until the transaction ends. */
export const lock = (tx: Prisma.TransactionClient, key: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`carenest.${key}`}))`;
