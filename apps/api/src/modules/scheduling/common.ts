/** Reach and staff eligibility shared by the scheduling services. */
import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Principal } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

export const person = { select: { id: true, firstName: true, lastName: true } } as const;

@Injectable()
export class ScheduleAccess {
  constructor(private readonly prisma: PrismaService) {}

  organization(actor: Principal): string {
    const { organizationId } = actor.scope;
    if (!organizationId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Choose an organization role.' });
    }
    return organizationId;
  }

  /** The organization and facility of the role in use. */
  place(actor: Principal) {
    const { facilityId } = actor.scope;
    return { organizationId: this.organization(actor), ...(facilityId ? { facilityId } : {}) };
  }

  /** Active staff who can work at a facility (any facility of the organization when null). */
  staff(organizationId: string, facilityId: string | null): Prisma.UserWhereInput {
    return {
      status: 'ACTIVE',
      assignments: {
        some: {
          organizationId,
          roleKey: { not: 'GUEST' },
          ...(facilityId ? { OR: [{ facilityId: null }, { facilityId }] } : {}),
        },
      },
    };
  }

  async areStaff(
    db: Prisma.TransactionClient,
    organizationId: string,
    facilityId: string,
    userIds: string[],
  ): Promise<boolean> {
    const found = await db.user.count({
      where: { AND: [{ id: { in: userIds } }, this.staff(organizationId, facilityId)] },
    });
    return found === new Set(userIds).size;
  }

  /** Serializes decisions about one person or resident until the transaction ends. */
  lock(tx: Prisma.TransactionClient, key: string) {
    return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`carenest.${key}`}))`;
  }
}
