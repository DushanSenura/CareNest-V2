import { randomUUID } from 'node:crypto';
import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  ConflictException,
} from '@nestjs/common';
import type { ReportCatalogue, ReportFile, ReportResult, SavedReportEntry } from '@carenest/types';
import type {
  CreateSavedReportInput,
  ReportExportInput,
  ReportQuery,
  UpdateSavedReportInput,
} from '@carenest/validation';
import { versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { SessionService } from '../auth/session.service.js';
import { rule } from '../care/common.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { namesOf } from '../residents/records.js';
import { type Report, REPORTS } from './catalogue.js';
import { MIME_TYPES, render, type ReportFormat } from './files.js';

export const SAVED_LIMIT = 30;
const SYSTEM: RequestMeta = { requestId: null, ipAddress: null, userAgent: 'scheduler' };

/** Whether the role in use may run a report at all. */
export function mayRun(actor: Principal, report: Report): boolean {
  const { permissions, scope } = actor;
  if (!permissions.has('reports.read') || !permissions.has(report.needs)) return false;
  if (report.level === 'platform') return !scope.organizationId;
  if (!scope.organizationId) return false;
  if (report.level === 'organization') return !scope.facilityId;
  if (report.level === 'facility') return !scope.branchId;
  return true;
}

const dayString = (date: Date) => date.toISOString().slice(0, 10);

/** The dates a saved report covers when it runs: the days ending today (UTC). */
export function coverage(days: number, now: Date) {
  return {
    from: dayString(new Date(now.getTime() - (days - 1) * 86_400_000)),
    to: dayString(now),
  };
}

/** The next time a schedule falls due: six in the morning, UTC. */
export function nextRun(schedule: string, after: Date): Date | null {
  if (schedule === 'NONE') return null;
  const next = new Date(
    Date.UTC(after.getUTCFullYear(), after.getUTCMonth(), after.getUTCDate(), 6),
  );
  if (schedule === 'DAILY') {
    if (next <= after) next.setUTCDate(next.getUTCDate() + 1);
  } else if (schedule === 'WEEKLY') {
    // Mondays.
    next.setUTCDate(next.getUTCDate() + ((8 - next.getUTCDay()) % 7));
    if (next <= after) next.setUTCDate(next.getUTCDate() + 7);
  } else {
    // The first of the month.
    next.setUTCDate(1);
    if (next <= after) next.setUTCMonth(next.getUTCMonth() + 1);
  }
  return next;
}

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
    private readonly notifications: NotificationsService,
  ) {}

  private find(actor: Principal, key: string): Report {
    const report = REPORTS.find((item) => item.key === key);
    // A report the caller may not run behaves like one that does not exist.
    if (!report || !mayRun(actor, report)) throw new NotFoundException('Report not found.');
    return report;
  }

  async catalogue(actor: Principal): Promise<ReportCatalogue> {
    const { organizationId, facilityId } = actor.scope;
    const facilities = organizationId
      ? await this.prisma.facility.findMany({
          where: { organizationId, id: facilityId ?? undefined },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        })
      : [];
    const branches = facilities.length
      ? await this.prisma.branch.findMany({
          where: {
            facilityId: { in: facilities.map((row) => row.id) },
            id: actor.scope.branchId ?? undefined,
          },
          select: { id: true, name: true, facilityId: true },
          orderBy: { name: 'asc' },
        })
      : [];
    return {
      branches,
      reports: REPORTS.filter((report) => mayRun(actor, report)).map(
        ({ key, title, group, description, level }) => ({
          key,
          title,
          group,
          description,
          byBranch: level === 'branch',
        }),
      ),
      facilities,
      mayExport: actor.permissions.has('reports.export'),
    };
  }

  private async compute(actor: Principal, key: string, query: ReportQuery): Promise<ReportResult> {
    const report = this.find(actor, key);
    const { organizationId, facilityId, branchId } = actor.scope;
    if (query.facilityId) {
      const within =
        organizationId &&
        (!facilityId || facilityId === query.facilityId) &&
        (await this.prisma.facility.count({
          where: { id: query.facilityId, organizationId },
        }));
      if (!within) throw new NotFoundException('Facility not found.');
    }
    if (query.branchId) {
      // Figures that are not divided into branches cannot be narrowed to one.
      if (report.level !== 'branch') {
        throw rule('NOT_BY_BRANCH', 'This report is not divided into branches.');
      }
      const within = await this.prisma.branch.count({
        where: {
          id: query.branchId,
          organizationId: organizationId ?? '',
          facilityId: facilityId ?? query.facilityId,
          ...(branchId ? { AND: { id: branchId } } : {}),
        },
      });
      if (!within) throw new NotFoundException('Branch not found.');
    }
    const data = await report.run({
      db: this.prisma,
      from: query.from,
      to: query.to,
      place: {
        organizationId: organizationId ?? '',
        facilityId: facilityId ?? query.facilityId,
        branchId: branchId ?? query.branchId,
      },
    });
    return {
      key,
      title: report.title,
      from: query.from,
      to: query.to,
      columns: data.columns,
      rows: data.rows,
      note: data.note ?? null,
    };
  }

  private record(
    actor: Principal,
    action: string,
    resourceType: string,
    resourceId: string,
    meta: RequestMeta,
    metadata?: Record<string, string | number>,
  ) {
    return this.audit.record(
      {
        category: 'REPORT',
        action,
        resourceType,
        resourceId,
        ...this.audit.actor(actor),
        organizationId: actor.scope.organizationId,
        facilityId: actor.scope.facilityId,
        metadata,
      },
      meta,
    );
  }

  async run(actor: Principal, key: string, query: ReportQuery): Promise<ReportResult> {
    return this.compute(actor, key, query);
  }

  private async preparedFor(actor: Principal): Promise<string> {
    const names = await namesOf(this.prisma, [actor.userId]);
    return names(actor.userId);
  }

  private async file(actor: Principal, result: ReportResult, format: ReportFormat) {
    return {
      fileName: `carenest-${result.key.replace('.', '-')}-${result.from}-to-${result.to}.${format.toLowerCase()}`,
      body: render(result, format, await this.preparedFor(actor)),
      mimeType: MIME_TYPES[format],
    };
  }

  async export(
    actor: Principal,
    key: string,
    { format, ...query }: ReportExportInput,
    meta: RequestMeta,
  ): Promise<ReportFile> {
    const result = await this.compute(actor, key, query);
    const file = await this.file(actor, result, format);
    await this.record(actor, 'report.exported', 'report', key, meta, {
      format,
      rows: result.rows.length,
      from: query.from,
      to: query.to,
    });
    return {
      fileName: file.fileName,
      mimeType: file.mimeType,
      content: file.body.toString('base64'),
      rows: result.rows.length,
    };
  }

  // Saved and scheduled reports

  async saved(actor: Principal): Promise<SavedReportEntry[]> {
    const rows = await this.prisma.savedReport.findMany({
      // Saved under the role in use; another role keeps its own list.
      where: { userId: actor.userId, assignmentId: actor.assignmentId },
      include: { runs: { orderBy: { ranAt: 'desc' }, take: 5 } },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((row) => {
      const report = REPORTS.find((item) => item.key === row.reportKey);
      const runnable = !!report && mayRun(actor, report);
      return {
        id: row.id,
        name: row.name,
        reportKey: row.reportKey,
        title: report?.title ?? row.reportKey,
        days: row.days,
        format: row.format,
        schedule: row.schedule,
        active: row.active,
        nextRunAt: row.active ? (row.nextRunAt?.toISOString() ?? null) : null,
        runnable,
        runs: row.runs.map((run) => ({
          id: run.id,
          status: run.status,
          ranAt: run.ranAt.toISOString(),
          rows: run.rowCount,
          // A file stays out of reach once the role could no longer produce it.
          fileName: runnable ? run.fileName : null,
          error: run.error,
        })),
        version: row.version,
      };
    });
  }

  private assertSchedulable(actor: Principal) {
    if (!actor.permissions.has('reports.export')) {
      throw new ForbiddenException({
        code: 'EXPORT_REQUIRED',
        message: 'Your role cannot export reports, so it cannot schedule them.',
      });
    }
  }

  async save(actor: Principal, input: CreateSavedReportInput, meta: RequestMeta) {
    this.find(actor, input.reportKey);
    if (input.schedule !== 'NONE') this.assertSchedulable(actor);
    const count = await this.prisma.savedReport.count({ where: { userId: actor.userId } });
    if (count >= SAVED_LIMIT) {
      throw rule('SAVED_LIMIT', `You can keep up to ${SAVED_LIMIT} saved reports.`);
    }
    const row = await this.prisma.savedReport.create({
      data: {
        ...input,
        userId: actor.userId,
        assignmentId: actor.assignmentId,
        nextRunAt: nextRun(input.schedule, new Date()),
      },
    });
    await this.record(actor, 'report.saved', 'saved_report', row.id, meta, {
      report: input.reportKey,
      schedule: input.schedule,
    });
    return { id: row.id };
  }

  private async own(actor: Principal, id: string) {
    const row = await this.prisma.savedReport.findFirst({
      where: { id, userId: actor.userId, assignmentId: actor.assignmentId },
    });
    if (!row) throw new NotFoundException('Saved report not found.');
    return row;
  }

  async change(
    actor: Principal,
    id: string,
    { version, ...input }: UpdateSavedReportInput,
    meta: RequestMeta,
  ) {
    await this.own(actor, id);
    if (input.schedule !== 'NONE') this.assertSchedulable(actor);
    const changed = await this.prisma.savedReport.updateMany({
      where: { id, version },
      data: {
        ...input,
        nextRunAt: input.active ? nextRun(input.schedule, new Date()) : null,
        version: { increment: 1 },
      },
    });
    if (changed.count !== 1) throw new ConflictException(versionConflict());
    await this.record(actor, 'report.schedule_changed', 'saved_report', id, meta, {
      schedule: input.schedule,
      active: String(input.active),
    });
  }

  async runNow(actor: Principal, id: string, meta: RequestMeta) {
    const saved = await this.own(actor, id);
    const status = await this.produce(actor, saved, meta, new Date());
    return { status };
  }

  /** Runs a saved report and keeps the file. A failure is recorded, not thrown. */
  private async produce(
    actor: Principal,
    saved: { id: string; reportKey: string; days: number; format: ReportFormat },
    meta: RequestMeta,
    now: Date,
  ): Promise<'SUCCEEDED' | 'FAILED'> {
    try {
      const result = await this.compute(actor, saved.reportKey, coverage(saved.days, now));
      const file = await this.file(actor, result, saved.format);
      const storageKey = `reports/${saved.id}/${randomUUID()}`;
      await this.storage.put(storageKey, file.body, file.mimeType);
      await this.prisma.reportRun.create({
        data: {
          savedReportId: saved.id,
          status: 'SUCCEEDED',
          rowCount: result.rows.length,
          fileName: file.fileName,
          storageKey,
        },
      });
      await this.record(actor, 'report.generated', 'saved_report', saved.id, meta, {
        rows: result.rows.length,
      });
      return 'SUCCEEDED';
    } catch (error) {
      const allowed = !(error instanceof NotFoundException);
      if (allowed) {
        this.logger.warn(`Report failed: ${error instanceof Error ? error.name : 'unknown'}`);
      }
      await this.prisma.reportRun.create({
        data: {
          savedReportId: saved.id,
          status: 'FAILED',
          error: allowed
            ? 'The report could not be produced.'
            : 'Your role can no longer run this report.',
        },
      });
      return 'FAILED';
    }
  }

  /** The stored file of a run, to someone who could still produce it. */
  async download(actor: Principal, runId: string, meta: RequestMeta) {
    const run = await this.prisma.reportRun.findFirst({
      where: {
        id: runId,
        savedReport: { userId: actor.userId, assignmentId: actor.assignmentId },
      },
      include: { savedReport: true },
    });
    if (!run?.storageKey || !run.fileName) throw new NotFoundException('File not found.');
    this.find(actor, run.savedReport.reportKey);
    let stream;
    try {
      stream = await this.storage.get(run.storageKey);
    } catch {
      throw new ServiceUnavailableException({
        code: 'STORAGE_UNAVAILABLE',
        message: 'File storage is unavailable. Try again shortly.',
      });
    }
    await this.record(actor, 'report.downloaded', 'saved_report', run.savedReportId, meta);
    return { stream, fileName: run.fileName, mimeType: MIME_TYPES[run.savedReport.format] };
  }

  /** Runs every schedule that has fallen due, with the authority its owner holds now. */
  async runDue(now = new Date()): Promise<number> {
    const due = await this.prisma.savedReport.findMany({
      where: { active: true, schedule: { not: 'NONE' }, nextRunAt: { lte: now } },
      take: 50,
    });
    let ran = 0;
    for (const saved of due) {
      // Moving the date first claims the run, so two servers never both produce it.
      const claimed = await this.prisma.savedReport.updateMany({
        where: { id: saved.id, nextRunAt: saved.nextRunAt },
        data: { nextRunAt: nextRun(saved.schedule, now) },
      });
      if (claimed.count !== 1) continue;
      const actor = await this.sessions.standing(saved.userId, saved.assignmentId);
      if (!actor?.permissions.has('reports.export')) {
        await this.prisma.reportRun.create({
          data: {
            savedReportId: saved.id,
            status: 'FAILED',
            error: 'Your role can no longer run this report.',
          },
        });
        continue;
      }
      if ((await this.produce(actor, saved, SYSTEM, now)) === 'SUCCEEDED') {
        ran += 1;
        await this.notifications.send({
          userIds: [saved.userId],
          category: 'REPORT',
          title: 'A scheduled report is ready',
          path: 'reports',
        });
      }
    }
    return ran;
  }
}
