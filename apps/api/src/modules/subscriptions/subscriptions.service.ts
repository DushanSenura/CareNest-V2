import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  OrganizationSubscriptionDetail,
  OrganizationSubscriptionSummary,
  PlanSummary,
  SubscriptionRecord,
} from '@carenest/types';
import type {
  AssignSubscriptionInput,
  CreatePlanInput,
  PaginationQuery,
  UpdatePlanInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { periodEnd, PlatformBillingService } from './billing.service.js';
import { countUsage, expiryOf } from './limits.js';

const planInclude = {
  _count: {
    select: { subscriptions: { where: { supersededAt: null, status: { not: 'CANCELLED' } } } },
  },
} satisfies Prisma.SubscriptionPlanInclude;

type PlanRow = Prisma.SubscriptionPlanGetPayload<{ include: typeof planInclude }>;
type RecordRow = Prisma.OrganizationSubscriptionGetPayload<{
  include: { plan: true };
}>;

const toPlan = (row: PlanRow): PlanSummary => ({
  id: row.id,
  code: row.code,
  name: row.name,
  description: row.description,
  maxFacilities: row.maxFacilities,
  maxUsers: row.maxUsers,
  maxResidents: row.maxResidents,
  maxStorageGb: row.maxStorageGb,
  monthlyPrice: row.monthlyPrice.toFixed(2),
  currency: row.currency,
  active: row.active,
  version: row.version,
  subscribers: row._count.subscriptions,
});

const day = (date: Date) => date.toISOString().slice(0, 10);

const toRecord = (row: RecordRow): SubscriptionRecord => ({
  id: row.id,
  plan: { id: row.plan.id, name: row.plan.name },
  status: row.status,
  startsOn: day(row.startsOn),
  endsOn: row.endsOn && day(row.endsOn),
  createdAt: row.createdAt.toISOString(),
  supersededAt: row.supersededAt?.toISOString() ?? null,
});

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly billing: PlatformBillingService,
  ) {}

  async listPlans(query: PaginationQuery) {
    const where: Prisma.SubscriptionPlanWhereInput = query.search
      ? { OR: [{ name: contains(query.search) }, { code: contains(query.search) }] }
      : {};
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.subscriptionPlan.findMany({
        where,
        include: planInclude,
        orderBy: [{ name: query.sortOrder }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.subscriptionPlan.count({ where }),
    ]);
    return new Page(rows.map(toPlan), total, query);
  }

  createPlan(actor: Principal, input: CreatePlanInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.subscriptionPlan.create({ data: input, include: planInclude });
      await this.record(actor, 'subscription.plan_created', 'plan', row.id, meta, tx);
      return toPlan(row);
    });
  }

  async updatePlan(
    actor: Principal,
    id: string,
    { version, ...changes }: UpdatePlanInput,
    meta: RequestMeta,
  ) {
    if (!(await this.prisma.subscriptionPlan.findUnique({ where: { id } }))) {
      throw new NotFoundException('Plan not found.');
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.subscriptionPlan.updateMany({
        where: { id, version },
        data: { ...changes, version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'subscription.plan_updated', 'plan', id, meta, tx);
      return toPlan(
        await tx.subscriptionPlan.findUniqueOrThrow({ where: { id }, include: planInclude }),
      );
    });
  }

  async list(query: PaginationQuery) {
    const where: Prisma.OrganizationWhereInput = query.search
      ? { name: contains(query.search) }
      : {};
    const [organizations, total] = await this.prisma.$transaction([
      this.prisma.organization.findMany({
        where,
        select: { id: true },
        orderBy: [{ name: query.sortOrder }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.organization.count({ where }),
    ]);
    const rows = await Promise.all(organizations.map(({ id }) => this.summary(id)));
    return new Page(rows, total, query);
  }

  async detail(organizationId: string): Promise<OrganizationSubscriptionDetail> {
    const summary = await this.summary(organizationId);
    const history = await this.prisma.organizationSubscription.findMany({
      where: { organizationId },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return {
      ...summary,
      history: history.map(toRecord),
      invoices: await this.billing.invoices(organizationId),
      graceDays: await this.billing.graceDays(),
    };
  }

  /** Extends the current agreement from where it ends, or from today if it has no end. */
  async renew(actor: Principal, organizationId: string, months: number, meta: RequestMeta) {
    const { current } = await this.summary(organizationId);
    if (!current || current.status === 'CANCELLED' || !current.endsOn) {
      throw new ConflictException({
        code: 'NOTHING_TO_RENEW',
        message: 'There is no subscription with an end date to renew.',
      });
    }
    let start = addDays(current.endsOn, 1);
    const startsOn = start;
    for (let i = 0; i < months; i += 1) start = addDays(periodEnd(start), 1);
    return this.assign(
      actor,
      organizationId,
      {
        planId: current.plan.id,
        status: current.status,
        startsOn,
        endsOn: addDays(start, -1),
      },
      meta,
    );
  }

  /** Supersedes the current agreement and records the new one; history is never rewritten. */
  async assign(
    actor: Principal,
    organizationId: string,
    input: AssignSubscriptionInput,
    meta: RequestMeta,
  ) {
    await this.summary(organizationId);
    const plan = await this.prisma.subscriptionPlan.findUnique({ where: { id: input.planId } });
    if (!plan || (!plan.active && input.status !== 'CANCELLED')) {
      throw new ConflictException({
        code: 'PLAN_UNAVAILABLE',
        message: 'That plan is not available.',
      });
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.organizationSubscription.updateMany({
        where: { organizationId, supersededAt: null },
        data: { supersededAt: new Date() },
      });
      const row = await tx.organizationSubscription.create({
        data: {
          organizationId,
          planId: input.planId,
          status: input.status,
          startsOn: new Date(input.startsOn),
          endsOn: input.endsOn ? new Date(input.endsOn) : null,
          createdById: actor.userId,
        },
      });
      await this.record(
        actor,
        'subscription.assigned',
        'subscription',
        row.id,
        meta,
        tx,
        organizationId,
        { plan: plan.code, status: input.status },
      );
    });
    return this.detail(organizationId);
  }

  private async summary(organizationId: string): Promise<OrganizationSubscriptionSummary> {
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      include: { subscriptions: { where: { supersededAt: null }, include: { plan: true } } },
    });
    if (!organization) throw new NotFoundException('Organization not found.');
    const current = organization.subscriptions[0];
    const live = current && current.status !== 'CANCELLED' ? current : undefined;
    return {
      id: organization.id,
      name: organization.name,
      current: current ? toRecord(current) : null,
      expiry: expiryOf(live?.endsOn ?? null, new Date(), await this.billing.graceDays()),
      usage: await countUsage(this.prisma, organizationId),
      limits: {
        facilities: live?.plan.maxFacilities ?? null,
        users: live?.plan.maxUsers ?? null,
        residents: live?.plan.maxResidents ?? null,
      },
    };
  }

  private record(
    actor: Principal,
    action: string,
    resourceType: string,
    resourceId: string,
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
    organizationId?: string,
    metadata?: Record<string, string>,
  ) {
    return this.audit.record(
      {
        category: 'PLATFORM',
        action,
        resourceType,
        resourceId,
        organizationId,
        ...this.audit.actor(actor),
        metadata,
      },
      meta,
      tx,
    );
  }
}
