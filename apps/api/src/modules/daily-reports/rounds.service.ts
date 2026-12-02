/** Care rounds as staff work with them: one resident's morning, afternoon, evening or night. */
import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import type { RoundItem, RoundRecordEntry, RoundSummary, RoundView } from '@carenest/types';
import {
  CARE_ROUNDS,
  type CareRoundKey,
  type RoundPeriod,
  type RoundRecordInput,
  roundActivitiesOf,
  roundActivity,
  roundAt,
  roundTitle,
  type RoundViewQuery,
  type SupportAnswers,
} from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { residentName } from '../care/common.js';
import { planCovers, weekdayOf } from '../care/schedule.js';
import { allergyWarnings } from '../clinical/allergy-warnings.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { localParts, zonedInstant } from '../scheduling/time.js';
import { contributesAs, DailyAccess } from './access.js';
import { entriesOf } from './content.js';
import { loadMorning } from './morning-data.js';
import { morningProgress } from './morning-rules.js';
import { databaseNow } from './reports.service.js';
import {
  detailOf,
  minutesOf,
  type RoundCarePlanItem,
  type RoundInput,
  roundItems,
  roundProgress,
  type RoundRecordRow,
  type RoundSchedule,
} from './rounds-rules.js';

const forbidden = (message: string) => new ForbiddenException({ code: 'FORBIDDEN', message });
const KINDS = ['care', 'nursing', 'medical'] as const;

interface Settings {
  morningFrom: string | null;
  morningTo: string | null;
  afternoonFrom: string | null;
  afternoonTo: string | null;
  eveningFrom: string | null;
  eveningTo: string | null;
  nightFrom: string | null;
  nightTo: string | null;
}

/** The facility's own times where set, the defaults otherwise. */
export function periodsOf(settings: Settings | null): RoundPeriod[] {
  const own = {
    MORNING: [settings?.morningFrom, settings?.morningTo],
    AFTERNOON: [settings?.afternoonFrom, settings?.afternoonTo],
    EVENING: [settings?.eveningFrom, settings?.eveningTo],
    NIGHT: [settings?.nightFrom, settings?.nightTo],
  } as const;
  return CARE_ROUNDS.map(([round, , from, to]) => {
    const [a, b] = own[round];
    return a && b ? { round, from: a, to: b } : { round, from, to };
  });
}

type Plan = Prisma.CarePlanGetPayload<{ include: { activities: true } }>;
type CareRow = Prisma.CareRecordGetPayload<object>;

/** Whether a clock time lies in the part of a round that falls on the given calendar day. */
function inRound(time: string, period: RoundPeriod, second: boolean) {
  if (period.to >= period.from) return !second && time >= period.from && time <= period.to;
  return second ? time <= period.to : time >= period.from;
}

