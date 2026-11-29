import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  type OnModuleDestroy,
} from '@nestjs/common';
import { APP, QUEUES, WORKER_HEARTBEAT } from '@carenest/constants';
import { MANAGEABLE_ROLES } from '@carenest/permissions';
import type {
  ActiveSession,
  IntegrationStatus,
  MonthlyCount,
  PlatformHealth,
  PlatformOverview,
  ServiceState,
  SubscriptionOverviewCounts,
} from '@carenest/types';
import type { PaginationQuery } from '@carenest/validation';
import { Queue } from 'bullmq';
import { contains, Page, pageArgs } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ENV, type Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { EmailQueue } from '../../infrastructure/queue/email.queue.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';
import { AuditQueryService } from '../audit-logs/audit-query.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { SessionService } from '../auth/session.service.js';
import { HealthService } from '../health/health.service.js';

const GROWTH_MONTHS = 12;
const EXPIRY_NOTICE_DAYS = 30;

/** Integrations the brief names for which nothing is connected, and what exists instead. */
const UNCONNECTED: [key: string, name: string, category: string, detail: string][] = [
  [
    'payments',
    'Payment gateway',
    'Finance',
    'No provider adapter is installed. Payments are recorded by hand.',
  ],
  ['calendar', 'Calendar providers', 'Scheduling', 'Not built. Calendars can be exported.'],
  ['sms', 'SMS provider', 'Communication', 'Not built.'],
  [
    'wearables',
    'Wearable devices',
    'Health',
    'No vendor connector. Registered devices can send readings to the ingestion API.',
  ],
  [
    'telemedicine',
    'Video consultations',
    'Health',
    'No video provider. Consultations can be scheduled and documented.',
  ],
  [
    'ai',
    'AI provider',
    'Assistance',
    'No provider adapter is installed, so no drafts can be requested.',
  ],
  ['webhooks', 'Webhooks', 'Platform', 'Not built.'],
];

export function lastMonths(count: number, now = new Date()): string[] {
  return Array.from({ length: count }, (_, index) => {
    const offset = count - 1 - index;
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1))
      .toISOString()
      .slice(0, 7);
  });
}

