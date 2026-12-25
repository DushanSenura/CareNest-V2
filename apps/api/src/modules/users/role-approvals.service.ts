import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MANAGEABLE_ROLES, type Role } from '@carenest/permissions';
import type { RoleApprovalSummary } from '@carenest/types';
import type { DecideRoleApprovalInput, RoleApprovalQuery } from '@carenest/validation';
import { contains, Page, pageArgs } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma, RoleApproval } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { hasAuthority, mayDecide, summariseApprovals } from './approval-rules.js';
import { UsersService } from './users.service.js';

const alreadyDecided = () =>
  new ConflictException({
    code: 'ALREADY_DECIDED',
    message: 'This request has already been decided.',
  });

@Injectable()
export class RoleApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
  ) {}

  /** What the signed-in person asked for, and what they have the authority to decide. */
  private visibleTo(actor: Principal): Prisma.RoleApprovalWhereInput {
    const { organizationId, facilityId, branchId } = actor.scope;
    return {
      OR: [
        { requestedById: actor.userId },
        {
          roleKey: { in: [...MANAGEABLE_ROLES[actor.role]] },
          organizationId: organizationId ?? undefined,
          facilityId: facilityId ?? undefined,
          branchId: branchId ?? undefined,
        },
      ],
    };
  }

  async list(actor: Principal, query: RoleApprovalQuery) {
    const where: Prisma.RoleApprovalWhereInput = {
      AND: [
        this.visibleTo(actor),
        { status: query.status },
        query.search
          ? {
              OR: [
                { email: contains(query.search) },
                { firstName: contains(query.search) },
                { lastName: contains(query.search) },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.roleApproval.findMany({
        where,
        orderBy: [{ requestedAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.roleApproval.count({ where }),
    ]);
    return new Page(await summariseApprovals(this.prisma, actor, rows), total, query);
  }

  async decide(
    actor: Principal,
    id: string,
    input: DecideRoleApprovalInput,
    meta: RequestMeta,
  ): Promise<RoleApprovalSummary> {
    const row = await this.find(actor, id);
    if (row.status !== 'PENDING') throw alreadyDecided();
    if (row.requestedById === actor.userId || row.userId === actor.userId) {
      throw new ForbiddenException({
        code: 'SECOND_PERSON_REQUIRED',
        message: 'Someone other than the requester and the recipient must decide this.',
      });
    }
    if (!mayDecide(actor, row)) {
      throw new ForbiddenException({
        code: 'ROLE_NOT_ALLOWED',
        message: 'You cannot decide this request.',
      });
    }
    const decided = {
      decidedById: actor.userId,
      decidedAt: new Date(),
      decisionNote: input.note ?? null,
    };
    if (input.decision === 'REJECT') {
      await this.prisma.$transaction(async (tx) => {
        await this.close(tx, id, { ...decided, status: 'REJECTED' });
        await this.record(actor, 'account.role_approval_rejected', row, meta, tx);
      });
    } else {
      // A request outlives the authority of whoever made it only if they still hold it.
      const standing = await hasAuthority(
        this.prisma,
        { id: row.requestedById },
        row.roleKey as Role,
        row,
      );
      if (!standing) {
        throw new ConflictException({
          code: 'REQUESTER_NOT_AUTHORISED',
          message: 'The person who asked may no longer grant this role. Reject the request.',
        });
      }
      await this.users.applyApproved(
        actor,
        row,
        (tx) => this.close(tx, id, { ...decided, status: 'APPROVED' }),
        meta,
      );
    }
    return this.summary(actor, id);
  }

  async cancel(actor: Principal, id: string, meta: RequestMeta): Promise<RoleApprovalSummary> {
    const row = await this.find(actor, id);
    if (row.requestedById !== actor.userId) {
      throw new ForbiddenException({
        code: 'NOT_YOUR_REQUEST',
        message: 'Only the person who asked can withdraw it.',
      });
    }
    await this.prisma.$transaction(async (tx) => {
      await this.close(tx, id, { status: 'CANCELLED' });
      await this.record(actor, 'account.role_approval_cancelled', row, meta, tx);
    });
    return this.summary(actor, id);
  }

  /** Moves a pending request on. Only one decision can ever win. */
  private async close(
    tx: Prisma.TransactionClient,
    id: string,
    data: Prisma.RoleApprovalUpdateManyMutationInput,
  ): Promise<void> {
    const closed = await tx.roleApproval.updateMany({ where: { id, status: 'PENDING' }, data });
    if (closed.count !== 1) throw alreadyDecided();
  }

  private async find(actor: Principal, id: string): Promise<RoleApproval> {
    const row = await this.prisma.roleApproval.findFirst({
      where: { AND: [{ id }, this.visibleTo(actor)] },
    });
    if (!row) throw new NotFoundException('Request not found.');
    return row;
  }

  private async summary(actor: Principal, id: string): Promise<RoleApprovalSummary> {
    const row = await this.find(actor, id);
    return (await summariseApprovals(this.prisma, actor, [row]))[0]!;
  }

  private record(
    actor: Principal,
    action: string,
    row: RoleApproval,
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
  ) {
    return this.audit.record(
      {
        category: 'SECURITY',
        action,
        resourceType: 'role_approval',
        resourceId: row.id,
        ...this.audit.actor(actor),
        organizationId: row.organizationId,
        facilityId: row.facilityId,
        severity: 'WARNING',
        metadata: { role: row.roleKey, requestedBy: row.requestedById },
      },
      meta,
      tx,
    );
  }
}
