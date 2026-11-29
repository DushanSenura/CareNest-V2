/**
 * Finalization after midnight. A delayed job for each report does it on time; a job every minute
 * catches whatever was missed, for example while the system was down. Both may run for the same
 * report: only the first changes it. Locking never depends on these jobs.
 */
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { QUEUES } from '@carenest/constants';
import type { DailyJobs } from '@carenest/types';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ENV, type Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { nowIn } from '../care/schedule.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { lock } from '../residents/facility.js';
import { fromDate } from '../residents/records.js';
import { placeFilter } from '../residents/access.js';
import { buildContent } from './content.js';
import { deadlineOf } from './rules.js';

const RECONCILE_MS = 60_000;
const BATCH = 200;
/** Local times of the two evening reminders, in minutes after midnight. */
const REMINDERS = [22 * 60, 23 * 60 + 30];

@Injectable()
export class DailyJobsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(DailyJobsService.name);
  private readonly queue: Queue;
  private worker?: Worker;
  private connection?: Redis;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    redis: RedisService,
    @Inject(ENV) private readonly env: Env,
  ) {
    this.queue = new Queue(QUEUES.dailyReports, {
      connection: redis.client,
      prefix: env.QUEUE_PREFIX,
    });
    this.queue.on('error', (error) => this.logger.warn(`Report queue: ${error.name}`));
  }

  onApplicationBootstrap(): void {
    // Tests call the work directly, so that time is theirs to control.
    if (this.env.NODE_ENV === 'test') return;
    this.connection = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    this.connection.on('error', (error) => this.logger.warn(`Report worker: ${error.name}`));
    this.worker = new Worker(
      QUEUES.dailyReports,
      async (job) => {
        if (job.name === 'finalize') {
          await this.finalize((job.data as { reportId: string }).reportId);
        } else {
          await this.reconcile();
          await this.remind();
        }
      },
      { connection: this.connection, prefix: this.env.QUEUE_PREFIX },
    );
    this.worker.on('error', (error) => this.logger.warn(`Report worker: ${error.name}`));
    this.worker.on('failed', (job, error) =>
      this.logger.error(`Report job ${job?.name} failed: ${error.name}`),
    );
    void this.queue
      .upsertJobScheduler(
        'reconcile',
        { every: RECONCILE_MS },
        { name: 'reconcile', opts: { removeOnComplete: true, removeOnFail: { age: 86_400 } } },
      )
      .catch((error: Error) => this.logger.warn(`Could not schedule: ${error.name}`));
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    this.connection?.disconnect();
    await this.queue.close();
  }

  /** Asks for finalization at the deadline. The minute job covers a failure to ask. */
  async schedule(reportId: string, editableUntil: Date): Promise<void> {
    try {
      await this.queue.add(
        'finalize',
        { reportId },
        {
          jobId: `finalize-${reportId}`,
          delay: Math.max(0, editableUntil.getTime() - Date.now()) + 1_000,
          attempts: 5,
          backoff: { type: 'exponential', delay: 10_000 },
          removeOnComplete: true,
          removeOnFail: { age: 7 * 86_400 },
        },
      );
    } catch (error) {
      this.logger.warn(`Could not queue finalization: ${error instanceof Error ? error.name : ''}`);
    }
  }

  /**
   * Locks one expired draft into revision 1. Safe to repeat. Returns whether this call did it.
   * There is deliberately no request that finalizes a report before its time.
   */
  async finalize(reportId: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      await lock(tx, `drr-report.${reportId}`);
      const report = await tx.dailyResidentReport.findUnique({ where: { id: reportId } });
      const [clock] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
      if (!report || report.status !== 'DRAFT' || clock!.now < report.editableUntil) return false;
      const content = await buildContent(
        tx,
        {
          id: report.id,
          residentId: report.residentId,
          date: fromDate(report.reportDate),
          timezone: report.timezone,
        },
        report.editableUntil,
        true,
      );
      // Forms nobody recorded are not part of the report and are not kept.
      await tx.dailyEntryDraft.deleteMany({ where: { reportId } });
      await tx.dailyReportRevision.create({
        data: {
          reportId,
          revisionNumber: 1,
          type: 'INITIAL_FINALIZATION',
          snapshot: content as unknown as Prisma.InputJsonObject,
        },
      });
      await tx.dailyResidentReport.update({
        where: { id: reportId },
        data: {
          status: 'FINALIZED',
          finalizedAt: clock!.now,
          currentRevision: 1,
          completionPercent: content.progress.percent,
          missedCount: content.progress.missed,
          version: { increment: 1 },
        },
      });
      await this.audit.record(
        {
          category: 'CLINICAL',
          action: 'daily_report.finalized',
          resourceType: 'daily_report',
          resourceId: reportId,
          organizationId: report.organizationId,
          facilityId: report.facilityId,
          metadata: { residentId: report.residentId, missed: String(content.progress.missed) },
        },
        null,
        tx,
      );
      return true;
    });
  }

  /** Finalizes every expired draft. One failure does not stop the others. */
  async reconcile(organizationId?: string): Promise<{ finalized: number; failed: number }> {
    const due = await this.prisma.dailyResidentReport.findMany({
      where: { status: 'DRAFT', editableUntil: { lte: new Date() }, organizationId },
      select: { id: true },
      orderBy: { editableUntil: 'asc' },
      take: BATCH,
    });
    let finalized = 0;
    let failed = 0;
    for (const { id } of due) {
      try {
        if (await this.finalize(id)) finalized += 1;
      } catch (error) {
        failed += 1;
        this.logger.error(
          `Could not finalize report ${id}: ${error instanceof Error ? error.name : 'unknown'}`,
        );
      }
    }
    return { finalized, failed };
  }

  /** At 22:00 and 23:30, tells the people looking after someone that checks are still open. */
  async remind(now = new Date()): Promise<number> {
    const drafts = await this.prisma.dailyResidentReport.findMany({
      where: { status: 'DRAFT', editableUntil: { gt: now }, remindedStage: { lt: 2 } },
      include: { resident: { include: { assignments: { where: { endedAt: null } } } } },
      take: 1_000,
    });
    const people = new Set<string>();
    for (const report of drafts) {
      const local = nowIn(report.timezone, now);
      if (local.date !== fromDate(report.reportDate)) continue;
      const stage = REMINDERS.filter((minutes) => local.minutes >= minutes).length;
      if (stage <= report.remindedStage) continue;
      const content = await buildContent(
        this.prisma,
        {
          id: report.id,
          residentId: report.residentId,
          date: local.date,
          timezone: report.timezone,
        },
        // Everything still open by the end of the day counts.
        deadlineOf(local.date, report.timezone),
        false,
      );
      const claimed = await this.prisma.dailyResidentReport.updateMany({
        where: { id: report.id, remindedStage: report.remindedStage, status: 'DRAFT' },
        data: { remindedStage: stage },
      });
      if (!claimed.count || content.progress.pending + content.progress.overdue === 0) continue;
      people.add(report.createdById);
      for (const item of report.resident.assignments) people.add(item.userId);
    }
    // One general notice each: no resident or health detail leaves the application.
    await this.notifications.send({
      userIds: [...people],
      category: 'REPORT',
      title: 'Daily reports still have open checks. They lock at midnight.',
      path: 'daily-reports',
    });
    return people.size;
  }

  async status(actor: Principal): Promise<DailyJobs> {
    const scope = actor.role === 'SUPER_ADMIN' ? {} : placeFilter(actor);
    const [overdueDrafts, last] = [
      await this.prisma.dailyResidentReport.count({
        where: { ...scope, status: 'DRAFT', editableUntil: { lte: new Date() } },
      }),
      await this.prisma.dailyResidentReport.findFirst({
        where: { ...scope, finalizedAt: { not: null } },
        orderBy: { finalizedAt: 'desc' },
        select: { finalizedAt: true },
      }),
    ];
    // The queue is shared by every organization, so only platform administrators see inside it.
    const platform = actor.permissions.has('daily_reports.manage_jobs');
    const counts = platform ? await this.queue.getJobCounts('waiting', 'delayed', 'failed') : null;
    const failed = platform ? await this.queue.getJobs(['failed'], 0, 19) : [];
    return {
      waiting: (counts?.waiting ?? 0) + (counts?.delayed ?? 0),
      failed: counts?.failed ?? 0,
      overdueDrafts,
      lastFinalizedAt: last?.finalizedAt?.toISOString() ?? null,
      failures: failed.map((job) => ({
        id: job.id ?? '',
        // The first line of the reason, without any record content.
        reason: job.failedReason.split('\n')[0]!.slice(0, 160),
      })),
    };
  }

  /** Tries failed jobs again and catches up on expired drafts. */
  async recover(actor: Principal, meta: RequestMeta) {
    const failed = await this.queue.getJobs(['failed'], 0, 99);
    for (const job of failed) await job.retry().catch(() => undefined);
    const result = await this.reconcile();
    await this.audit.record(
      {
        category: 'PLATFORM',
        action: 'daily_report.jobs_recovered',
        resourceType: 'queue',
        ...this.audit.actor(actor),
        metadata: { retried: failed.length, finalized: result.finalized },
      },
      meta,
    );
    return { retried: failed.length, ...result };
  }
}
