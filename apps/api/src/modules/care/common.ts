/** Access, naming and auditing shared by the care services. */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Named } from '@carenest/types';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { type AuditCategory, AuditService } from '../audit-logs/audit.service.js';
import { ENDED, residentScope } from '../residents/access.js';
import { nowIn } from './schedule.js';

export const rule = (code: string, message: string) => new ConflictException({ code, message });

export const residentName = (row: { id: string; firstName: string; lastName: string }): Named => ({
  id: row.id,
  name: `${row.firstName} ${row.lastName}`,
});

export const named = { select: { id: true, firstName: true, lastName: true } } as const;

export interface CareSubject {
  id: string;
  organizationId: string;
  facilityId: string;
  branchId: string | null;
  timezone: string;
}

@Injectable()
export class CareAccess {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Care information belongs to people who may open resident records. */
  assertProfiles(actor: Principal): void {
    if (!actor.permissions.has('residents.read')) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Resident access is required.' });
    }
  }

  /** Residents whose care the caller may see: their place, and for caregivers their assignments. */
  residents(actor: Principal): Prisma.ResidentWhereInput {
    return actor.permissions.has('residents.read') ? residentScope(actor) : { id: { in: [] } };
  }

  /** Today at the caller's facility. Organization-wide roles use UTC. */
  async todayFor(actor: Principal): Promise<string> {
    const { facilityId } = actor.scope;
    const facility = facilityId
      ? await this.prisma.facility.findUnique({
          where: { id: facilityId },
          select: { timezone: true },
        })
      : null;
    return nowIn(facility?.timezone ?? 'UTC').date;
  }

  async resident(
    actor: Principal,
    id: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<CareSubject & { status: string }> {
    const row = await db.resident.findFirst({
      where: { AND: [{ id }, this.residents(actor)] },
      include: { facility: { select: { timezone: true } } },
    });
    if (!row) throw new NotFoundException('Resident not found.');
    return { ...row, timezone: row.facility.timezone };
  }

  /** Someone whose care can still be planned or recorded. */
  async current(actor: Principal, id: string, db: Prisma.TransactionClient = this.prisma) {
    const row = await this.resident(actor, id, db);
    if ((ENDED as readonly string[]).includes(row.status)) {
      throw rule('RESIDENCY_ENDED', 'This residency has ended, so the record is read-only.');
    }
    return row;
  }

  record(
    actor: Principal,
    action: string,
    resourceType: string,
    resourceId: string,
    place: { organizationId: string; facilityId: string },
    meta: RequestMeta,
    tx?: Prisma.TransactionClient,
    // Identifiers and states only: never what was observed or written.
    metadata?: Record<string, string | null>,
    category: AuditCategory = 'RESIDENT',
  ) {
    return this.audit.record(
      {
        category,
        action,
        resourceType,
        resourceId,
        organizationId: place.organizationId,
        facilityId: place.facilityId,
        ...this.audit.actor(actor),
        metadata,
      },
      meta,
      tx,
    );
  }
}
