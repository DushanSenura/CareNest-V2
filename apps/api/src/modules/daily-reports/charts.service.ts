/** Monitoring charts: what has been recorded for one resident, over a period, as figures. */
import { Injectable } from '@nestjs/common';
import type { ChartPoint, ChartSeries, ChartsView } from '@carenest/types';
import type { ChartsQuery } from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays, todayIn } from '../accommodation/state.js';
import { residentName } from '../care/common.js';
import { fromDate, toDate } from '../residents/records.js';
import { localParts, zonedInstant } from '../scheduling/time.js';
import { DailyAccess, maySee } from './access.js';
import {
  bowelCounts,
  entryMealPercent,
  type MealEvent,
  mealShares,
  roundFluidOf,
  roundMealOf,
  roundMealPercent,
  supersededRounds,
} from './intake.js';
import { databaseNow } from './reports.service.js';

const VITALS = [
  ['bloodPressure', 'Blood pressure', 'mmHg', ['Systolic', 'Diastolic']],
  ['heartRate', 'Heart rate', 'per minute', ['Heart rate']],
  ['temperature', 'Body temperature', '°C', ['Temperature']],
  ['respiratoryRate', 'Respiratory rate', 'per minute', ['Respiratory rate']],
  ['oxygenSaturation', 'Oxygen saturation', '%', ['Oxygen saturation']],
  ['bloodGlucose', 'Blood glucose', 'mmol/L', ['Blood glucose']],
  ['weight', 'Body weight', 'kg', ['Weight']],
  ['pain', 'Pain', 'out of 10', ['Pain']],
] as const;

const number = (value: unknown) => (value === null || value === undefined ? null : Number(value));

/** Whether this measure, and not merely another taken with it, was outside its limits. */
function flaggedFor(key: string, flags: unknown): boolean {
  const items = (flags as { items?: { measure: string }[] } | null)?.items;
  const measures =
    key === 'bloodPressure'
      ? ['SYSTOLIC', 'DIASTOLIC']
      : [key.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase()];
  // A set that does not say which measure it was keeps its own flag.
  return !items || items.some((item) => measures.includes(item.measure));
}

