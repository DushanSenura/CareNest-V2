import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { ContextOptions } from '@carenest/types';
import type { SwitchContextInput } from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { assignmentSelect, isTenantOpen, usable } from '../users/assignment.js';

/** One refusal for unknown, foreign and unavailable choices. */
const unavailable = () =>
  new ForbiddenException({
    code: 'CONTEXT_NOT_AVAILABLE',
    message: 'That role, facility or branch is not available to you.',
  });

/** Which of their own roles a user is acting in, and where. */
@Injectable()
export class ContextService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Facilities and branches the active role may narrow to, regardless of the current choice. */
  async options(principal: Principal): Promise<ContextOptions> {
    const assignment = await this.own(principal, principal.assignmentId);
    const { organizationId, facilityId, branchId } = assignment;
    if (!organizationId || branchId) return { facilities: [] };
    const facilities = await this.prisma.facility.findMany({
      where: { organizationId, id: facilityId ?? undefined, status: 'ACTIVE' },
      orderBy: { name: 'asc' },
      take: 100,
      select: {
        id: true,
        name: true,
        branches: {
          where: { status: 'ACTIVE' },
          orderBy: { name: 'asc' },
          select: { id: true, name: true },
        },
      },
    });
    return { facilities };
  }

  async switch(principal: Principal, input: SwitchContextInput, meta: RequestMeta): Promise<void> {
    const assignment = await this.own(principal, input.assignmentId);
    const facilityId = input.facilityId ?? null;
    const branchId = input.branchId ?? null;

    if (branchId && !facilityId) throw unavailable();
    if (facilityId) {
      const { organizationId } = assignment;
      if (!organizationId || assignment.branchId) throw unavailable();
      if (assignment.facilityId && assignment.facilityId !== facilityId) throw unavailable();
      const place = { organizationId, status: 'ACTIVE' as const };
      const found = branchId
        ? await this.prisma.branch.findFirst({
            where: { ...place, id: branchId, facilityId, facility: { status: 'ACTIVE' } },
          })
        : await this.prisma.facility.findFirst({ where: { ...place, id: facilityId } });
      if (!found) throw unavailable();
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.userSession.updateMany({
        where: { id: principal.sessionId, userId: principal.userId, revokedAt: null },
        data: {
          assignmentId: assignment.id,
          contextFacilityId: facilityId,
          contextBranchId: branchId,
        },
      });
      await this.audit.record(
        {
          category: 'SECURITY',
          action: 'session.context_changed',
          resourceType: 'session',
          resourceId: principal.sessionId,
          actorId: principal.userId,
          actorRole: assignment.roleKey,
          organizationId: assignment.organizationId,
          facilityId: facilityId ?? assignment.facilityId,
          metadata: { fromRole: principal.role, toRole: assignment.roleKey },
        },
        meta,
        tx,
      );
    });
  }

  /** Only the caller's own, currently usable assignments. */
  private async own(principal: Principal, assignmentId: string) {
    const held = await this.prisma.userRole.findMany({
      where: { userId: principal.userId },
      select: assignmentSelect,
    });
    const assignment = usable(held, this.env.ROLE_TESTING_ENABLED).find(
      (row) => row.id === assignmentId,
    );
    if (!assignment || !isTenantOpen(assignment)) throw unavailable();
    return assignment;
  }
}
