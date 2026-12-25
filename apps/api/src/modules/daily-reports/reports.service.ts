/** Starting, filling in, reading and listing daily reports. */
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  DailyBoard,
  DailyContent,
  DailyReportDetail,
  DailyScheduleEntry,
} from '@carenest/types';
import {
  type CreateDailyReportInput,
  categoryInfo,
  type DailyBoardQuery,
  type DailyCategoryKey,
  type DailyDraftInput,
  type DailyEntryInput,
  type DailyMarkInput,
  morningActivity,
  type MorningDraftInput,
  type DailyReviewInput,
  type DailyScheduleInput,
  type HistoryQuery,
  PERSONAL_CARE_ACTIVITIES,
} from '@carenest/validation';
import { runOnce } from '../../common/idempotency.js';
import { Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { DailyResidentReport, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays, todayIn } from '../accommodation/state.js';
import { named, residentName } from '../care/common.js';
import { presentOn } from '../care/schedule.js';
import { ENDED, OCCUPYING } from '../residents/access.js';
import { lock } from '../residents/facility.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { zonedInstant } from '../scheduling/time.js';
import {
  contributesAs,
  DailyAccess,
  filterChanges,
  filterContent,
  mayAdd,
  visibleCategories,
} from './access.js';
import { allergyWarnings } from '../clinical/allergy-warnings.js';
import { buildContent, type ReportDay } from './content.js';
import { loadMorning } from './morning-data.js';
import { renderDailyReport } from './pdf.js';
import { correctionEntry } from './views.js';
import { DailyJobsService } from './jobs.service.js';
import { deadlineOf, shiftOf } from './rules.js';

/** Clocks differ a little; an observation cannot otherwise lie in the future. */
const CLOCK_SLACK_MS = 5 * 60_000;

export const refused = (code: string, message: string) => new ConflictException({ code, message });
const invalid = (path: string, message: string) =>
  new BadRequestException({ code: 'VALIDATION_FAILED', message, details: [{ path, message }] });

export const dayOf = (report: DailyResidentReport): ReportDay => ({
  id: report.id,
  residentId: report.residentId,
  date: fromDate(report.reportDate),
  timezone: report.timezone,
});

/** The database clock decides, so that no application server can keep a report open. */
export async function databaseNow(db: Prisma.TransactionClient): Promise<Date> {
  const [row] = await db.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
  return row!.now;
}

const CARE_OUTCOME = {
  DECLINED: 'REFUSED',
  UNABLE: 'NOT_DONE',
  NOT_APPLICABLE: 'NOT_DONE',
} as const;

@Injectable()
export class DailyReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: DailyAccess,
    private readonly jobs: DailyJobsService,
  ) {}

  async create(actor: Principal, input: CreateDailyReportInput, meta: RequestMeta) {
    const resident = await this.access.resident(actor, input.residentId);
    if (!(OCCUPYING as readonly string[]).includes(resident.status)) {
      throw refused('NOT_RESIDENT', 'A report is started only for a current resident.');
    }
    const timezone = resident.facility.timezone;
    const result = await this.prisma.$transaction(async (tx) => {
      const date = todayIn(timezone, await databaseNow(tx));
      await lock(tx, `drr.${resident.id}.${date}`);
      const earlier = await tx.dailyResidentReport.findUnique({
        where: { residentId_reportDate: { residentId: resident.id, reportDate: toDate(date) } },
      });
      // Two people starting the same day reach the same report.
      if (earlier) return { id: earlier.id, created: false, editableUntil: earlier.editableUntil };
      const row = await tx.dailyResidentReport.create({
        data: {
          reference: `DRR-${date.replaceAll('-', '')}-${resident.reference}`,
          organizationId: resident.organizationId,
          facilityId: resident.facilityId,
          branchId: resident.branchId,
          residentId: resident.id,
          reportDate: toDate(date),
          timezone,
          editableUntil: deadlineOf(date, timezone),
          createdById: actor.userId,
        },
      });
      await this.access.record(
        actor,
        'daily_report.created',
        'daily_report',
        row.id,
        row,
        meta,
        tx,
        { residentId: resident.id, date },
      );
      return { id: row.id, created: true, editableUntil: row.editableUntil };
    });
    if (result.created) await this.jobs.schedule(result.id, result.editableUntil);
    return { id: result.id, created: result.created };
  }

  /** Locks the report and confirms it can still be written to. */
  private async open(tx: Prisma.TransactionClient, actor: Principal, id: string) {
    await this.access.report(actor, id, tx);
    await lock(tx, `drr-report.${id}`);
    const report = await this.access.report(actor, id, tx);
    const now = await databaseNow(tx);
    if (report.status !== 'DRAFT' || now >= report.editableUntil) {
      throw refused(
        'REPORT_LOCKED',
        'This day has ended and the report is locked. Ask a manager for an amendment.',
      );
    }
    return { report, now };
  }

  private assertContributor(actor: Principal, input: DailyEntryInput) {
    if (!mayAdd(actor, input.category)) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Your role does not record this section.',
      });
    }
    const professional = categoryInfo(input.category).fields.some(
      (field) => field.professional && input.data[field.name] !== undefined,
    );
    if (professional && !contributesAs(actor, 'nursing') && !contributesAs(actor, 'medical')) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'A nurse or doctor records the classification.',
      });
    }
  }

  async addEntry(
    actor: Principal,
    id: string,
    input: DailyEntryInput,
    key: string | undefined,
    meta: RequestMeta,
  ) {
    this.assertContributor(actor, input);
    const target = await this.access.report(actor, id);
    if (input.category === 'MORNING') {
      await this.access.morningResident(actor, target.residentId);
    }
    return runOnce(
      this.prisma,
      actor.userId,
      key,
      `daily-report.entry.${id}`,
      input,
      async (tx) => {
        const { report, now } = await this.open(tx, actor, id);
        const date = fromDate(report.reportDate);
        const observedAt = zonedInstant(date, input.time, report.timezone);
        if (observedAt.getTime() > now.getTime() + CLOCK_SLACK_MS) {
          throw invalid('time', 'That time has not come yet.');
        }
        if (input.correctsId) {
          const original = await tx.dailyReportEntry.findFirst({
            where: { id: input.correctsId, reportId: id, category: input.category },
            include: { correctedBy: { select: { id: true } } },
          });
          if (!original) throw new NotFoundException('Entry not found.');
          if (original.recordedById !== actor.userId) {
            throw new ForbiddenException({
              code: 'FORBIDDEN',
              message: 'You can correct only your own entries.',
            });
          }
          if (original.correctedBy) {
            throw refused(
              'ALREADY_CORRECTED',
              'This entry was already corrected. Correct the newest.',
            );
          }
        }
        const planned =
          input.category === 'MORNING' ? await this.morningPlan(tx, actor, report, now, input) : {};
        let entryId: string;
        if (input.category === 'PERSONAL_CARE') {
          // Personal care has one home: the daily care record.
          if (input.correctsId)
            throw invalid('correctsId', 'Correct personal care under Daily care.');
          const activity = PERSONAL_CARE_ACTIVITIES.find((a) => a.value === input.data.activity)!;
          const assistance = input.data.assistance as keyof typeof CARE_OUTCOME;
          const row = await tx.careRecord.create({
            data: {
              residentId: report.residentId,
              careDate: report.reportDate,
              dueTime: input.time,
              category: activity.care,
              title: activity.label,
              outcome: CARE_OUTCOME[assistance] ?? 'DONE',
              assistance,
              note: input.note,
              followUp:
                [input.followUp, input.reviewReason && `Review: ${input.reviewReason}`]
                  .filter(Boolean)
                  .join(' · ')
                  .slice(0, 1000) || null,
              recordedById: actor.userId,
            },
          });
          entryId = row.id;
        } else {
          const row = await tx.dailyReportEntry.create({
            data: {
              reportId: id,
              category: input.category,
              shift: shiftOf(input.time),
              observedAt,
              data: input.data as Prisma.InputJsonObject,
              note: input.note,
              followUp: input.followUp,
              reviewReason: input.reviewReason || null,
              correctsId: input.correctsId,
              recordedById: actor.userId,
              recordedByRole: actor.role,
              ...planned,
            },
          });
          entryId = row.id;
        }
        // The morning keeps one draft for all its activities; its form tidies it itself.
        if (input.category !== 'MORNING') {
          await tx.dailyEntryDraft.deleteMany({
            where: { reportId: id, userId: actor.userId, category: input.category },
          });
        }
        const saved = await tx.dailyResidentReport.update({
          where: { id },
          data: {
            version: { increment: 1 },
            // New content needs looking at again.
            reviewStatus: input.reviewReason
              ? 'REVIEW_REQUIRED'
              : report.reviewStatus === 'REVIEWED'
                ? 'NOT_REVIEWED'
                : undefined,
          },
        });
        await this.access.record(
          actor,
          input.correctsId ? 'daily_report.entry_corrected' : 'daily_report.entry_added',
          'daily_report',
          id,
          report,
          meta,
          tx,
          { entryId, category: input.category },
        );
        return { id: entryId, version: saved.version, savedAt: saved.updatedAt.toISOString() };
      },
    );
  }

  /**
   * Refuses an accidental second record of an activity, and returns what the resident's plans
   * asked for, which is kept with the entry.
   */
  private async morningPlan(
    tx: Prisma.TransactionClient,
    actor: Principal,
    report: DailyResidentReport,
    now: Date,
    input: DailyEntryInput,
  ) {
    const activity = morningActivity(input.data.activity)!;
    const same = await tx.dailyReportEntry.findMany({
      where: {
        reportId: report.id,
        category: 'MORNING',
        data: { path: ['activity'], equals: activity.key },
      },
      include: { correctedBy: { select: { id: true } } },
    });
    if (input.correctsId && !same.some((row) => row.id === input.correctsId)) {
      throw invalid('correctsId', 'A correction replaces an entry of the same activity.');
    }
    const own = same.some(
      (row) => !row.correctedBy && row.recordedById === actor.userId && row.id !== input.correctsId,
    );
    if (!activity.repeatable && own) {
      throw refused(
        'ALREADY_RECORDED',
        'You have already recorded this activity. Change that entry instead.',
      );
    }
    const { items, support } = await loadMorning(tx, dayOf(report), [], now, false);
    const item = items.find((candidate) => candidate.key === activity.key);
    return {
      scheduledTime: item?.time ?? null,
      requiredAssistance: item?.planned ?? null,
      supportPlanNumber: support?.number ?? null,
    };
  }

  /** The Morning Session's private draft. An empty one is removed. */
  async saveMorningDraft(actor: Principal, id: string, input: MorningDraftInput) {
    if (!mayAdd(actor, 'MORNING')) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Your role does not record this section.',
      });
    }
    const target = await this.access.report(actor, id);
    await this.access.morningResident(actor, target.residentId);
    return this.prisma.$transaction(async (tx) => {
      await this.open(tx, actor, id);
      const key = { reportId: id, userId: actor.userId, category: 'MORNING' as const, period: '' };
      if (Object.keys(input.forms).length === 0) {
        await tx.dailyEntryDraft.deleteMany({ where: key });
        return { savedAt: new Date().toISOString() };
      }
      const row = await tx.dailyEntryDraft.upsert({
        where: { reportId_userId_category_period: key },
        create: { ...key, value: input as Prisma.InputJsonObject },
        update: { value: input as Prisma.InputJsonObject },
      });
      return { savedAt: row.savedAt.toISOString() };
    });
  }

  /** Keeps an unfinished form on the server, so that nothing is left in the browser. */
  async saveDraft(
    actor: Principal,
    id: string,
    category: DailyCategoryKey,
    input: DailyDraftInput,
  ) {
    if (!mayAdd(actor, category)) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Your role does not record this section.',
      });
    }
    if (category === 'MORNING') throw invalid('category', 'Use the morning draft.');
    return this.prisma.$transaction(async (tx) => {
      await this.open(tx, actor, id);
      const key = { reportId: id, userId: actor.userId, category, period: '' };
      const row = await tx.dailyEntryDraft.upsert({
        where: { reportId_userId_category_period: key },
        create: { ...key, value: input as Prisma.InputJsonObject },
        update: { value: input as Prisma.InputJsonObject },
      });
      return { savedAt: row.savedAt.toISOString() };
    });
  }

  async discardDraft(actor: Principal, id: string, category: DailyCategoryKey) {
    await this.access.report(actor, id);
    await this.prisma.dailyEntryDraft.deleteMany({
      where: { reportId: id, userId: actor.userId, category },
    });
    return { discarded: true };
  }

  async mark(actor: Principal, id: string, input: DailyMarkInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const { report, now } = await this.open(tx, actor, id);
      const content = await buildContent(tx, dayOf(report), now, false);
      const check = content.checks.find((item) => item.key === input.checkKey);
      if (!check) throw new NotFoundException('Check not found.');
      if (!mayAdd(actor, check.category as DailyEntryInput['category'])) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Your role does not record this section.',
        });
      }
      await tx.dailyCheckMark.create({
        data: { reportId: id, ...input, recordedById: actor.userId },
      });
      const saved = await tx.dailyResidentReport.update({
        where: { id },
        data: {
          version: { increment: 1 },
          reviewStatus: input.status === 'REQUIRES_REVIEW' ? 'REVIEW_REQUIRED' : undefined,
        },
      });
      await this.access.record(
        actor,
        'daily_report.check_marked',
        'daily_report',
        id,
        report,
        meta,
        tx,
        { check: input.checkKey, status: input.status },
      );
      return { version: saved.version, savedAt: saved.updatedAt.toISOString() };
    });
  }

  /** A reviewer's note about the report. It is not a clinical sign-off and changes no content. */
  async review(actor: Principal, id: string, input: DailyReviewInput, meta: RequestMeta) {
    await this.access.report(actor, id);
    return this.prisma.$transaction(async (tx) => {
      await lock(tx, `drr-report.${id}`);
      const report = await this.access.report(actor, id, tx);
      if (report.version !== input.version) throw new ConflictException(versionConflict());
      const saved = await tx.dailyResidentReport.update({
        where: { id },
        data: {
          reviewStatus: input.status,
          reviewNote: input.note || null,
          reviewedById: actor.userId,
          reviewedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.access.record(
        actor,
        'daily_report.reviewed',
        'daily_report',
        id,
        report,
        meta,
        tx,
        { status: input.status },
      );
      return { version: saved.version };
    });
  }

  /** The content of a stored revision, or the live draft. */
  async contentOf(report: DailyResidentReport, revision?: number): Promise<DailyContent> {
    if (report.status === 'DRAFT') {
      return buildContent(this.prisma, dayOf(report), new Date(), false);
    }
    const row = await this.prisma.dailyReportRevision.findUnique({
      where: {
        reportId_revisionNumber: {
          reportId: report.id,
          revisionNumber: revision ?? report.currentRevision,
        },
      },
    });
    if (!row) throw new NotFoundException('Revision not found.');
    return row.snapshot as unknown as DailyContent;
  }

  async detail(
    actor: Principal,
    id: string,
    meta: RequestMeta,
    revision?: number,
  ): Promise<DailyReportDetail> {
    let report = await this.access.report(actor, id);
    // Finalize on sight if the jobs have not reached it yet.
    if (report.status === 'DRAFT' && new Date() >= report.editableUntil) {
      await this.jobs.finalize(id);
      report = await this.access.report(actor, id);
    }
    if (revision !== undefined && report.status === 'DRAFT') {
      throw new NotFoundException('Revision not found.');
    }
    const content = await this.contentOf(report, revision);
    const open = report.status === 'DRAFT' && new Date() < report.editableUntil;
    const drafts = open
      ? await this.prisma.dailyEntryDraft.findMany({
          where: { reportId: id, userId: actor.userId, category: { not: 'MORNING' } },
        })
      : [];
    const [revisions, amendments, requests, organization, facility, branch] = [
      await this.prisma.dailyReportRevision.findMany({
        where: { reportId: id },
        orderBy: { revisionNumber: 'asc' },
        select: { revisionNumber: true, type: true, createdAt: true, createdById: true },
      }),
      await this.prisma.dailyReportAmendment.findMany({
        where: { reportId: id },
        orderBy: { newRevision: 'asc' },
      }),
      await this.prisma.dailyCorrectionRequest.findMany({
        where: {
          reportId: id,
          // Others see only what they asked for themselves.
          ...(actor.permissions.has('daily_reports.amend_finalized')
            ? {}
            : { requestedById: actor.userId }),
        },
        orderBy: { requestedAt: 'asc' },
      }),
      await this.prisma.organization.findUniqueOrThrow({ where: { id: report.organizationId } }),
      await this.prisma.facility.findUniqueOrThrow({ where: { id: report.facilityId } }),
      report.branchId
        ? await this.prisma.branch.findUnique({ where: { id: report.branchId } })
        : null,
    ];
    const name = await namesOf(
      this.prisma,
      [
        report.reviewedById,
        ...revisions.map((r) => r.createdById),
        ...amendments.map((a) => a.amendedById),
        ...requests.map((r) => r.requestedById),
      ].filter((value): value is string => !!value),
    );
    const may = (permission: Parameters<Principal['permissions']['has']>[0]) =>
      actor.permissions.has(permission);
    const visible = visibleCategories(actor);
    const person = await this.prisma.resident.findUniqueOrThrow({
      where: { id: report.residentId },
      select: { careRequirements: true, mobilityNeeds: true, dietaryRequirements: true },
    });
    // Care details follow the resident record's own permission.
    const care = may('residents.read');
    const profile = {
      careRequirements: care ? person.careRequirements : null,
      mobilityNeeds: care ? person.mobilityNeeds : null,
      dietaryRequirements: care ? person.dietaryRequirements : null,
      allergies: may('allergies.read')
        ? (await allergyWarnings(this.prisma, [report.residentId]))(report.residentId)
        : null,
    };
    await this.access.record(actor, 'daily_report.viewed', 'daily_report', id, report, meta);
    return {
      id,
      reference: report.reference,
      residentId: report.residentId,
      date: fromDate(report.reportDate),
      timezone: report.timezone,
      status: report.status,
      locked: !open,
      editableUntil: report.editableUntil.toISOString(),
      lastSavedAt: report.updatedAt.toISOString(),
      finalizedAt: report.finalizedAt?.toISOString() ?? null,
      revision: revision ?? report.currentRevision,
      version: report.version,
      review: {
        status: report.reviewStatus,
        by: report.reviewedById ? name(report.reviewedById) : null,
        note: report.reviewNote,
      },
      organization: organization.name,
      facility: facility.name,
      branch: branch?.name ?? null,
      content: filterContent(actor, content),
      profile,
      drafts: drafts.map((row) => ({
        category: row.category,
        value: row.value as Record<string, unknown>,
        savedAt: row.savedAt.toISOString(),
      })),
      visible,
      may: {
        add: open ? visible.filter((category) => mayAdd(actor, category)) : [],
        mark: open && visible.some((category) => mayAdd(actor, category)),
        review: may('daily_reports.review'),
        amend: !open && may('daily_reports.amend_finalized'),
        requestCorrection: !open && may('daily_reports.request_amendment'),
        export: may('daily_reports.export'),
        schedule: may('daily_reports.schedule'),
      },
      revisions: revisions.map((row) => ({
        number: row.revisionNumber,
        type: row.type,
        at: row.createdAt.toISOString(),
        by: row.createdById ? name(row.createdById) : 'System',
      })),
      amendments: amendments.map((row) => ({
        id: row.id,
        revision: row.newRevision,
        reason: row.reason,
        by: name(row.amendedById),
        role: row.amendedByRole,
        at: row.amendedAt.toISOString(),
        changes: filterChanges(
          actor,
          row.changes as unknown as DailyReportDetail['amendments'][number]['changes'],
        ),
      })),
      requests: requests
        .filter((row) => visible.includes(row.category))
        .map((row) =>
          correctionEntry(row, content.resident.name, fromDate(report.reportDate), name),
        ),
    };
  }

  /** The report as the caller sees it, on paper. */
  async export(actor: Principal, id: string, revision: number | undefined, meta: RequestMeta) {
    const report = await this.detail(actor, id, meta, revision);
    const preparedAt = new Date();
    const data = await renderDailyReport({
      report,
      preparedBy: (await namesOf(this.prisma, [actor.userId]))(actor.userId),
      preparedAt,
    });
    const stored = await this.access.report(actor, id);
    await this.access.record(
      actor,
      'daily_report.exported',
      'daily_report',
      id,
      stored,
      meta,
      undefined,
      { revision: String(report.revision), status: report.status },
    );
    return { data, fileName: `${report.reference}-r${report.revision}.pdf` };
  }

  /** Residents and where their report for one day stands. Missing reports are listed, not made. */
  async board(actor: Principal, query: DailyBoardQuery): Promise<DailyBoard> {
    const scope: Prisma.ResidentWhereInput = {
      AND: [
        this.access.residents(actor),
        { facilityId: query.facilityId, branchId: query.branchId },
      ],
    };
    const first = await this.prisma.resident.findFirst({
      where: scope,
      select: { facility: { select: { timezone: true } } },
    });
    const today = todayIn(first?.facility.timezone ?? 'UTC');
    const date = query.date ?? today;
    const on = toDate(date);
    const status =
      query.show === 'DRAFT' || query.show === 'FINALIZED' || query.show === 'AMENDED'
        ? { status: query.show }
        : query.show === 'INCOMPLETE'
          ? { missedCount: { gt: 0 } }
          : query.show === 'REVIEW'
            ? { reviewStatus: 'REVIEW_REQUIRED' as const }
            : null;
    // Every word must match a name, the reference, or the room or bed occupied that day.
    const terms = query.search?.split(/\s+/).filter(Boolean) ?? [];
    const occupied = { startsOn: { lte: on }, OR: [{ endsOn: null }, { endsOn: { gt: on } }] };
    const matching = terms.map((term): Prisma.ResidentWhereInput => {
      const like = { contains: term, mode: 'insensitive' as const };
      return {
        OR: [
          { firstName: like },
          { lastName: like },
          { preferredName: like },
          { reference: like },
          {
            bedAllocations: {
              some: {
                AND: [occupied, { bed: { OR: [{ label: like }, { room: { number: like } }] } }],
              },
            },
          },
        ],
      };
    });
    // The room or floor occupied that day.
    const bedFilter: Prisma.ResidentWhereInput[] =
      query.buildingId || query.floorId
        ? [
            {
              bedAllocations: {
                some: {
                  AND: [
                    occupied,
                    {
                      bed: {
                        room: {
                          floorId: query.floorId,
                          floor: query.buildingId ? { buildingId: query.buildingId } : undefined,
                        },
                      },
                    },
                  ],
                },
              },
            },
          ]
        : [];
    const present: Prisma.ResidentWhereInput = {
      AND: [scope, { status: { in: [...OCCUPYING] }, admittedOn: { lte: on } }],
    };
    const [residents, notStarted, created, drafts] = await this.prisma.$transaction([
      this.prisma.resident.count({ where: present }),
      this.prisma.resident.count({
        where: { AND: [present, { dailyResidentReports: { none: { reportDate: on } } }] },
      }),
      this.prisma.dailyResidentReport.count({ where: { reportDate: on, resident: scope } }),
      this.prisma.dailyResidentReport.count({
        where: { reportDate: on, status: 'DRAFT', resident: scope },
      }),
    ]);
    const where: Prisma.ResidentWhereInput = {
      AND: [
        scope,
        ...matching,
        ...bedFilter,
        status
          ? { dailyResidentReports: { some: { reportDate: on, ...status } } }
          : query.show === 'MISSING'
            ? {
                status: { in: [...OCCUPYING] },
                admittedOn: { lte: on },
                dailyResidentReports: { none: { reportDate: on } },
              }
            : {
                OR: [
                  { status: { in: [...OCCUPYING] }, admittedOn: { lte: on } },
                  { dailyResidentReports: { some: { reportDate: on } } },
                ],
              },
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.resident.findMany({
        where,
        include: {
          facility: { select: { name: true } },
          branch: { select: { name: true } },
          bedAllocations: {
            where: { startsOn: { lte: on }, OR: [{ endsOn: null }, { endsOn: { gt: on } }] },
            include: {
              bed: { include: { room: { include: { floor: { include: { building: true } } } } } },
            },
            take: 1,
          },
          dailyResidentReports: {
            where: { reportDate: on },
            include: {
              entries: { select: { recordedById: true, recordedAt: true } },
              _count: { select: { amendments: true } },
            },
          },
        },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.resident.count({ where }),
    ]);
    // Care round records are care recorded that day as much as report entries are.
    const roundRows = await this.prisma.careRoundRecord.findMany({
      where: {
        residentId: { in: rows.map((row) => row.id) },
        observedAt: {
          gte: zonedInstant(date, '00:00', first?.facility.timezone ?? 'UTC'),
          lt: deadlineOf(date, first?.facility.timezone ?? 'UTC'),
        },
      },
      select: { residentId: true, recordedById: true, recordedAt: true },
    });
    const recordedFor = (row: (typeof rows)[number]) => [
      ...(row.dailyResidentReports[0]?.entries ?? []),
      ...roundRows.filter((item) => item.residentId === row.id),
    ];
    const latest = rows.map((row) =>
      recordedFor(row).reduce<{ at: Date; by: string } | null>(
        (last, entry) =>
          !last || entry.recordedAt > last.at
            ? { at: entry.recordedAt, by: entry.recordedById }
            : last,
        null,
      ),
    );
    const names = await namesOf(
      this.prisma,
      latest.flatMap((item) => (item ? [item.by] : [])),
    );
    const buildings = await this.prisma.building.findMany({
      where: {
        organizationId: actor.scope.organizationId ?? undefined,
        facilityId: query.facilityId ?? actor.scope.facilityId ?? undefined,
        status: 'ACTIVE',
        ...(query.branchId || actor.scope.branchId
          ? { OR: [{ branchId: null }, { branchId: query.branchId ?? actor.scope.branchId }] }
          : {}),
      },
      select: {
        id: true,
        name: true,
        floors: { select: { id: true, name: true }, orderBy: { level: 'asc' } },
      },
      orderBy: { name: 'asc' },
    });
    const items: DailyBoard['rows'] = [];
    for (const [index, row] of rows.entries()) {
      const report = row.dailyResidentReports[0];
      const bed = row.bedAllocations[0]?.bed;
      // A draft's progress is worked out as it is read.
      const live =
        report?.status === 'DRAFT'
          ? (await buildContent(this.prisma, dayOf(report), new Date(), false)).progress
          : null;
      const born = fromDate(row.dateOfBirth);
      items.push({
        id: row.id,
        resident: residentName(row),
        reference: row.reference,
        age:
          Number(date.slice(0, 4)) -
          Number(born.slice(0, 4)) -
          (date.slice(5) < born.slice(5) ? 1 : 0),
        facility: row.facility.name,
        branch: row.branch?.name ?? null,
        room: bed ? `${bed.room.number} · ${bed.label}` : null,
        building: bed?.room.floor.building.name ?? null,
        floor: bed?.room.floor.name ?? null,
        lastActivity: latest[index]
          ? { at: latest[index].at.toISOString(), by: names(latest[index].by) }
          : null,
        report: report
          ? {
              id: report.id,
              status: report.status,
              locked: report.status !== 'DRAFT' || new Date() >= report.editableUntil,
              reviewStatus: report.reviewStatus,
              percent: live ? live.percent : report.completionPercent,
              missed: live ? live.missed : report.missedCount,
              contributors: new Set(recordedFor(row).map((entry) => entry.recordedById)).size,
              lastSavedAt: report.updatedAt.toISOString(),
              amendments: report._count.amendments,
              outstanding: live
                ? {
                    pending: live.pending,
                    overdue: live.overdue,
                    requiresReview: live.requiresReview,
                  }
                : null,
            }
          : null,
      });
    }
    return {
      date,
      mayCreate: actor.permissions.has('daily_reports.create') && date === today,
      counts: { residents, created, drafts, notStarted },
      buildings,
      rows: items,
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  /** A resident's reports, newest first. */
  async history(actor: Principal, residentId: string, query: HistoryQuery) {
    await this.access.resident(actor, residentId);
    const where: Prisma.DailyResidentReportWhereInput = {
      residentId,
      reportDate: {
        gte: query.from ? toDate(query.from) : undefined,
        lte: query.to ? toDate(query.to) : undefined,
      },
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.dailyResidentReport.findMany({
        where,
        include: { resident: named, _count: { select: { amendments: true } } },
        orderBy: { reportDate: 'desc' },
        ...pageArgs(query),
      }),
      this.prisma.dailyResidentReport.count({ where }),
    ]);
    return new Page(
      rows.map((row) => ({
        id: row.id,
        reference: row.reference,
        date: fromDate(row.reportDate),
        status: row.status,
        reviewStatus: row.reviewStatus,
        percent: row.completionPercent,
        missed: row.missedCount,
        amendments: row._count.amendments,
        lastSavedAt: row.updatedAt.toISOString(),
      })),
      total,
      query,
    );
  }

  /** Days on which a resident was present but no report exists. */
  async missingDays(actor: Principal, residentId: string, days = 14): Promise<string[]> {
    const resident = await this.access.resident(actor, residentId);
    const today = todayIn(resident.facility.timezone);
    const history = (
      await this.prisma.residentStatusHistory.findMany({ where: { residentId } })
    ).map((item) => ({ ...item, effectiveOn: fromDate(item.effectiveOn) }));
    const reports = await this.prisma.dailyResidentReport.findMany({
      where: { residentId, reportDate: { gte: toDate(addDays(today, -days)) } },
      select: { reportDate: true },
    });
    const have = new Set(reports.map((row) => fromDate(row.reportDate)));
    // The module began when its first report was started; earlier days are not "missing".
    const begun = await this.prisma.dailyResidentReport.findFirst({
      where: { organizationId: resident.organizationId },
      orderBy: { reportDate: 'asc' },
      select: { reportDate: true },
    });
    if (!begun) return [];
    return Array.from({ length: days }, (_, i) => addDays(today, -(i + 1))).filter(
      (day) => day >= fromDate(begun.reportDate) && !have.has(day) && presentOn(history, day),
    );
  }

  // Scheduled checks beyond the care plan

  async schedules(actor: Principal, residentId: string): Promise<DailyScheduleEntry[]> {
    await this.access.resident(actor, residentId);
    const rows = await this.prisma.dailyReportSchedule.findMany({
      where: { residentId },
      orderBy: [{ time: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id,
      category: row.category,
      title: row.title,
      time: row.time,
      weekdays: row.weekdays,
      from: fromDate(row.effectiveFrom),
      until: row.effectiveUntil && fromDate(row.effectiveUntil),
    }));
  }

  async addSchedule(
    actor: Principal,
    residentId: string,
    input: DailyScheduleInput,
    meta: RequestMeta,
  ) {
    const resident = await this.access.resident(actor, residentId);
    if ((ENDED as readonly string[]).includes(resident.status)) {
      throw refused('RESIDENCY_ENDED', 'This residency has ended.');
    }
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.dailyReportSchedule.create({
        data: {
          ...input,
          residentId,
          effectiveFrom: toDate(todayIn(resident.facility.timezone)),
          createdById: actor.userId,
        },
      });
      await this.access.record(
        actor,
        'daily_report.schedule_added',
        'daily_report_schedule',
        row.id,
        resident,
        meta,
        tx,
        { residentId, category: input.category },
      );
      return { id: row.id };
    });
  }

  /** The check stops being expected from today. Earlier reports keep it. */
  async endSchedule(actor: Principal, id: string, meta: RequestMeta) {
    const row = await this.prisma.dailyReportSchedule.findFirst({
      where: { id, resident: this.access.residents(actor) },
    });
    if (!row) throw new NotFoundException('Check not found.');
    if (row.effectiveUntil) throw refused('ALREADY_ENDED', 'This check has already ended.');
    const resident = await this.access.resident(actor, row.residentId);
    await this.prisma.$transaction(async (tx) => {
      await tx.dailyReportSchedule.update({
        where: { id },
        data: { effectiveUntil: toDate(todayIn(resident.facility.timezone)) },
      });
      await this.access.record(
        actor,
        'daily_report.schedule_ended',
        'daily_report_schedule',
        id,
        resident,
        meta,
        tx,
        { residentId: row.residentId },
      );
    });
    return { ended: true };
  }
}
