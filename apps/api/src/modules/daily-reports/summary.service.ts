/** The daily summary: one resident's day at a glance, drawn from the report and the rounds. */
import { Injectable } from '@nestjs/common';
import type {
  MorningItem,
  RoundItem,
  SummaryAttention,
  SummaryHandover,
  SummaryMeal,
  SummaryRound,
  SummaryView,
} from '@carenest/types';
import { roundTitle, type TimelineQuery } from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { todayIn } from '../accommodation/state.js';
import { toDate } from '../residents/records.js';
import { localParts, zonedInstant } from '../scheduling/time.js';
import { contributesAs, DailyAccess, filterContent } from './access.js';
import { buildContent } from './content.js';
import { databaseNow } from './reports.service.js';
import { DailyRoundsService } from './rounds.service.js';
import { deadlineOf } from './rules.js';

const NO_REPORT = '00000000-0000-0000-0000-000000000000';
const MEALS = ['LUNCH', 'AFTERNOON_SNACK', 'DINNER'];
const LATE = ['PENDING', 'OVERDUE', 'MISSED'];
const DECLINED = ['DECLINED', 'UNABLE'];
const list = (label: string, items: string[]) =>
  items.length ? `${label} (${items.length}): ${items.join(', ')}.` : null;

type Counted = Pick<MorningItem, 'title' | 'state' | 'required' | 'time' | 'detail'>;

/** What stands out in one round's items. */
function standing(items: Counted[]) {
  return {
    outstanding: items
      .filter((item) => item.required && LATE.includes(item.state))
      .map((item) => item.title),
    declined: items.filter((item) => DECLINED.includes(item.state)).map((item) => item.title),
    review: items.filter((item) => item.state === 'REQUIRES_REVIEW').map((item) => item.title),
  };
}

