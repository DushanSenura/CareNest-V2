/** The care timeline: one resident's day, drawn from every place care is recorded. */
import { Injectable } from '@nestjs/common';
import type { TimelineEvent, TimelineView } from '@carenest/types';
import {
  categoryInfo,
  type DailyCategoryKey,
  describeDailyData,
  roundActivity,
  roundTitle,
  type TimelineQuery,
} from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays, todayIn } from '../accommodation/state.js';
import { residentName } from '../care/common.js';
import { namesOf, toDate } from '../residents/records.js';
import { localParts, zonedInstant } from '../scheduling/time.js';
import { contributesAs, DailyAccess, filterContent } from './access.js';
import { buildContent } from './content.js';
import { databaseNow } from './reports.service.js';
import { detailOf } from './rounds-rules.js';
import { supersededRounds } from './intake.js';
import { deadlineOf } from './rules.js';

const NO_REPORT = '00000000-0000-0000-0000-000000000000';
const words = (value: string) =>
  value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ');

/** Statuses that matter at a glance; plain completion needs no badge. */
const NOTABLE = ['DECLINED', 'UNABLE', 'REQUIRES_REVIEW', 'PARTIALLY_COMPLETED', 'MISSED'];

@Injectable()
export class DailyTimelineService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: DailyAccess,
  ) {}

  async view(
    actor: Principal,
    residentId: string,
    query: TimelineQuery,
    meta: RequestMeta,
  ): Promise<TimelineView> {
    const resident = await this.access.resident(actor, residentId);
    const timezone = resident.facility.timezone;
    const now = await databaseNow(this.prisma);
    const today = todayIn(timezone, now);
    // Nothing exists after today.
    const date = query.date && query.date <= today ? query.date : today;
    const report = await this.prisma.dailyResidentReport.findUnique({
      where: { residentId_reportDate: { residentId, reportDate: toDate(date) } },
    });
    const day = { id: report?.id ?? NO_REPORT, residentId, date, timezone };
    const ended = now >= deadlineOf(date, timezone);
    const content = filterContent(actor, await buildContent(this.prisma, day, now, ended));

    const events: TimelineEvent[] = [];
    const at = (time: string) => zonedInstant(date, time, timezone).toISOString();
    for (const entry of content.entries) {
      events.push({
        id: entry.id,
        source: 'ENTRY',
        group: categoryInfo(entry.category as DailyCategoryKey).title,
        category: entry.category,
        title: categoryInfo(entry.category as DailyCategoryKey).title,
        detail: describeDailyData(entry.category, entry.data) || null,
        note: entry.note,
        time: entry.time,
        at: at(entry.time),
        by: entry.by,
        byId: entry.byId,
        role: entry.role,
        status: entry.reviewReason ? 'REQUIRES_REVIEW' : null,
        alert: entry.reviewReason,
        replaced: entry.replaced,
        amendment: entry.amendment,
      });
    }
    for (const item of content.sources) {
      if (!item.time) continue;
      events.push({
        id: item.id,
        source: 'RECORD',
        group: categoryInfo(item.category as DailyCategoryKey).title,
        category: item.category,
        title: item.title,
        detail: item.detail,
        note: null,
        time: item.time,
        at: at(item.time),
        by: item.by,
        byId: item.byId ?? null,
        role: null,
        status: null,
        alert: item.alert,
        replaced: false,
        amendment: false,
      });
    }

    // Care round records, by when they happened, so a night that began yesterday appears here.
    const clinical =
      actor.permissions.has('daily_reports.read_clinical') ||
      contributesAs(actor, 'nursing') ||
      contributesAs(actor, 'medical');
    const rounds = await this.prisma.careRoundRecord.findMany({
      where: {
        residentId,
        observedAt: {
          gte: zonedInstant(date, '00:00', timezone),
          lt: zonedInstant(addDays(date, 1), '00:00', timezone),
        },
      },
      orderBy: { observedAt: 'asc' },
    });
    const names = await namesOf(
      this.prisma,
      rounds.map((row) => row.recordedById),
    );
    // A later record of the same activity in the same round replaces an earlier one, even one
    // made on the other side of midnight.
    const replaced = supersededRounds(
      await this.prisma.careRoundRecord.findMany({
        where: { residentId, roundDate: { in: rounds.map((row) => row.roundDate) } },
      }),
    );
    for (const row of rounds) {
      const definition = roundActivity(row.activityKey);
      if (definition?.clinical && !clinical) continue;
      const local = localParts(row.observedAt, timezone);
      events.push({
        id: row.id,
        source: 'ROUND',
        group: `${roundTitle(row.round)} round`,
        category: 'ROUND',
        title: definition?.title ?? words(row.activityKey),
        detail:
          [
            words(row.status),
            row.assistance && words(row.assistance),
            detailOf(
              {
                id: row.id,
                activity: row.activityKey,
                status: row.status,
                assistance: row.assistance,
                service: row.service,
                data: row.data as Record<string, unknown>,
                note: row.note,
                time: local.time,
                by: '',
                recordedAt: '',
              },
              definition,
            ),
          ]
            .filter(Boolean)
            .join(' · ') || null,
        note: row.note,
        time: local.time,
        at: row.observedAt.toISOString(),
        by: names(row.recordedById),
        byId: row.recordedById,
        role: row.recordedByRole,
        status: NOTABLE.includes(row.status) ? row.status : null,
        alert: row.status === 'REQUIRES_REVIEW' ? (row.note ?? 'Requires review') : null,
        replaced: replaced.has(row.id),
        amendment: false,
      });
    }
    events.sort((a, b) => a.at.localeCompare(b.at) || a.title.localeCompare(b.title));

    const people = new Map<string, string>();
    for (const entry of content.entries) people.set(entry.byId, entry.by);
    for (const item of content.sources) if (item.byId && item.by) people.set(item.byId, item.by);
    for (const row of rounds) people.set(row.recordedById, names(row.recordedById));

    const full = await this.prisma.resident.findUniqueOrThrow({ where: { id: residentId } });
    const bed = await this.prisma.bedAllocation.findFirst({
      where: {
        residentId,
        startsOn: { lte: toDate(date) },
        OR: [{ endsOn: null }, { endsOn: { gt: toDate(date) } }],
      },
      include: { bed: { include: { room: true } } },
    });
    await this.access.record(
      actor,
      'daily_report.timeline_viewed',
      'resident',
      residentId,
      resident,
      meta,
      undefined,
      { date },
    );
    return {
      residentId,
      date,
      timezone,
      today,
      resident: {
        name: residentName(full).name,
        reference: full.reference,
        room: bed ? `${bed.bed.room.number} · ${bed.bed.label}` : null,
      },
      events,
      staff: [...people]
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      locked: report ? report.status !== 'DRAFT' || now >= report.editableUntil : null,
    };
  }
}
