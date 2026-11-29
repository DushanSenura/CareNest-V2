/**
 * Periodic reviews of who holds which role. A review is a snapshot; each line is decided once, by
 * someone other than its subject, and removing access takes effect immediately.
 */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { canManageRole, isRole, MANAGEABLE_ROLES, ROLE_DETAILS } from '@carenest/permissions';
import type { AccessReviewDetail, AccessReviewEntry } from '@carenest/types';
import type {
  AccessDecisionInput,
  CreateAccessReviewInput,
  PaginationQuery,
} from '@carenest/validation';
import { contains, Page, pageArgs } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { SessionService } from '../auth/session.service.js';
import { rule } from '../care/common.js';
import { lock } from '../residents/facility.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';

const counted = {
  items: { select: { decision: true } },
} satisfies Prisma.AccessReviewInclude;

const roleName = (key: string) => (isRole(key) ? ROLE_DETAILS[key].label : key);

@Injectable()
export class AccessReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
  ) {}

  /** A review covers a whole organization, or the platform's own accounts. */
  private scope(actor: Principal): { organizationId: string | null } {
    const { organizationId, facilityId, branchId } = actor.scope;
    if (facilityId || branchId) {
      throw new ForbiddenException({
        code: 'ORGANIZATION_WIDE_ONLY',
        message: 'Access reviews are run by an organization-wide administrator.',
      });
    }
    return { organizationId };
  }

  private record(
    actor: Principal,
    action: string,
    resourceId: string,
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
    critical = false,
    metadata?: Record<string, string>,
  ) {
    return this.audit.record(
      {
        category: 'SECURITY',
        action,
        resourceType: 'access_review',
        resourceId,
        severity: critical ? 'CRITICAL' : 'INFO',
        ...this.audit.actor(actor),
        organizationId: actor.scope.organizationId,
        metadata,
      },
      meta,
      tx,
    );
  }

  private async entries(
    rows: Prisma.AccessReviewGetPayload<{ include: typeof counted }>[],
  ): Promise<AccessReviewEntry[]> {
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.createdById),
    );
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      dueOn: fromDate(row.dueOn),
      status: row.status,
      createdBy: names(row.createdById),
      createdAt: row.createdAt.toISOString(),
      total: row.items.length,
      pending: row.items.filter((item) => item.decision === 'PENDING').length,
      revoked: row.items.filter((item) => item.decision === 'REVOKE').length,
    }));
  }

  async list(actor: Principal, query: PaginationQuery) {
    const where: Prisma.AccessReviewWhereInput = {
      ...this.scope(actor),
      ...(query.search ? { title: contains(query.search) } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.accessReview.findMany({
        where,
        include: counted,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.accessReview.count({ where }),
    ]);
    return new Page(await this.entries(rows), total, query);
  }

  async detail(actor: Principal, id: string): Promise<AccessReviewDetail> {
    const row = await this.prisma.accessReview.findFirst({
      where: { id, ...this.scope(actor) },
      include: { items: { orderBy: [{ roleKey: 'asc' }, { id: 'asc' }] } },
    });
    if (!row) throw new NotFoundException('Access review not found.');
    const [entry] = await this.entries([row]);
    const users = await this.prisma.user.findMany({
      where: { id: { in: row.items.map((item) => item.userId) } },
      select: { id: true, email: true, firstName: true, lastName: true },
    });
    const people = new Map(users.map((user) => [user.id, user]));
    const deciders = await namesOf(
      this.prisma,
      row.items.flatMap((item) => (item.decidedById ? [item.decidedById] : [])),
    );
    return {
      ...entry!,
      items: row.items.map((item) => {
        const person = people.get(item.userId);
        return {
          id: item.id,
          userId: item.userId,
          name: person ? `${person.firstName} ${person.lastName}` : 'Unknown',
          email: person?.email ?? '',
          role: roleName(item.roleKey),
          place: item.place,
          lastLoginAt: item.lastLoginAt?.toISOString() ?? null,
          decision: item.decision,
          note: item.note,
          decidedBy: item.decidedById ? deciders(item.decidedById) : null,
          own: item.userId === actor.userId,
        };
      }),
    };
  }

  async create(actor: Principal, input: CreateAccessReviewInput, meta: RequestMeta) {
    const { organizationId } = this.scope(actor);
    if (input.dueOn < new Date().toISOString().slice(0, 10)) {
      throw rule('PAST_DUE_DATE', 'Choose a due date from today.');
    }
    return this.prisma.$transaction(async (tx) => {
      await lock(tx, `access_review.${organizationId ?? 'platform'}`);
      if (await tx.accessReview.findFirst({ where: { organizationId, status: 'OPEN' } })) {
        throw rule('REVIEW_OPEN', 'Finish the open review before starting another.');
      }
      const assignments = await tx.userRole.findMany({
        where: {
          organizationId,
          testing: false,
          roleKey: { in: [...MANAGEABLE_ROLES[actor.role]] },
          user: { status: 'ACTIVE' },
        },
        include: {
          user: { select: { lastLoginAt: true } },
          organization: { select: { name: true } },
          facility: { select: { name: true } },
          branch: { select: { name: true } },
        },
      });
      if (!assignments.length) throw rule('NOTHING_TO_REVIEW', 'There is no access to review.');
      const review = await tx.accessReview.create({
        data: {
          organizationId,
          title: input.title,
          dueOn: toDate(input.dueOn),
          createdById: actor.userId,
          items: {
            create: assignments.map((row) => ({
              userId: row.userId,
              assignmentId: row.id,
              roleKey: row.roleKey,
              place:
                [row.organization?.name, row.facility?.name, row.branch?.name]
                  .filter(Boolean)
                  .join(' / ')
                  .slice(0, 200) || 'Platform',
              lastLoginAt: row.user.lastLoginAt,
            })),
          },
        },
      });
      await this.record(actor, 'security.access_review_started', review.id, meta, tx);
      return { id: review.id };
    });
  }

  async decide(
    actor: Principal,
    id: string,
    itemId: string,
    input: AccessDecisionInput,
    meta: RequestMeta,
  ) {
    const scope = this.scope(actor);
    await this.prisma.$transaction(async (tx) => {
      const item = await tx.accessReviewItem.findFirst({
        where: { id: itemId, reviewId: id, review: scope },
        include: { review: true },
      });
      if (!item) throw new NotFoundException('Review line not found.');
      await lock(tx, `account.${item.userId}`);
      if (item.review.status !== 'OPEN') throw rule('REVIEW_CLOSED', 'This review is complete.');
      if (item.userId === actor.userId) {
        throw new ForbiddenException({
          code: 'OWN_RECORD',
          message: 'Someone else must review your own access.',
        });
      }
      if (
        input.decision === 'REVOKE' &&
        !(isRole(item.roleKey) && canManageRole(actor.role, item.roleKey))
      ) {
        throw new ForbiddenException({
          code: 'ROLE_NOT_ALLOWED',
          message: 'You cannot remove this role.',
        });
      }
      const claimed = await tx.accessReviewItem.updateMany({
        where: { id: itemId, decision: 'PENDING' },
        data: {
          decision: input.decision,
          note: input.note || null,
          decidedById: actor.userId,
          decidedAt: new Date(),
        },
      });
      if (claimed.count !== 1) {
        throw new ConflictException({
          code: 'ALREADY_DECIDED',
          message: 'That line has already been decided.',
        });
      }
      if (input.decision === 'REVOKE') await this.revoke(tx, item);
      await this.record(
        actor,
        input.decision === 'REVOKE' ? 'security.access_removed' : 'security.access_confirmed',
        id,
        meta,
        tx,
        input.decision === 'REVOKE',
        { userId: item.userId, role: item.roleKey },
      );
    });
  }

  /** Removes the reviewed role. An account left with no role is suspended instead. */
  private async revoke(
    tx: Prisma.TransactionClient,
    item: { userId: string; assignmentId: string },
  ) {
    const held = await tx.userRole.findMany({ where: { userId: item.userId } });
    const target = held.find((row) => row.id === item.assignmentId);
    if (!target) return;
    const others = held.filter((row) => row.id !== target.id);
    if (others.length) {
      await tx.userRole.delete({ where: { id: target.id } });
      if (target.isPrimary) {
        await tx.userRole.update({ where: { id: others[0]!.id }, data: { isPrimary: true } });
      }
    }
    await tx.user.update({
      where: { id: item.userId },
      data: { version: { increment: 1 }, ...(others.length ? {} : { status: 'SUSPENDED' }) },
    });
    await this.sessions.revoke({ userId: item.userId }, 'account_changed', tx);
  }

  async complete(actor: Principal, id: string, meta: RequestMeta) {
    const scope = this.scope(actor);
    await this.prisma.$transaction(async (tx) => {
      const review = await tx.accessReview.findFirst({
        where: { id, ...scope },
        include: { items: { where: { decision: 'PENDING' } } },
      });
      if (!review) throw new NotFoundException('Access review not found.');
      if (review.status !== 'OPEN') throw rule('REVIEW_CLOSED', 'This review is complete.');
      // The person finishing it cannot decide their own lines, so only those may remain.
      if (review.items.some((item) => item.userId !== actor.userId)) {
        throw rule('UNDECIDED', 'Decide every line before completing the review.');
      }
      await tx.accessReview.update({
        where: { id },
        data: { status: 'COMPLETED', completedById: actor.userId, completedAt: new Date() },
      });
      await this.record(actor, 'security.access_review_completed', id, meta, tx, false, {
        undecidedOwnLines: String(review.items.length),
      });
    });
  }
}