@Injectable()
export class DailyRoundsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: DailyAccess,
  ) {}

  private async periods(facilityId: string) {
    return periodsOf(await this.prisma.facilitySettings.findUnique({ where: { facilityId } }));
  }

  /** The care plan's activities of a round, with what the care records say of each. */
  private carePlanOf(
    plans: Plan[],
    records: CareRow[],
    names: (id: string) => string,
    date: string,
    period: RoundPeriod,
  ): RoundCarePlanItem[] {
    const days = period.to < period.from ? [date, addDays(date, 1)] : [date];
    return days.flatMap((day, index) => {
      const plan = plans.find((item) =>
        planCovers(
          {
            activatedOn: item.activatedOn && fromDate(item.activatedOn),
            endedOn: item.endedOn && fromDate(item.endedOn),
          },
          day,
        ),
      );
      return (plan?.activities ?? [])
        .filter((activity) => activity.weekdays.includes(weekdayOf(day)))
        .flatMap((activity) =>
          activity.times
            .filter((time) => inRound(time, period, index === 1))
            .map((time): RoundCarePlanItem => {
              const record = records.find(
                (row) =>
                  row.activityId === activity.id &&
                  row.dueTime === time &&
                  fromDate(row.careDate) === day,
              );
              return {
                activityId: activity.id,
                title: activity.title,
                time,
                instruction: activity.instructions,
                outcome: record?.outcome ?? null,
                by: record ? names(record.recordedById) : null,
                at: record?.recordedAt.toISOString() ?? null,
              };
            }),
        );
    });
  }

  /** One resident's round, and where every round of that day stands. */
  async view(
    actor: Principal,
    residentId: string,
    query: RoundViewQuery,
    meta: RequestMeta,
  ): Promise<RoundView> {
    return (await this.build(actor, residentId, query, meta, true)).view;
  }

  /** Every round of a day with its items, for the daily summary. Not audited as a view. */
  async day(actor: Principal, residentId: string, date: string, meta: RequestMeta) {
    const { itemsByRound, view } = await this.build(
      actor,
      residentId,
      { date, round: 'AFTERNOON' },
      meta,
      false,
    );
    return { itemsByRound, rounds: view.rounds, records: view.records, periods: view.periods };
  }

  private async build(
    actor: Principal,
    residentId: string,
    query: RoundViewQuery,
    meta: RequestMeta,
    audit: boolean,
  ): Promise<{ view: RoundView; itemsByRound: Record<string, RoundItem[]> }> {
    const resident = await this.access.resident(actor, residentId);
    const timezone = resident.facility.timezone;
    const now = await databaseNow(this.prisma);
    const today = localParts(now, timezone);
    const periods = await this.periods(resident.facilityId);
    const current = roundAt(periods, today.date, today.time, addDays(today.date, -1));
    const round = (query.round ?? current.round) as CareRoundKey;
    const date = query.date ?? (query.round ? today.date : current.date);
    const day = toDate(date);
    const next = toDate(addDays(date, 1));

    const [records, full, support, diet, plans, careRows, schedules, bed] = await Promise.all([
      this.prisma.careRoundRecord.findMany({
        where: { residentId, roundDate: day },
        orderBy: { recordedAt: 'asc' },
      }),
      this.prisma.resident.findUniqueOrThrow({ where: { id: residentId } }),
      this.prisma.supportPlan.findFirst({
        where: {
          residentId,
          effectiveFrom: { lte: day },
          OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: day } }],
        },
        orderBy: { number: 'desc' },
      }),
      this.prisma.dietPlan.findFirst({
        where: { residentId, status: 'ACTIVE', startsOn: { lte: day } },
        orderBy: { startsOn: 'desc' },
      }),
      this.prisma.carePlan.findMany({
        where: { residentId, activatedOn: { lte: next } },
        include: { activities: true },
      }),
      this.prisma.careRecord.findMany({
        where: { residentId, careDate: { in: [day, next] }, correctedBy: null },
      }),
      this.prisma.dailyAssessmentSchedule.findMany({
        where: {
          facilityId: resident.facilityId,
          OR: [{ residentId: null }, { residentId }],
          effectiveFrom: { lte: day },
          AND: [{ OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: day } }] }],
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.bedAllocation.findFirst({
        where: { residentId, endsOn: null },
        include: { bed: { include: { room: true } } },
      }),
    ]);
    const answers = support ? (support.sections as unknown as SupportAnswers) : null;
    const names = await namesOf(this.prisma, [
      ...records.map((row) => row.recordedById),
      ...careRows.map((row) => row.recordedById),
    ]);

    const rows: (RoundRecordRow & { round: string })[] = records.map((row) => ({
      id: row.id,
      round: row.round,
      activity: row.activityKey,
      status: row.status,
      assistance: row.assistance,
      service: row.service,
      data: row.data as Record<string, unknown>,
      note: row.note,
      time: localParts(row.observedAt, timezone).time,
      by: names(row.recordedById),
      recordedAt: row.recordedAt.toISOString(),
    }));
    const dietText = diet
      ? [
          diet.texture && `Texture: ${String(diet.texture).toLowerCase().replaceAll('_', ' ')}`,
          diet.fluids && `Fluids: ${String(diet.fluids).toLowerCase().replaceAll('_', ' ')}`,
        ]
          .filter(Boolean)
          .join(', ')
      : null;
    // Minutes since midnight of the round's first day.
    const clock =
      today.date === date
        ? minutesOf(today.time)
        : today.date === addDays(date, 1)
          ? minutesOf(today.time) + 24 * 60
          : today.date > date
            ? 48 * 60
            : -1;
    const inputOf = (key: CareRoundKey): RoundInput => {
      const own = periods.find((item) => item.round === key)!;
      const rule = (row: (typeof schedules)[number]) =>
        row.periods.includes(key) && !!roundActivity(row.itemKey);
      const applying = schedules.filter(rule);
      return {
        period: own,
        weekday: weekdayOf(date),
        nowMinutes: clock,
        support: answers,
        // A resident's own setting replaces the facility's for the same activity.
        schedules: applying
          .filter(
            (row) =>
              row.residentId !== null ||
              !applying.some((other) => other.residentId !== null && other.itemKey === row.itemKey),
          )
          .map((row): RoundSchedule => ({
            itemKey: row.itemKey,
            enabled: row.enabled,
            required: row.required,
            time: row.times[0] ?? roundActivity(row.itemKey)!.time,
            weekdays: row.weekdays,
          })),
        records: rows.filter((row) => row.round === key),
        carePlan: this.carePlanOf(plans, careRows, names, date, own),
        diet: dietText,
      };
    };
    // The morning keeps its own working view and its own list of activities.
    const report = await this.prisma.dailyResidentReport.findUnique({
      where: { residentId_reportDate: { residentId, reportDate: day } },
    });
    const reportDay = {
      id: report?.id ?? '00000000-0000-0000-0000-000000000000',
      residentId,
      date,
      timezone,
    };
    const morning = await loadMorning(
      this.prisma,
      reportDay,
      await entriesOf(this.prisma, reportDay),
      now,
      false,
    );
    const itemsByRound: Record<string, RoundItem[]> = Object.fromEntries(
      periods.map((item) => [
        item.round,
        item.round === 'MORNING' ? [] : roundItems(item.round, inputOf(item.round)),
      ]),
    );
    const items = itemsByRound[round]!;
    const summaries: RoundSummary[] = periods.map((item) => ({
      round: item.round,
      title: roundTitle(item.round),
      from: item.from,
      to: item.to,
      progress:
        item.round === 'MORNING'
          ? morningProgress(morning.items)
          : roundProgress(itemsByRound[item.round]!),
    }));

    const open = date === today.date || (date === addDays(today.date, -1) && current.date === date);
    const mayWrite = KINDS.some((kind) => contributesAs(actor, kind));
    const allergies = actor.permissions.has('allergies.read')
      ? (await allergyWarnings(this.prisma, [residentId]))(residentId)
      : null;
    const care = actor.permissions.has('residents.read');
    if (audit) {
      await this.access.record(
        actor,
        'daily_report.round_viewed',
        'resident',
        residentId,
        resident,
        meta,
        undefined,
        { round },
      );
    }
    const view: RoundView = {
      residentId,
      date,
      timezone,
      round,
      periods: periods.map((item) => ({ ...item, title: roundTitle(item.round) })),
      current,
      resident: {
        name: residentName(full).name,
        reference: full.reference,
        room: bed ? `${bed.bed.room.number} · ${bed.bed.label}` : null,
        allergies,
        dietaryRequirements: care ? full.dietaryRequirements : null,
        mobilityNeeds: care ? full.mobilityNeeds : null,
      },
      items,
      progress: roundProgress(items),
      rounds: summaries,
      unscheduled: roundActivitiesOf(round)
        .filter((activity) => !items.some((item) => item.key === activity.key))
        .map((activity) => ({
          key: activity.key,
          title: activity.title,
          icon: activity.icon,
          clinical: !!activity.clinical,
        })),
      records: rows
        .filter((row) => row.round === round)
        .map((row): RoundRecordEntry => ({
          id: row.id,
          activity: row.activity,
          title: roundActivity(row.activity)?.title ?? row.activity,
          status: row.status,
          assistance: row.assistance,
          service: row.service,
          detail: detailOf(row, roundActivity(row.activity)),
          note: row.note,
          time: row.time,
          by: row.by,
          recordedAt: row.recordedAt,
        }))
        .reverse(),
      warnings: [
        !answers &&
          'No Interim Support Plan is in effect. Common care is shown; individual needs are unknown.',
        !diet && 'No approved dietary plan. Check dietary needs with a nurse before serving food.',
      ].filter((value): value is string => !!value),
      open,
      may: {
        write: open && mayWrite,
        clinical: contributesAs(actor, 'nursing') || contributesAs(actor, 'medical'),
      },
    };
    return { view, itemsByRound };
  }

  /** Records one activity. Nothing is ever changed: a later record replaces it in the round. */
  async record(actor: Principal, residentId: string, input: RoundRecordInput, meta: RequestMeta) {
    if (!KINDS.some((kind) => contributesAs(actor, kind))) {
      throw forbidden('Your role does not record care.');
    }
    const definition = roundActivity(input.activity)!;
    if (
      definition.clinical &&
      !(contributesAs(actor, 'nursing') || contributesAs(actor, 'medical'))
    ) {
      throw forbidden('A nurse or doctor records clinical care.');
    }
    const resident = await this.access.resident(actor, residentId);
    const timezone = resident.facility.timezone;
    const now = await databaseNow(this.prisma);
    const today = localParts(now, timezone);
    const periods = await this.periods(resident.facilityId);
    const current = roundAt(periods, today.date, today.time, addDays(today.date, -1));
    const date = input.date ?? (input.round === current.round ? current.date : today.date);
    // Today, and last night while it lasts. An earlier day is closed.
    if (date !== today.date && !(date === addDays(today.date, -1) && current.date === date)) {
      throw new ConflictException({
        code: 'DAY_CLOSED',
        message: 'That day is closed to new records.',
      });
    }
    const period = periods.find((item) => item.round === input.round)!;
    const clock = input.time ?? today.time;
    // A time after midnight in the night round belongs to the next calendar day.
    const calendar = period.to < period.from && clock < period.from ? addDays(date, 1) : date;
    const observed = input.time ? zonedInstant(calendar, clock, timezone) : now;
    if (observed.getTime() > now.getTime() + 5 * 60_000) {
      throw new ConflictException({ code: 'FUTURE', message: 'That time has not come yet.' });
    }
    const support = await this.prisma.supportPlan.findFirst({
      where: {
        residentId,
        effectiveFrom: { lte: toDate(date) },
        OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: toDate(date) } }],
      },
      orderBy: { number: 'desc' },
    });
    const answers = support ? (support.sections as unknown as SupportAnswers) : null;
    const planned = definition.support ? answers?.[definition.support]?.level : undefined;
    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.careRoundRecord.create({
        data: {
          organizationId: resident.organizationId,
          facilityId: resident.facilityId,
          residentId,
          roundDate: toDate(date),
          round: input.round,
          activityKey: definition.key,
          status: input.status,
          assistance: input.assistance ?? null,
          service: input.service ?? null,
          plannedAssistance: planned && planned !== 'NOT_ASSESSED' ? planned : null,
          scheduledTime: definition.time,
          data: input.data as Prisma.InputJsonValue,
          note: input.note ?? null,
          observedAt: observed,
          recordedById: actor.userId,
          recordedByRole: actor.role,
        },
      });
      await this.access.record(
        actor,
        'daily_report.round_recorded',
        'care_round_record',
        row.id,
        resident,
        meta,
        tx,
        { round: input.round, activity: definition.key, status: input.status },
      );
      return row;
    });
    return { id: created.id };
  }
}
