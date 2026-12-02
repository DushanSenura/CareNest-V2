/** Saved and draft daily reports across days: the reports themselves, not one day's board. */
import { Injectable } from '@nestjs/common';
import type { ReportListRow } from '@carenest/types';
import type { ReportListQuery } from '@carenest/validation';
import { Page, pageArgs } from '../../common/pagination.js';
import type { Principal } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays, todayIn } from '../accommodation/state.js';
import { residentName } from '../care/common.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { DailyAccess } from './access.js';
import { buildContent } from './content.js';
import { databaseNow, dayOf } from './reports.service.js';

/** A saved report is one that has been finalized, with or without later amendments. */
const SAVED = ['FINALIZED', 'AMENDED'] as const;

@Injectable()
export class DailyBrowseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: DailyAccess,
  ) {}

  async list(actor: Principal, query: ReportListQuery) {
    const now = await databaseNow(this.prisma);
    // Without dates, the last thirty days of the first place in reach.
    const sample = await this.prisma.resident.findFirst({
      where: this.access.residents(actor),
      select: { facility: { select: { timezone: true } } },
    });
    const today = todayIn(sample?.facility.timezone ?? 'UTC', now);
    const from = query.from ?? addDays(today, -29);
    const to = query.to ?? today;
    const terms = query.search?.split(/\s+/).filter(Boolean) ?? [];
    const where: Prisma.DailyResidentReportWhereInput = {
      AND: [
        { resident: this.access.residents(actor) },
        { facilityId: query.facilityId, branchId: query.branchId },
        { reportDate: { gte: toDate(from), lte: toDate(to) } },
        query.kind === 'DRAFT' ? { status: 'DRAFT' } : { status: { in: [...SAVED] } },
        query.show === 'REVIEW' ? { reviewStatus: 'REVIEW_REQUIRED' } : {},
        query.show === 'AMENDED' ? { status: 'AMENDED' } : {},
        // Every word must match a name or the reference, of the report or the resident.
        ...terms.map((term): Prisma.DailyResidentReportWhereInput => {
          const like = { contains: term, mode: 'insensitive' as const };
          return {
            OR: [
              { reference: like },
              { resident: { firstName: like } },
              { resident: { lastName: like } },
              { resident: { preferredName: like } },
              { resident: { reference: like } },
            ],
          };
        }),
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.dailyResidentReport.findMany({
        where,
        include: {
          resident: { include: { facility: { select: { name: true } } } },
          _count: { select: { amendments: true } },
          entries: { select: { recordedById: true } },
        },
        orderBy: [
          { reportDate: query.sortOrder === 'asc' ? 'asc' : 'desc' },
          { resident: { lastName: 'asc' } },
          { id: 'asc' },
        ],
        ...pageArgs(query),
      }),
      this.prisma.dailyResidentReport.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.createdById, ...(row.reviewedById ? [row.reviewedById] : [])]),
    );
    const items: ReportListRow[] = [];
    for (const row of rows) {
      const locked = row.status !== 'DRAFT' || now >= row.editableUntil;
      // A draft's progress is worked out as it is read; a saved report's was fixed when it was saved.
      const live =
        row.status === 'DRAFT'
          ? (await buildContent(this.prisma, dayOf(row), now, false)).progress
          : null;
      items.push({
        id: row.id,
        reference: row.reference,
        date: fromDate(row.reportDate),
        resident: residentName(row.resident),
        residentReference: row.resident.reference,
        facility: row.resident.facility.name,
        status: row.status,
        locked,
        // The day has ended and the report waits to be saved by the nightly job.
        awaitingSave: row.status === 'DRAFT' && locked,
        reviewStatus: row.reviewStatus,
        percent: live ? live.percent : row.completionPercent,
        missed: live ? live.missed : row.missedCount,
        outstanding: live
          ? { pending: live.pending, overdue: live.overdue, requiresReview: live.requiresReview }
          : null,
        entries: row.entries.length,
        contributors: new Set(row.entries.map((entry) => entry.recordedById)).size,
        amendments: row._count.amendments,
        revision: row.currentRevision,
        startedBy: names(row.createdById),
        reviewedBy: row.reviewedById ? names(row.reviewedById) : null,
        lastSavedAt: row.updatedAt.toISOString(),
        savedAt: row.finalizedAt?.toISOString() ?? null,
        editableUntil: row.editableUntil.toISOString(),
      });
    }
    return new Page(items, total, query);
  }
}