@Injectable()
export class DailySummaryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: DailyAccess,
    private readonly rounds: DailyRoundsService,
  ) {}

  async view(
    actor: Principal,
    residentId: string,
    query: TimelineQuery,
    meta: RequestMeta,
  ): Promise<SummaryView> {
    const resident = await this.access.resident(actor, residentId);
    const timezone = resident.facility.timezone;
    const now = await databaseNow(this.prisma);
    const today = todayIn(timezone, now);
    const date = query.date && query.date <= today ? query.date : today;
    const report = await this.prisma.dailyResidentReport.findUnique({
      where: { residentId_reportDate: { residentId, reportDate: toDate(date) } },
    });
    const content = filterContent(
      actor,
      await buildContent(
        this.prisma,
        { id: report?.id ?? NO_REPORT, residentId, date, timezone },
        now,
        now >= deadlineOf(date, timezone),
      ),
    );
    const day = await this.rounds.day(actor, residentId, date, meta);
    const clinical =
      actor.permissions.has('daily_reports.read_clinical') ||
      contributesAs(actor, 'nursing') ||
      contributesAs(actor, 'medical');

    const morning = content.morning?.items ?? [];
    const summaries: SummaryRound[] = day.rounds.map((round) => {
      const items: Counted[] =
        round.round === 'MORNING'
          ? morning
          : (day.itemsByRound[round.round] ?? []).filter((item) => !item.clinical || clinical);
      return {
        ...round,
        progress: round.progress,
        ...standing(items),
      };
    });
    const applicable = summaries.reduce((sum, item) => sum + item.progress.applicable, 0);
    const completed = summaries.reduce((sum, item) => sum + item.progress.completed, 0);

    const attention: SummaryAttention[] = [
      ...content.alerts.map((alert): SummaryAttention => ({
        text: alert.text,
        source: alert.category,
        time: null,
        level: 'ALERT',
      })),
    ];
    const mark = (title: string, round: string, items: Counted[]) => {
      for (const item of items) {
        const level =
          item.state === 'REQUIRES_REVIEW'
            ? 'REVIEW'
            : item.state === 'MISSED'
              ? 'MISSED'
              : item.state === 'OVERDUE'
                ? 'OVERDUE'
                : DECLINED.includes(item.state)
                  ? 'DECLINED'
                  : null;
        if (!level) continue;
        if (level !== 'REVIEW' && level !== 'DECLINED' && !item.required) continue;
        attention.push({
          text: `${item.title}: ${item.state.toLowerCase().replaceAll('_', ' ')}${
            item.detail ? ` (${item.detail})` : ''
          }`,
          source: `${title} ${round}`,
          time: item.time,
          level,
        });
      }
    };
    mark('Morning', 'round', morning);
    for (const round of day.rounds) {
      if (round.round === 'MORNING') continue;
      mark(
        roundTitle(round.round),
        'round',
        (day.itemsByRound[round.round] ?? []).filter((item) => !item.clinical || clinical),
      );
    }
    const order = ['REVIEW', 'MISSED', 'OVERDUE', 'DECLINED', 'ALERT'];
    attention.sort(
      (a, b) =>
        order.indexOf(a.level) - order.indexOf(b.level) ||
        (a.time ?? '').localeCompare(b.time ?? ''),
    );

    const meals: SummaryMeal[] = [
      ...morning
        .filter((item) => item.key === 'BREAKFAST')
        .map((item) => ({
          meal: 'Breakfast',
          time: item.time,
          state: item.state,
          detail: item.detail,
        })),
      ...Object.values(day.itemsByRound)
        .flat()
        .filter((item: RoundItem) => MEALS.includes(item.key))
        .map((item) => ({
          meal: item.title,
          time: item.time,
          state: item.state,
          detail: item.detail,
        })),
    ].sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));

    // What each shift told the next, from the report and from the rounds.
    const notes = await this.prisma.careRoundRecord.findMany({
      // By the day it was written, so last night's note after midnight is part of this day.
      where: {
        residentId,
        observedAt: {
          gte: zonedInstant(date, '00:00', timezone),
          lt: deadlineOf(date, timezone),
        },
        activityKey: { startsWith: 'HANDOVER' },
      },
      orderBy: { observedAt: 'asc' },
    });
    const handover: SummaryHandover[] = [
      ...content.entries
        .filter((entry) => entry.category === 'HANDOVER' && !entry.replaced)
        .map((entry) => ({
          time: entry.time,
          by: entry.by,
          text: String(entry.data.message ?? ''),
          source: 'Report',
        })),
      ...notes.map((row) => ({
        time: localParts(row.observedAt, timezone).time,
        by: null,
        text: String((row.data as Record<string, unknown>).message ?? ''),
        source: `${roundTitle(row.round)} round`,
      })),
    ]
      .filter((item) => item.text)
      .sort((a, b) => a.time.localeCompare(b.time));

    const lines = [
      `${content.resident.name} (${content.resident.reference}) · ${date}`,
      applicable
        ? `Required care done: ${completed} of ${applicable}.`
        : 'No required care was scheduled.',
      ...summaries
        .map((round) =>
          [
            list(`${round.title} outstanding`, round.outstanding),
            list(`${round.title} declined or not possible`, round.declined),
            list(`${round.title} needs review`, round.review),
          ].filter(Boolean),
        )
        .flat(),
      content.hydration.totalMl
        ? `Fluids recorded: ${content.hydration.totalMl} ml${
            content.hydration.targetMl ? ` of ${content.hydration.targetMl} ml` : ''
          }.`
        : 'No fluids recorded.',
      ...meals.filter((meal) => meal.detail).map((meal) => `${meal.meal}: ${meal.detail}.`),
      ...content.alerts.map((alert) => `Alert: ${alert.text}`),
      ...handover.map(
        (item) => `Handover ${item.time}${item.by ? ` (${item.by})` : ''}: ${item.text}`,
      ),
    ].filter((line): line is string => !!line);

    await this.access.record(
      actor,
      'daily_report.summary_viewed',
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
        name: content.resident.name,
        reference: content.resident.reference,
        room: content.resident.room,
        age: content.resident.age,
      },
      locked: report ? report.status !== 'DRAFT' || now >= report.editableUntil : null,
      overall: {
        applicable,
        completed,
        percent: applicable ? Math.round((completed / applicable) * 100) : null,
      },
      rounds: summaries,
      attention,
      intake: {
        fluidMl: content.hydration.totalMl,
        targetMl: content.hydration.targetMl,
        percent: content.hydration.percent,
        meals,
      },
      handover,
      contributors: content.contributors,
      lines,
    };
  }
}