@Injectable()
export class PlatformService implements OnModuleDestroy {
  private readonly queues: Queue[];

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly health: HealthService,
    private readonly email: EmailQueue,
    private readonly audit: AuditService,
    private readonly auditQueries: AuditQueryService,
    private readonly sessions: SessionService,
    @Inject(ENV) private readonly env: Env,
  ) {
    this.queues = Object.values(QUEUES).map(
      (name) => new Queue(name, { connection: redis.client, prefix: env.QUEUE_PREFIX }),
    );
    // Connection failures surface through the health report.
    for (const queue of this.queues) queue.on('error', () => undefined);
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all(this.queues.map((queue) => queue.close()));
  }

  /** Platform-wide counts. Contains no resident or clinical information. */
  async overview(): Promise<PlatformOverview> {
    const now = new Date();
    const since = new Date(now.getTime() - 86_400_000);
    const db = this.prisma;
    const [
      organizations,
      activeOrganizations,
      facilities,
      branches,
      accounts,
      activeAccounts,
      staff,
      locked,
      roles,
      subscriptions,
      denied24h,
      critical24h,
      activeSessions,
      recent,
      subscriptionSummary,
    ] = await Promise.all([
      db.organization.count(),
      db.organization.count({ where: { status: 'ACTIVE' } }),
      db.facility.aggregate({ _count: true, _sum: { capacity: true } }),
      db.branch.count(),
      db.user.count(),
      db.user.count({ where: { status: 'ACTIVE' } }),
      db.user.count({
        where: { assignments: { some: { roleKey: { notIn: ['SUPER_ADMIN', 'GUEST'] } } } },
      }),
      db.user.count({ where: { lockedUntil: { gt: now } } }),
      db.userRole.groupBy({
        by: ['roleKey'],
        where: { testing: false },
        _count: { _all: true },
      }),
      db.subscriptionPlan.findMany({
        orderBy: { name: 'asc' },
        select: {
          name: true,
          _count: {
            select: {
              subscriptions: { where: { supersededAt: null, status: { not: 'CANCELLED' } } },
            },
          },
        },
      }),
      db.auditLog.count({ where: { outcome: 'DENIED', occurredAt: { gte: since } } }),
      db.auditLog.count({ where: { severity: 'CRITICAL', occurredAt: { gte: since } } }),
      db.userSession.count({ where: this.activeSession(now) }),
      db.auditLog.findMany({
        // Administration and critical security events. Sign-ins and refusals are in the audit log.
        where: {
          OR: [
            { category: { in: ['ACCOUNT', 'ORGANIZATION', 'PLATFORM'] } },
            { severity: 'CRITICAL' },
          ],
        },
        orderBy: { sequence: 'desc' },
        take: 6,
      }),
      this.subscriptionCounts(now),
    ]);
    return {
      organizations: { total: organizations, active: activeOrganizations },
      facilities: { total: facilities._count, capacity: facilities._sum.capacity ?? 0 },
      branches,
      accounts: { total: accounts, active: activeAccounts, staff, locked },
      roles: roles
        .map((row) => ({ role: row.roleKey, accounts: row._count._all }))
        .sort((a, b) => b.accounts - a.accounts || a.role.localeCompare(b.role)),
      growth: await this.growth(now),
      subscriptions: subscriptions.map((plan) => ({
        plan: plan.name,
        organizations: plan._count.subscriptions,
      })),
      subscriptionSummary,
      security: { denied24h, critical24h, activeSessions },
      recentActivity: await this.auditQueries.present(recent),
    };
  }

  private async subscriptionCounts(now: Date): Promise<SubscriptionOverviewCounts> {
    const current = { supersededAt: null, status: { not: 'CANCELLED' as const } };
    const soon = new Date(now.getTime() + EXPIRY_NOTICE_DAYS * 86_400_000);
    const [activePlans, active, trial, expiring, organizationsWithoutPlan] = await Promise.all([
      this.prisma.subscriptionPlan.count({ where: { active: true } }),
      this.prisma.organizationSubscription.count({
        where: { supersededAt: null, status: 'ACTIVE' },
      }),
      this.prisma.organizationSubscription.count({
        where: { supersededAt: null, status: 'TRIAL' },
      }),
      this.prisma.organizationSubscription.count({
        where: { ...current, endsOn: { lte: soon } },
      }),
      this.prisma.organization.count({ where: { subscriptions: { none: current } } }),
    ]);
    return { activePlans, active, trial, expiring, organizationsWithoutPlan };
  }

  async healthReport(): Promise<PlatformHealth> {
    const readiness = await this.health.readiness();
    const cacheUp = readiness.dependencies.cache === 'up';
    const heartbeat = cacheUp ? await this.redis.client.get(WORKER_HEARTBEAT.key) : null;
    const state = (up: boolean): ServiceState => (up ? 'up' : 'down');
    const [size] =
      readiness.dependencies.database === 'up'
        ? await this.prisma.$queryRaw<{ bytes: bigint }[]>`
            SELECT pg_database_size(current_database()) AS bytes`
        : [];

    const queues = cacheUp
      ? await Promise.all(
          this.queues.map(async (queue) => {
            const counts = await queue.getJobCounts('waiting', 'active', 'delayed', 'failed');
            const failed = await queue.getJobs(['failed'], 0, 19);
            return {
              summary: {
                name: queue.name,
                waiting: counts.waiting ?? 0,
                active: counts.active ?? 0,
                delayed: counts.delayed ?? 0,
                failed: counts.failed ?? 0,
              },
              failed: failed.map((job) => ({
                queue: queue.name,
                id: String(job.id),
                name: job.name,
                attempts: job.attemptsMade,
                failedAt: job.finishedOn ? new Date(job.finishedOn).toISOString() : null,
              })),
            };
          }),
        )
      : [];

    return {
      checkedAt: new Date().toISOString(),
      version: APP.version,
      uptimeSeconds: Math.floor(process.uptime()),
      services: [
        { name: 'API', state: 'up' },
        { name: 'Database', state: readiness.dependencies.database },
        { name: 'Cache and job queue', state: readiness.dependencies.cache },
        { name: 'Private file storage', state: readiness.dependencies.storage },
        // The heartbeat is read from the cache, so without the cache nothing is known.
        { name: 'Background worker', state: cacheUp ? state(!!heartbeat) : 'unknown' },
      ],
      databaseBytes: size ? Number(size.bytes) : null,
      queues: queues.map((queue) => queue.summary),
      failedJobs: queues.flatMap((queue) => queue.failed),
    };
  }

  async retryJob(
    actor: Principal,
    queueName: string,
    jobId: string,
    meta: RequestMeta,
  ): Promise<void> {
    const queue = this.queues.find((item) => item.name === queueName);
    const job = queue && (await queue.getJob(jobId));
    if (!job || !(await job.isFailed())) throw new NotFoundException('Failed job not found.');
    await this.record(actor, 'platform.job_retried', 'job', `${queueName}:${jobId}`, meta);
    await job.retry();
  }

  async integrations(): Promise<IntegrationStatus[]> {
    const { services } = await this.healthReport();
    const up = (name: string) => services.find((item) => item.name === name)?.state === 'up';
    const live = (
      key: string,
      name: string,
      category: string,
      working: boolean,
      detail: string,
      testable = true,
    ): IntegrationStatus => ({
      key,
      name,
      category,
      state: working ? 'OPERATIONAL' : 'UNREACHABLE',
      detail,
      testable,
    });
    return [
      live(
        'storage',
        'Object storage (S3 compatible)',
        'Platform',
        up('Private file storage'),
        'Configured by the S3_* environment variables.',
      ),
      live(
        'email',
        'Email (SMTP)',
        'Communication',
        up('Background worker') && up('Cache and job queue'),
        'Sent by the background worker using the SMTP_* environment variables. “Operational” means the worker is running; send a test to confirm delivery.',
      ),
      this.env.VAPID_PUBLIC_KEY && this.env.VAPID_PRIVATE_KEY
        ? live(
            'web-push',
            'Web push',
            'Communication',
            up('Background worker') && up('Cache and job queue'),
            'Keys are configured and the background worker sends the messages. “Operational” means the worker is running; delivery depends on each browser’s push service.',
            false,
          )
        : {
            key: 'web-push',
            name: 'Web push',
            category: 'Communication',
            state: 'NOT_AVAILABLE' as const,
            detail: 'No key pair. Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY.',
            testable: false,
          },
      ...UNCONNECTED.map(([key, name, category, detail]): IntegrationStatus => ({
        key,
        name,
        category,
        state: 'NOT_AVAILABLE',
        detail,
        testable: false,
      })),
    ];
  }

  async testIntegration(actor: Principal, key: string, meta: RequestMeta) {
    if (key !== 'storage' && key !== 'email') {
      throw new BadRequestException({
        code: 'NOT_TESTABLE',
        message: 'This integration cannot be tested.',
      });
    }
    await this.record(actor, 'platform.integration_tested', 'integration', key, meta);
    if (key === 'storage') {
      const { dependencies } = await this.health.readiness();
      return dependencies.storage === 'up'
        ? { ok: true, message: 'The storage bucket is reachable.' }
        : { ok: false, message: 'The storage bucket could not be reached.' };
    }
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: actor.userId } });
    await this.email.send({ template: 'test-message', to: user.email, firstName: user.firstName });
    return { ok: true, message: `A test message was queued for ${user.email}.` };
  }

  async listSessions(actor: Principal, query: PaginationQuery): Promise<Page<ActiveSession>> {
    const where: Prisma.UserSessionWhereInput = {
      AND: [
        this.activeSession(new Date()),
        this.sessionScope(actor),
        query.search
          ? {
              user: {
                OR: [
                  { email: contains(query.search) },
                  { firstName: contains(query.search) },
                  { lastName: contains(query.search) },
                ],
              },
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.userSession.findMany({
        where,
        orderBy: [{ lastActivityAt: 'desc' }, { id: 'asc' }],
        include: {
          assignment: { select: { roleKey: true } },
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              assignments: { where: { isPrimary: true }, select: { roleKey: true } },
            },
          },
        },
        ...pageArgs(query),
      }),
      this.prisma.userSession.count({ where }),
    ]);
    return new Page(
      rows.map((row) => ({
        id: row.id,
        current: row.id === actor.sessionId,
        user: {
          id: row.user.id,
          email: row.user.email,
          name: `${row.user.firstName} ${row.user.lastName}`,
        },
        role: row.assignment?.roleKey ?? row.user.assignments[0]?.roleKey ?? null,
        ipAddress: row.ipAddress,
        userAgent: row.userAgent,
        createdAt: row.createdAt.toISOString(),
        lastActivityAt: row.lastActivityAt.toISOString(),
      })),
      total,
      query,
    );
  }

  async revokeSession(actor: Principal, id: string, meta: RequestMeta): Promise<void> {
    if (id === actor.sessionId) {
      throw new BadRequestException({
        code: 'CURRENT_SESSION',
        message: 'Use sign out to end your own session.',
      });
    }
    await this.prisma.$transaction(async (tx) => {
      const within = { AND: [{ id }, this.sessionScope(actor)] };
      if ((await this.sessions.revoke(within, 'revoked_by_admin', tx)) !== 1) {
        throw new NotFoundException('Active session not found.');
      }
      await this.record(actor, 'security.session_revoked', 'session', id, meta, tx);
    });
  }

  /**
   * The platform sees every session. An organization administrator sees only people whose every
   * role they manage, inside their own place.
   */
  private sessionScope(actor: Principal): Prisma.UserSessionWhereInput {
    const { organizationId, facilityId, branchId } = actor.scope;
    if (actor.permissions.has('security.monitor') && !organizationId) return {};
    if (!organizationId) return { id: { in: [] } };
    const manageable: Prisma.UserRoleWhereInput = {
      organizationId,
      facilityId: facilityId ?? undefined,
      branchId: branchId ?? undefined,
      roleKey: { in: [...MANAGEABLE_ROLES[actor.role]] },
    };
    return { user: { assignments: { some: manageable, every: manageable } } };
  }

  private activeSession(now: Date): Prisma.UserSessionWhereInput {
    return { revokedAt: null, idleExpiresAt: { gt: now }, absoluteExpiresAt: { gt: now } };
  }

  /** Records created in each of the last twelve months, including months with none. */
  private async growth(now: Date): Promise<MonthlyCount[]> {
    const months = lastMonths(GROWTH_MONTHS, now);
    const from = new Date(`${months[0]}-01T00:00:00Z`);
    type Row = { month: string; total: number };
    const [organizations, accounts] = await Promise.all([
      this.prisma.$queryRaw<Row[]>`
        SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM') AS month, count(*)::int AS total
        FROM organizations WHERE created_at >= ${from} GROUP BY 1`,
      this.prisma.$queryRaw<Row[]>`
        SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM') AS month, count(*)::int AS total
        FROM users WHERE created_at >= ${from} GROUP BY 1`,
    ]);
    const find = (rows: Row[], month: string) =>
      rows.find((row) => row.month === month)?.total ?? 0;
    return months.map((month) => ({
      month,
      organizations: find(organizations, month),
      accounts: find(accounts, month),
    }));
  }

  private record(
    actor: Principal,
    action: string,
    resourceType: string,
    resourceId: string,
    meta: RequestMeta,
    tx?: Prisma.TransactionClient,
  ) {
    return this.audit.record(
      {
        category: 'PLATFORM',
        action,
        resourceType,
        resourceId,
        severity: 'WARNING',
        ...this.audit.actor(actor),
      },
      meta,
      tx,
    );
  }
}
