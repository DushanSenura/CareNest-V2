/** Reach, ownership and auditing shared by the workforce services. */
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Named } from '@carenest/types';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { type AuditCategory, AuditService } from '../audit-logs/audit.service.js';

export const invalid = (path: string, message: string) =>
  new BadRequestException({ code: 'VALIDATION_FAILED', message, details: [{ path, message }] });

export const person = { select: { id: true, firstName: true, lastName: true } } as const;

/** An employee is referred to by their employee record ID and their name. */
export const employeeName = (row: {
  id: string;
  user: { firstName: string; lastName: string };
}): Named => ({ id: row.id, name: `${row.user.firstName} ${row.user.lastName}` });

export const withName = { include: { user: person } } as const;

const NOTHING = { id: { in: [] as string[] } };

@Injectable()
export class HrAccess {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  organization(actor: Principal): string {
    const { organizationId } = actor.scope;
    if (!organizationId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Choose an organization role.' });
    }
    return organizationId;
  }

  /** Employees of the organization, facility and branch of the role in use. */
  scope(actor: Principal): Prisma.EmployeeWhereInput {
    const { organizationId, facilityId, branchId } = actor.scope;
    if (!organizationId) return NOTHING;
    return {
      organizationId,
      ...(facilityId ? { facilityId } : {}),
      ...(branchId ? { branchId } : {}),
    };
  }

  async employee(actor: Principal, id: string, db: Prisma.TransactionClient = this.prisma) {
    const row = await db.employee.findFirst({
      where: { AND: [{ id }, this.scope(actor)] },
      include: { user: person },
    });
    if (!row) throw new NotFoundException('Employee not found.');
    return row;
  }

  /** The caller's own employee record, whichever place they are working from. */
  own(actor: Principal, db: Prisma.TransactionClient = this.prisma) {
    return db.employee.findFirst({
      where: { userId: actor.userId, organizationId: actor.scope.organizationId ?? undefined },
      include: { user: person },
    });
  }

  async requireOwn(actor: Principal, db: Prisma.TransactionClient = this.prisma) {
    const row = actor.scope.organizationId ? await this.own(actor, db) : null;
    if (!row) {
      throw new NotFoundException('No employee record exists for your account.');
    }
    return row;
  }

  /** Nobody decides about their own employment, pay or time. */
  assertNotSelf(actor: Principal, employee: { userId: string }) {
    if (employee.userId === actor.userId) {
      throw new ForbiddenException({
        code: 'OWN_RECORD',
        message: 'Someone else must make this change to your own record.',
      });
    }
  }

  /** Identifiers and states only: never salaries, assessments or personal details. */
  record(
    actor: Principal,
    action: string,
    resourceType: string,
    resourceId: string,
    place: { organizationId: string; facilityId?: string | null },
    meta: RequestMeta,
    tx?: Prisma.TransactionClient,
    category: AuditCategory = 'WORKFORCE',
    metadata?: Record<string, string>,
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
