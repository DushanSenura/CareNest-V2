/** Monitoring charts: what has been recorded for one resident, over a period, as figures. */
import { Injectable } from '@nestjs/common';
import type { ChartPoint, ChartSeries, ChartsView } from '@carenest/types';
import type { ChartsQuery } from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays, todayIn } from '../accommodation/state.js';
import { residentName } from '../care/common.js';
import { fromDate, toDate } from '../residents/records.js';
import { localParts, zonedInstant } from '../scheduling/time.js';
import { DailyAccess, maySee } from './access.js';
import { databaseNow } from './reports.service.js';

/** What was eaten, as a share of the portion, from the words the care round uses. */
const EATEN: Record<string, number> = { ALL: 100, MOST: 75, HALF: 50, LITTLE: 25, NONE: 0 };
const MEAL_KEYS = ['LUNCH', 'AFTERNOON_SNACK', 'DINNER'];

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
              flagged: row.flagged,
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
    if (maySee(actor, 'HYDRATION')) {
      const [entries, meals, diet] = await Promise.all([
        this.prisma.dailyReportEntry.findMany({
          where: {
            category: 'HYDRATION',
            correctedBy: null,
            report: { residentId, reportDate: reportDays },
          },
          include: { report: { select: { reportDate: true } } },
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
      for (const meal of meals) add(fromDate(meal.mealDate), meal.fluidMl ?? 0);
      series.push({
        key: 'fluids',
        title: 'Fluids taken',
        unit: 'ml a day',
        group: 'Food and fluids',
        kind: 'bar',
        labels: ['Fluids'],
        target: diet?.fluidTargetMl ?? null,
        points: daily(totals),
        note: 'Drinks recorded in the daily report, and fluids served with meals.',
      });
    }

    if (maySee(actor, 'NUTRITION')) {
      const [meals, records] = await Promise.all([
        this.prisma.mealOrder.findMany({
          where: {
            residentId,
            status: 'DELIVERED',
            intakePercent: { not: null },
            mealDate: reportDays,
          },
        }),
        this.prisma.careRoundRecord.findMany({
          where: {
            residentId,
            activityKey: { in: MEAL_KEYS },
            status: { in: ['COMPLETED', 'PARTIALLY_COMPLETED'] },
            roundDate: reportDays,
          },
        }),
      ]);
      const shares = new Map<string, number[]>();
      const add = (date: string, share: number) =>
        shares.set(date, [...(shares.get(date) ?? []), share]);
      for (const meal of meals) add(fromDate(meal.mealDate), meal.intakePercent ?? 0);
      for (const record of records) {
        const eaten = (record.data as Record<string, unknown>).eaten;
        if (typeof eaten === 'string' && eaten in EATEN)
          add(fromDate(record.roundDate), EATEN[eaten]!);
      }
      series.push({
        key: 'intake',
        title: 'Meals eaten',
        unit: '% of portion',
        group: 'Food and fluids',
        kind: 'bar',
        labels: ['Eaten'],
        target: null,
        points: daily(
          new Map(
            [...shares].map(([date, list]) => [
              date,
              Math.round(list.reduce((sum, value) => sum + value, 0) / list.length),
            ]),
          ),
        ),
        note: 'The average of the meals served and meals recorded in care rounds that day.',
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
      const counts = new Map<string, number>();
      for (const entry of entries as Prisma.DailyReportEntryGetPayload<{
        include: { report: { select: { reportDate: true } } };
      }>[]) {
        const data = entry.data as Record<string, unknown>;
        if (data.kind !== 'BOWEL' && data.kind !== 'BOTH') continue;
        const date = fromDate(entry.report.reportDate);
        const opened = data.bowelStatus === 'BO' || !!data.bristol;
        // A day with a bowel record and nothing opened is zero, not a gap.
        counts.set(date, (counts.get(date) ?? 0) + (opened ? 1 : 0));
      }
      series.push({
        key: 'bowel',
        title: 'Bowel movements',
        unit: 'a day',
        group: 'Elimination',
        kind: 'bar',
        labels: ['Bowels opened'],
        target: null,
        points: daily(counts),
        note: 'Days without a bowel record are left empty, not shown as none.',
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
      resident: {
        name: residentName(full).name,
        reference: full.reference,
        room: bed ? `${bed.bed.room.number} · ${bed.bed.label}` : null,
      },
      series,
    };
  }
}
