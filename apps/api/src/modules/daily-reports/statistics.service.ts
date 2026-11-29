/** Counts of reports started, locked and waiting. Counted from the records, never estimated. */
import { Injectable } from '@nestjs/common';
import type { DailyStatistics } from '@carenest/types';
import type { DailyStatisticsQuery } from '@carenest/validation';
import type { Principal } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays, todayIn } from '../accommodation/state.js';
import { OCCUPYING, residentScope } from '../residents/access.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { needsGrant } from './access.js';

@Injectable()
export class DailyStatisticsService {
  constructor(private readonly prisma: PrismaService) {}

  async statistics(actor: Principal, query: DailyStatisticsQuery): Promise<DailyStatistics> {
    // A platform administrator sees totals only: no resident or staff member is named.
    const platform = needsGrant(actor);
    const scope: Prisma.ResidentWhereInput = platform ? {} : residentScope(actor);
    const residents = await this.prisma.resident.findMany({
      where: { AND: [scope, { admittedOn: { not: null } }] },
      select: {
        id: true,
        status: true,
        admittedOn: true,
        endedOn: true,
        facility: { select: { name: true, timezone: true } },
      },
    });
    const to = query.to ?? todayIn(residents[0]?.facility.timezone ?? 'UTC');
    const dates = Array.from({ length: query.days }, (_, i) => addDays(to, i - query.days + 1));
    const reports = await this.prisma.dailyResidentReport.findMany({
      where: { resident: scope, reportDate: { gte: toDate(dates[0]!), lte: toDate(to) } },
      select: {
        id: true,
        residentId: true,
        reportDate: true,
        status: true,
        reviewStatus: true,
        missedCount: true,
      },
    });
    const expected = (date: string) =>
      residents.filter((resident) => {
        if (fromDate(resident.admittedOn!) > date) return false;
        if (resident.endedOn) return fromDate(resident.endedOn) >= date;
        return (OCCUPYING as readonly string[]).includes(resident.status);
      });
    const days = dates.map((date) => {
      const own = reports.filter((report) => fromDate(report.reportDate) === date);
      const present = expected(date);
      const have = new Set(own.map((report) => report.residentId));
      return {
        date,
        residents: present.length,
        created: own.length,
        missing: present.filter((resident) => !have.has(resident.id)).length,
        draft: own.filter((r) => r.status === 'DRAFT').length,
        finalized: own.filter((r) => r.status === 'FINALIZED').length,
        amended: own.filter((r) => r.status === 'AMENDED').length,
        incomplete: own.filter((r) => (r.missedCount ?? 0) > 0).length,
        needingReview: own.filter((r) => r.reviewStatus === 'REVIEW_REQUIRED').length,
      };
    });
    const today = new Set(
      reports.filter((r) => fromDate(r.reportDate) === to).map((r) => r.residentId),
    );
    const facilities = new Map<string, { residents: number; created: number }>();
    for (const resident of expected(to)) {
      const row = facilities.get(resident.facility.name) ?? { residents: 0, created: 0 };
      row.residents += 1;
      row.created += today.has(resident.id) ? 1 : 0;
      facilities.set(resident.facility.name, row);
    }
    const entries = platform
      ? []
      : await this.prisma.dailyReportEntry.groupBy({
          by: ['recordedById'],
          where: { reportId: { in: reports.map((report) => report.id) } },
          _count: { _all: true },
        });
    const name = await namesOf(
      this.prisma,
      entries.map((row) => row.recordedById),
    );
    return {
      days,
      byFacility: platform ? [] : [...facilities].map(([facility, row]) => ({ facility, ...row })),
      contributors: entries
        .map((row) => ({ name: name(row.recordedById), entries: row._count._all }))
        .sort((a, b) => b.entries - a.entries || a.name.localeCompare(b.name))
        .slice(0, 10),
    };
  }
}
