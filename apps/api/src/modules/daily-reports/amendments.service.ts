/**
 * Corrections after the day has locked. The earlier revision is never changed: an amendment adds
 * a new one, with its reason and what differs.
 */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { DailyContent, DailyEntryView, DailySourceItem } from '@carenest/types';
import {
  categoryInfo,
  type CorrectionQuery,
  type CorrectionRejectionInput,
  type CorrectionRequestInput,
  type DailyAmendmentInput,
  type DailyCategoryKey,
  type DailyEntryInput,
  PERSONAL_CARE_ACTIVITIES,
} from '@carenest/validation';
import { randomUUID } from 'node:crypto';
import { Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { named, residentName } from '../care/common.js';
import { StaffDirectory } from '../incidents/staff.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { lock } from '../residents/facility.js';
import { fromDate, namesOf } from '../residents/records.js';
import { zonedInstant } from '../scheduling/time.js';
import { DailyAccess, mayAdd, maySee } from './access.js';
import { loadMorning } from './morning-data.js';
import { amendedItems, morningProgress } from './morning-rules.js';
import { buildContent } from './content.js';
import { DailyJobsService } from './jobs.service.js';
import { dayOf, refused } from './reports.service.js';
import { hydrationOf, linesOf, shiftOf, summarise } from './rules.js';
import { correctionEntry } from './views.js';

const forbidden = (message: string) => new ForbiddenException({ code: 'FORBIDDEN', message });

@Injectable()
export class DailyAmendmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: DailyAccess,
    private readonly jobs: DailyJobsService,
    private readonly staff: StaffDirectory,
    private readonly notifications: NotificationsService,
  ) {}

  /** A report that has locked. An expired draft is finalized first. */
  private async locked(actor: Principal, id: string) {
    const report = await this.access.report(actor, id);
    if (report.status !== 'DRAFT') return report;
    if (new Date() < report.editableUntil) {
      throw refused('REPORT_OPEN', 'The report is still open. Correct it directly.');
    }
    await this.jobs.finalize(id);
    const finalized = await this.access.report(actor, id);
    // The database's clock decides; this server's may run ahead of it.
    if (finalized.status === 'DRAFT') {
      throw refused('REPORT_OPEN', 'The report is still open. Correct it directly.');
    }
    return finalized;
  }

  /**
   * Amending is an administrative power and gives no clinical one. A clinical section changes only
   * as a clinician asked, and professional classifications not at all.
   */
  private assertAllowed(
    actor: Principal,
    entry: DailyEntryInput,
    requested: DailyCategoryKey | null,
  ) {
    const info = categoryInfo(entry.category);
    if (!maySee(actor, entry.category)) throw forbidden('Your role cannot change this section.');
    if (info.fields.some((field) => field.professional && entry.data[field.name] !== undefined)) {
      throw forbidden('Classifications are corrected by a nurse or doctor in their own records.');
    }
    if (info.clinical && requested !== entry.category) {
      throw forbidden(
        'A clinical section is amended only to carry out a correction asked for by someone who records it.',
      );
    }
  }

  async amend(actor: Principal, id: string, input: DailyAmendmentInput, meta: RequestMeta) {
    await this.locked(actor, id);
    for (const category of input.refresh) {
      if (!maySee(actor, category)) throw forbidden('Your role cannot change this section.');
    }
    return this.prisma.$transaction(async (tx) => {
      await lock(tx, `drr-report.${id}`);
      const report = await this.access.report(actor, id, tx);
      if (report.version !== input.version) throw new ConflictException(versionConflict());
      const request = input.requestId
        ? await tx.dailyCorrectionRequest.findFirst({
            where: { id: input.requestId, reportId: id },
          })
        : null;
      if (input.requestId && !request) throw new NotFoundException('Correction request not found.');
      if (request && request.status !== 'OPEN') {
        throw refused('REQUEST_CLOSED', 'That request has already been decided.');
      }
      for (const entry of input.entries) {
        this.assertAllowed(actor, entry, request?.category ?? null);
      }
      const previous = await tx.dailyReportRevision.findUniqueOrThrow({
        where: {
          reportId_revisionNumber: { reportId: id, revisionNumber: report.currentRevision },
        },
      });
      const before = previous.snapshot as unknown as DailyContent;
      const day = dayOf(report);
      const amendmentId = randomUUID();
      const author = (await namesOf(tx, [actor.userId]))(actor.userId);

      let entries: DailyEntryView[] = before.entries.map((entry) => ({ ...entry }));
      // Personal care lives in the care record, so adding it means reading it again.
      const refresh = new Set<string>(input.refresh);
      const added: DailyEntryView[] = [];
      for (const entry of input.entries) {
        const observedAt = zonedInstant(day.date, entry.time, report.timezone);
        if (entry.category === 'PERSONAL_CARE') {
          if (entry.correctsId) {
            throw refused('CORRECT_AT_SOURCE', 'Correct personal care under Daily care.');
          }
          const activity = PERSONAL_CARE_ACTIVITIES.find((a) => a.value === entry.data.activity)!;
          const assistance = entry.data.assistance as 'DECLINED' | 'UNABLE' | 'NOT_APPLICABLE';
          await tx.careRecord.create({
            data: {
              residentId: report.residentId,
              careDate: report.reportDate,
              dueTime: entry.time,
              category: activity.care,
              title: activity.label,
              outcome:
                assistance === 'DECLINED'
                  ? 'REFUSED'
                  : assistance === 'UNABLE' || assistance === 'NOT_APPLICABLE'
                    ? 'NOT_DONE'
                    : 'DONE',
              assistance: entry.data.assistance as 'INDEPENDENT',
              note: entry.note,
              followUp: `Added by amendment: ${input.reason}`.slice(0, 1000),
              recordedById: actor.userId,
            },
          });
          refresh.add('PERSONAL_CARE');
          continue;
        }
        if (entry.correctsId) {
          const original = entries.find(
            (item) =>
              item.id === entry.correctsId && item.category === entry.category && !item.replaced,
          );
          if (!original) throw new NotFoundException('Entry not found.');
          original.replaced = true;
        }
        const row = await tx.dailyReportEntry.create({
          data: {
            reportId: id,
            category: entry.category,
            shift: shiftOf(entry.time),
            observedAt,
            data: entry.data as Prisma.InputJsonObject,
            note: entry.note,
            followUp: entry.followUp,
            reviewReason: entry.reviewReason || null,
            correctsId: entry.correctsId,
            amendmentId,
            recordedById: actor.userId,
            recordedByRole: actor.role,
          },
        });
        added.push({
          id: row.id,
          category: row.category,
          shift: row.shift,
          time: entry.time,
          data: entry.data,
          note: entry.note ?? null,
          followUp: entry.followUp ?? null,
          reviewReason: entry.reviewReason || null,
          by: author,
          byId: actor.userId,
          role: actor.role,
          recordedAt: row.recordedAt.toISOString(),
          correctsId: entry.correctsId ?? null,
          replaced: false,
          amendment: true,
        });
      }
      entries = [...entries, ...added].sort((a, b) => a.time.localeCompare(b.time));

      let sources: DailySourceItem[] = before.sources;
      let checks = before.checks.map((check) =>
        check.state === 'MISSED' &&
        check.key.startsWith('schedule:') &&
        added.some((e) => e.category === check.category && e.shift === check.shift)
          ? { ...check, state: 'COMPLETED' as const }
          : check,
      );
      let targetMl = before.hydration.targetMl;
      if (refresh.size) {
        const live = await buildContent(tx, day, report.editableUntil, true);
        const taken = (item: { category: string }) => refresh.has(item.category);
        const kept = (item: { category: string }) => !refresh.has(item.category);
        sources = [...sources.filter(kept), ...live.sources.filter(taken)].sort((a, b) =>
          (a.time ?? '').localeCompare(b.time ?? ''),
        );
        checks = [...checks.filter(kept), ...live.checks.filter(taken)].sort((a, b) =>
          a.time.localeCompare(b.time),
        );
        if (refresh.has('HYDRATION')) targetMl = live.hydration.targetMl;
      }
      // A revision finalized before care round fluid was counted keeps its total's basis.
      const countRoundFluid =
        before.hydration.totalMl > hydrationOf(before.entries, before.sources, null).totalMl;
      const summary = summarise({
        rounds: before.rounds,
        countRoundFluid,
        resident: before.resident,
        careTeam: before.careTeam,
        entries,
        sources,
        checks,
        targetMl,
        // Allergy statements are carried as they stood unless medication is read again.
        standingAlerts: (refresh.has('MEDICATION')
          ? (await buildContent(tx, day, report.editableUntil, true)).alerts
          : before.alerts
        ).filter((alert) => alert.category === 'MEDICATION' && alert.text.startsWith('Allergies:')),
      });
      let { morning } = before;
      if (morning && added.length) {
        const fresh = await loadMorning(tx, day, entries, report.editableUntil, true);
        const items = amendedItems(morning.items, fresh.items, added);
        morning = { ...morning, items, progress: morningProgress(items) };
      }
      // Care round records are never added by an amendment; they stay as they were finalized.
      const after: DailyContent = { ...summary, morning, rounds: before.rounds };
      const touched = new Set<string>([...refresh, ...added.map((entry) => entry.category)]);
      const changes = [...touched]
        .map((category) => ({
          category,
          before: linesOf(before, category),
          after: linesOf(after, category),
        }))
        .filter((change) => change.before.join('\n') !== change.after.join('\n'));
      if (changes.length === 0) {
        throw refused('NOTHING_CHANGED', 'Nothing differs from the current revision.');
      }
      const revision = report.currentRevision + 1;
      await tx.dailyReportRevision.create({
        data: {
          reportId: id,
          revisionNumber: revision,
          type: 'ADMINISTRATIVE_AMENDMENT',
          snapshot: after as unknown as Prisma.InputJsonObject,
          createdById: actor.userId,
        },
      });
      await tx.dailyReportAmendment.create({
        data: {
          id: amendmentId,
          reportId: id,
          previousRevision: report.currentRevision,
          newRevision: revision,
          reason: input.reason,
          changes,
          amendedById: actor.userId,
          amendedByRole: actor.role,
        },
      });
      const saved = await tx.dailyResidentReport.update({
        where: { id },
        data: {
          status: 'AMENDED',
          currentRevision: revision,
          completionPercent: after.progress.percent,
          missedCount: after.progress.missed,
          reviewStatus: 'NOT_REVIEWED',
          version: { increment: 1 },
        },
      });
      if (request) {
        await tx.dailyCorrectionRequest.update({
          where: { id: request.id },
          data: {
            status: 'APPROVED',
            reviewedById: actor.userId,
            reviewedAt: new Date(),
            resolution: input.reason,
            amendmentId,
          },
        });
      }
      await this.access.record(
        actor,
        'daily_report.amended',
        'daily_report',
        id,
        report,
        meta,
        tx,
        { amendmentId, revision: String(revision), requestId: request?.id ?? null },
      );
      return { revision, version: saved.version };
    });
  }

  // Correction requests

  async requestCorrection(
    actor: Principal,
    id: string,
    input: CorrectionRequestInput,
    meta: RequestMeta,
  ) {
    const report = await this.locked(actor, id);
    if (!mayAdd(actor, input.category)) {
      throw forbidden('Ask only about a section your role records.');
    }
    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.dailyCorrectionRequest.create({
        data: { ...input, reportId: id, requestedById: actor.userId },
      });
      await this.access.record(
        actor,
        'daily_report.correction_requested',
        'daily_correction_request',
        row.id,
        report,
        meta,
        tx,
        { reportId: id, category: input.category },
      );
      return row;
    });
    const managers = await this.prisma.user.findMany({
      where: this.staff.where(
        report.organizationId,
        report.facilityId,
        'daily_reports.amend_finalized',
      ),
      select: { id: true },
    });
    await this.notifications.send({
      userIds: managers.map((user) => user.id),
      category: 'REPORT',
      title: 'A correction to a daily report has been asked for.',
      path: 'daily-reports/corrections',
    });
    return { id: created.id };
  }

  async requests(actor: Principal, query: CorrectionQuery) {
    const where: Prisma.DailyCorrectionRequestWhereInput = {
      status: query.status,
      report: { resident: this.access.residents(actor) },
      ...(actor.permissions.has('daily_reports.amend_finalized')
        ? {}
        : { requestedById: actor.userId }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.dailyCorrectionRequest.findMany({
        where,
        include: { report: { include: { resident: named } } },
        orderBy: [{ requestedAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.dailyCorrectionRequest.count({ where }),
    ]);
    const name = await namesOf(
      this.prisma,
      rows.map((row) => row.requestedById),
    );
    return new Page(
      rows
        .filter((row) => maySee(actor, row.category))
        .map((row) =>
          correctionEntry(
            row,
            residentName(row.report.resident).name,
            fromDate(row.report.reportDate),
            name,
          ),
        ),
      total,
      query,
    );
  }

  async reject(actor: Principal, id: string, input: CorrectionRejectionInput, meta: RequestMeta) {
    const found = await this.prisma.dailyCorrectionRequest.findFirst({
      where: { id, report: { resident: this.access.residents(actor) } },
      include: { report: true },
    });
    if (!found) throw new NotFoundException('Correction request not found.');
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.dailyCorrectionRequest.updateMany({
        where: { id, status: 'OPEN' },
        data: {
          status: 'REJECTED',
          resolution: input.resolution,
          reviewedById: actor.userId,
          reviewedAt: new Date(),
        },
      });
      if (!changed.count) throw refused('REQUEST_CLOSED', 'That request has already been decided.');
      await this.access.record(
        actor,
        'daily_report.correction_rejected',
        'daily_correction_request',
        id,
        found.report,
        meta,
        tx,
        { reportId: found.reportId },
      );
    });
    await this.notifications.send({
      userIds: [found.requestedById],
      category: 'REPORT',
      title: 'A correction you asked for was not made.',
      path: 'daily-reports/corrections',
    });
    return { rejected: true };
  }
}