@Injectable()
export class DailyChartsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: DailyAccess,
  ) {}

  async view(
    actor: Principal,
    residentId: string,
    query: ChartsQuery,
    meta: RequestMeta,
  ): Promise<ChartsView> {
    const resident = await this.access.resident(actor, residentId);
    const timezone = resident.facility.timezone;
    const now = await databaseNow(this.prisma);
    const today = todayIn(timezone, now);
    const from = addDays(today, 1 - query.days);
    const days = Array.from({ length: query.days }, (_, index) => addDays(from, index));
    const start = zonedInstant(from, '00:00', timezone);
    const end = zonedInstant(addDays(today, 1), '00:00', timezone);
    const series: ChartSeries[] = [];

    /** One figure a day, with a gap where nothing was recorded. */
    const daily = (values: Map<string, number>): ChartPoint[] =>
      days.map((date) => ({
        date,
        at: null,
        value: values.has(date) ? values.get(date)! : null,
        second: null,
        flagged: false,
      }));

    if (actor.permissions.has('vitals.read')) {
      const rows = await this.prisma.vitalSet.findMany({
        where: { residentId, correctedBy: null, takenAt: { gte: start, lt: end } },
        orderBy: { takenAt: 'asc' },
      });
      for (const [key, title, unit, labels] of VITALS) {
        const points: ChartPoint[] = rows.flatMap((row) => {
          const value =
            key === 'bloodPressure' ? number(row.systolic) : number(row[key as keyof typeof row]);
          if (value === null) return [];
          return [
            {
              date: localParts(row.takenAt, timezone).date,
              at: row.takenAt.toISOString(),
              value,
              second: key === 'bloodPressure' ? number(row.diastolic) : null,
              flagged: row.flagged && flaggedFor(key, row.flags),
            },
          ];
        });
        series.push({
          key,
          title,
          unit,
          group: 'Vital signs',
          kind: 'line',
          labels: [...labels],
          target: null,
          points,
          note: null,
        });
      }
    }

    const reportDays = { gte: toDate(from), lte: toDate(today) };
    // Care round records count on the calendar day they happened, as the report counts them.
    const rounds = await this.prisma.careRoundRecord.findMany({
      where: { residentId, observedAt: { gte: start, lt: end } },
      orderBy: [{ observedAt: 'asc' }, { recordedAt: 'asc' }],
    });
    const replaced = supersededRounds(rounds);
    const current = rounds
      .filter((row) => !replaced.has(row.id))
      .map((row) => ({ ...row, date: localParts(row.observedAt, timezone).date }));

    if (maySee(actor, 'HYDRATION')) {
      const [entries, care, meals, diet] = await Promise.all([
        this.prisma.dailyReportEntry.findMany({
          where: {
            category: 'HYDRATION',
            correctedBy: null,
            report: { residentId, reportDate: reportDays },
          },
          include: { report: { select: { reportDate: true } } },
        }),
        this.prisma.careRecord.findMany({
          where: {
            residentId,
            category: 'HYDRATION',
            outcome: { in: ['DONE', 'PARTLY_DONE'] },
            amount: { not: null },
            correctedBy: null,
            careDate: reportDays,
          },
        }),
        this.prisma.mealOrder.findMany({
          where: {
            residentId,
            status: 'DELIVERED',
            fluidMl: { not: null },
            mealDate: reportDays,
          },
        }),
        this.prisma.dietPlan.findFirst({
          where: { residentId, status: 'ACTIVE', startsOn: { lte: toDate(today) } },
          orderBy: { startsOn: 'desc' },
        }),
      ]);
      const totals = new Map<string, number>();
      const add = (date: string, ml: number) => totals.set(date, (totals.get(date) ?? 0) + ml);
      for (const entry of entries) {
        const data = entry.data as Record<string, unknown>;
        if (!data.refused) add(fromDate(entry.report.reportDate), Number(data.consumedMl) || 0);
      }
      for (const row of care) add(fromDate(row.careDate), row.amount ?? 0);
      // Fluid a carer recorded with a meal stands for what the kitchen noted for the same meal.
      const covered = new Set<string>();
      for (const row of current) {
        const ml = roundFluidOf(row);
        if (ml === null) continue;
        add(row.date, ml);
        const meal = roundMealOf(row.activityKey);
        if (meal) covered.add(`${row.date}|${meal}`);
      }
      for (const meal of meals) {
        const date = fromDate(meal.mealDate);
        if (!covered.has(`${date}|${meal.period}`)) add(date, meal.fluidMl ?? 0);
      }
      series.push({
        key: 'fluids',
        title: 'Fluids taken',
        unit: 'ml a day',
        group: 'Food and fluids',
        kind: 'bar',
        labels: ['Fluids'],
        target: diet?.fluidTargetMl ?? null,
        points: daily(totals),
        note: 'Drinks recorded in the daily report, daily care and care rounds, and with meals.',
      });
    }

    if (maySee(actor, 'NUTRITION')) {
      const [meals, entries] = await Promise.all([
        this.prisma.mealOrder.findMany({
          where: {
            residentId,
            status: 'DELIVERED',
            intakePercent: { not: null },
            mealDate: reportDays,
          },
        }),
        this.prisma.dailyReportEntry.findMany({
          where: {
            category: 'NUTRITION',
            correctedBy: null,
            report: { residentId, reportDate: reportDays },
          },
          include: { report: { select: { reportDate: true } } },
        }),
      ]);
      const events: MealEvent[] = meals.map((meal) => ({
        date: fromDate(meal.mealDate),
        // A snack order does not say which snack of the day it was.
        meal: meal.period === 'SNACK' ? null : meal.period,
        source: 'KITCHEN',
        percent: meal.intakePercent!,
        at: meal.servedAt?.getTime() ?? 0,
      }));
      for (const entry of entries) {
        const data = entry.data as Record<string, unknown>;
        const percent = entryMealPercent(data);
        if (percent === null) continue;
        events.push({
          date: fromDate(entry.report.reportDate),
          meal: typeof data.meal === 'string' ? data.meal : null,
          source: 'STAFF',
          percent,
          at: entry.recordedAt.getTime(),
        });
      }
      for (const row of current) {
        const meal = roundMealOf(row.activityKey);
        const percent = meal ? roundMealPercent(row) : null;
        if (percent === null) continue;
        events.push({
          date: row.date,
          meal,
          source: 'STAFF',
          percent,
          at: row.recordedAt.getTime(),
        });
      }
      series.push({
        key: 'intake',
        title: 'Meals eaten',
        unit: '% of portion',
        group: 'Food and fluids',
        kind: 'bar',
        labels: ['Eaten'],
        target: null,
        points: daily(mealShares(events)),
        note: 'The average of the day’s meals, each counted once. A refused meal counts as none.',
      });
    }

    if (maySee(actor, 'ELIMINATION')) {
      const entries = await this.prisma.dailyReportEntry.findMany({
        where: {
          category: 'ELIMINATION',
          correctedBy: null,
          report: { residentId, reportDate: reportDays },
        },
        include: { report: { select: { reportDate: true } } },
      });
      series.push({
        key: 'bowel',
        title: 'Bowel movements',
        unit: 'a day',
        group: 'Elimination',
        kind: 'bar',
        labels: ['Bowels opened'],
        target: null,
        points: daily(
          bowelCounts(
            entries.map((entry) => ({
              date: fromDate(entry.report.reportDate),
              data: entry.data as Record<string, unknown>,
            })),
          ),
        ),
        note: 'From the daily report. Days without a known observation are left empty; 0 means seen not to open. Care round toileting notes are not counted here.',
      });
    }

    const full = await this.prisma.resident.findUniqueOrThrow({ where: { id: residentId } });
    const bed = await this.prisma.bedAllocation.findFirst({
      where: { residentId, endsOn: null },
      include: { bed: { include: { room: true } } },
    });
    await this.access.record(
      actor,
      'daily_report.charts_viewed',
      'resident',
      residentId,
      resident,
      meta,
      undefined,
      { days: String(query.days) },
    );
    return {
      residentId,
      from,
      to: today,
      days: query.days,
      timezone,
      today,
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
      resident: {
        name: residentName(full).name,
        reference: full.reference,
        room: bed ? `${bed.bed.room.number} · ${bed.bed.label}` : null,
      },
      series,
    };
  }
}
