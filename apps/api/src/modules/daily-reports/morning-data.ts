/**
 * Gathers what a resident's morning is made of: their plans and schedules, and the records that
 * show what was done. Nothing is copied or created here.
 */
import type { DailyEntryView, MorningHealthCheck, MorningMedication } from '@carenest/types';
import {
  HEALTH_MEASURES,
  type MorningSectionKey,
  MORNING_SCHEDULE_ITEMS,
  type SupportAnswers,
} from '@carenest/validation';
import type { Prisma, VitalSet } from '../../generated/prisma/client.js';
import { planCovers, presentOn, weekdayOf } from '../care/schedule.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { localParts, zonedInstant } from '../scheduling/time.js';
import {
  DEFAULT_WINDOW,
  minutesOf,
  type MorningInput,
  morningItems,
  type ScheduleSetting,
  within,
} from './morning-rules.js';
import { deadlineOf } from './rules.js';

const words = (value: string) =>
  value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ');
const join = (...parts: (string | number | null | undefined | false)[]) =>
  parts.filter(Boolean).join(' · ');

const SECTION_OF: Record<string, MorningSectionKey> = {
  HYGIENE: 'HYGIENE',
  BATHING_GROOMING: 'HYGIENE',
  TOILETING: 'TOILETING',
  MOBILITY: 'MOBILITY',
  MEALS: 'BREAKFAST',
  HYDRATION: 'BREAKFAST',
  SLEEP: 'WAKE',
  WELLBEING: 'HANDOVER',
  ACTIVITY: 'HANDOVER',
  OTHER: 'HANDOVER',
};
const TREATMENT_ROUTES = ['TOPICAL', 'INHALED', 'OPHTHALMIC', 'TRANSDERMAL', 'NASAL', 'OTIC'];

/** Medicines are grouped by what their own instructions say about breakfast. */
export function mealGroupOf(instructions: string | null): MorningMedication['group'] {
  const text = instructions?.toLowerCase() ?? '';
  if (/before (breakfast|food|meals?)/.test(text)) return 'BEFORE_BREAKFAST';
  if (/after (breakfast|food|meals?)/.test(text)) return 'AFTER_BREAKFAST';
  if (/with (breakfast|food|meals?)/.test(text)) return 'WITH_BREAKFAST';
  return 'OTHER';
}

export function vitalValue(measure: string, row: VitalSet): string | null {
  const value = {
    bloodPressure: row.systolic && `${row.systolic}/${row.diastolic ?? '–'}`,
    heartRate: row.heartRate,
    temperature: row.temperature?.toString(),
    respiratoryRate: row.respiratoryRate,
    oxygenSaturation: row.oxygenSaturation,
    bloodGlucose: row.bloodGlucose?.toString(),
    weight: row.weight?.toString(),
    pain: row.pain,
  }[measure];
  return value === null || value === undefined ? null : String(value);
}

const measuresOf = (row: VitalSet) =>
  HEALTH_MEASURES.map(([key]) => key).filter((key) => vitalValue(key, row) !== null);

export interface MorningDay {
  residentId: string;
  date: string;
  timezone: string;
}

export async function loadMorning(
  db: Prisma.TransactionClient,
  day: MorningDay,
  entries: DailyEntryView[],
  at: Date,
  final: boolean,
) {
  const { residentId, date, timezone } = day;
  const on = toDate(date);
  const weekday = weekdayOf(date);
  const resident = await db.resident.findUniqueOrThrow({
    where: { id: residentId },
    select: { facilityId: true },
  });
  const settings = await db.facilitySettings.findUnique({
    where: { facilityId: resident.facilityId },
  });
  const window =
    settings?.morningFrom && settings.morningTo
      ? { from: settings.morningFrom, to: settings.morningTo }
      : DEFAULT_WINDOW;
  const history = await db.residentStatusHistory.findMany({ where: { residentId } });
  const present = presentOn(
    history.map((item) => ({ ...item, effectiveOn: fromDate(item.effectiveOn) })),
    date,
  );
  const support = await db.supportPlan.findFirst({
    where: {
      residentId,
      effectiveFrom: { lte: on },
      OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: on } }],
    },
    orderBy: { number: 'desc' },
  });
  const known = new Set(MORNING_SCHEDULE_ITEMS.map(([key]) => key));
  const scheduleRows = (
    await db.dailyAssessmentSchedule.findMany({
      where: {
        facilityId: resident.facilityId,
        OR: [{ residentId: null }, { residentId }],
        periods: { has: 'MORNING' },
        effectiveFrom: { lte: on },
        AND: [{ OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: on } }] }],
      },
      orderBy: { createdAt: 'asc' },
    })
  ).filter((row) => known.has(row.itemKey));
  const plans = await db.carePlan.findMany({
    where: { residentId, activatedOn: { lte: on } },
    include: { activities: true },
  });
  const plan = plans.find((item) =>
    planCovers(
      {
        activatedOn: item.activatedOn && fromDate(item.activatedOn),
        endedOn: item.endedOn && fromDate(item.endedOn),
      },
      date,
    ),
  );
  const care = await db.careRecord.findMany({
    where: { residentId, careDate: on, correctedBy: null },
  });
  const meals = await db.mealOrder.findMany({
    where: { residentId, mealDate: on, period: 'BREAKFAST', status: { not: 'CANCELLED' } },
    include: { recipe: { select: { name: true } } },
  });
  const vitals = await db.vitalSet.findMany({
    where: {
      residentId,
      correctedBy: null,
      takenAt: { gte: zonedInstant(date, '00:00', timezone), lt: deadlineOf(date, timezone) },
    },
    orderBy: { takenAt: 'asc' },
  });
  const prescriptions = await db.prescription.findMany({
    where: {
      residentId,
      status: 'ACTIVE',
      asNeeded: false,
      startsOn: { lte: on },
      weekdays: { has: weekday },
      OR: [{ endsOn: null }, { endsOn: { gte: on } }],
    },
    include: { medication: true },
  });
  const administrations = await db.medicationAdministration.findMany({
    where: { residentId, scheduledDate: on, correctedBy: null },
  });
  const sessions = await db.therapySession.findMany({
    where: { residentId, sessionDate: on, status: { not: 'CANCELLED' } },
    orderBy: { startTime: 'asc' },
  });
  const name = await namesOf(
    db,
    [
      ...care.map((row) => row.recordedById),
      ...meals.map((row) => row.servedById),
      ...vitals.map((row) => row.recordedById),
      ...administrations.map((row) => row.recordedById),
      ...sessions.map((row) => row.therapistId),
    ].filter((id): id is string => !!id),
  );

  const medications: MorningMedication[] = prescriptions
    .flatMap((row) =>
      row.times
        .filter((time) => within(time, window))
        .map((time): MorningMedication => {
          const given = administrations.find(
            (item) => item.prescriptionId === row.id && item.scheduledTime === time,
          );
          return {
            id: row.id,
            name: `${row.medication.name} ${row.medication.strength}`,
            dose: `${row.dose.toString()} ${row.medication.unit}`,
            time,
            route: words(row.route),
            instructions: row.instructions,
            group: mealGroupOf(row.instructions),
            treatment: TREATMENT_ROUTES.includes(row.route),
            outcome: given?.outcome ?? null,
            administeredAt: given ? localParts(given.occurredAt, timezone).time : null,
            by: given ? name(given.recordedById) : null,
          };
        }),
    )
    .sort((a, b) => a.time.localeCompare(b.time) || a.name.localeCompare(b.name));

  const schedules: ScheduleSetting[] = scheduleRows.map((row) => ({
    itemKey: row.itemKey,
    own: row.residentId !== null,
    enabled: row.enabled,
    required: row.required,
    time: row.times[0] ?? window.from,
    weekdays: row.weekdays,
  }));
  // A resident's own health check at a time replaces the facility's for that measure.
  const ownHealth = new Set(
    schedules.filter((s) => s.own && s.itemKey.startsWith('health:')).map((s) => s.itemKey),
  );
  const applying = schedules.filter(
    (s) => s.own || !s.itemKey.startsWith('health:') || !ownHealth.has(s.itemKey),
  );

  const local = localParts(at, timezone);
  const input: MorningInput = {
    window,
    weekday,
    nowMinutes: local.date > date ? 24 * 60 : local.date < date ? -1 : minutesOf(local.time),
    final,
    support: support ? (support.sections as unknown as SupportAnswers) : null,
    schedules: applying,
    entries,
    carePlan: (plan?.activities ?? [])
      .filter((activity) => activity.weekdays.includes(weekday))
      .flatMap((activity) =>
        activity.times
          .filter((time) => within(time, window))
          .map((time) => {
            const record = care.find((r) => r.activityId === activity.id && r.dueTime === time);
            return {
              activityId: activity.id,
              section: SECTION_OF[activity.category]!,
              title: activity.title,
              time,
              instruction: activity.instructions,
              outcome: record?.outcome ?? null,
              record: record
                ? { by: name(record.recordedById), at: record.recordedAt.toISOString() }
                : null,
            };
          }),
      ),
    meals: meals
      .filter((row) => row.status === 'DELIVERED')
      .map((row) => ({
        time: row.servedAt ? localParts(row.servedAt, timezone).time : null,
        detail: join(
          row.recipe.name,
          row.intakePercent !== null && `Eaten ${row.intakePercent}%`,
          row.note,
        ),
        refused: row.intakePercent === 0,
        by: row.servedById ? name(row.servedById) : null,
        at: row.servedAt?.toISOString() ?? null,
      })),
    vitals: vitals.map((row) => ({
      id: row.id,
      time: localParts(row.takenAt, timezone).time,
      measures: measuresOf(row),
      by: name(row.recordedById),
      at: row.recordedAt.toISOString(),
    })),
    medications: medications.map((dose) => ({
      id: dose.id,
      title: dose.name,
      time: dose.time,
      outcome: dose.outcome as MorningInput['medications'][number]['outcome'],
      treatment: dose.treatment,
      by: dose.by,
      at: null,
    })),
    therapy: sessions
      .filter((row) => within(row.startTime, window))
      .map((row) => ({
        id: row.id,
        title: `Therapy: ${row.purpose}`,
        time: row.startTime,
        status: row.status,
        by: name(row.therapistId),
        at: row.recordedAt?.toISOString() ?? null,
      })),
  };
  const items = morningItems(input);
  // Nothing is expected of a day the resident spent away.
  if (!present) {
    for (const item of items) {
      item.required = false;
      if (item.state === 'MISSED' || item.state === 'OVERDUE') item.state = 'PENDING';
    }
  }

  const health: MorningHealthCheck[] = items
    .filter((item) => item.kind === 'HEALTH')
    .map((item) => {
      const measure = item.key.split(':')[1]!;
      const row = vitals
        .filter(
          (v) =>
            vitalValue(measure, v) !== null &&
            Math.abs(minutesOf(localParts(v.takenAt, timezone).time) - minutesOf(item.time!)) <= 60,
        )
        .at(-1);
      return {
        key: item.key,
        measure,
        title: item.title,
        unit: HEALTH_MEASURES.find(([key]) => key === measure)?.[2] ?? '',
        time: item.time!,
        required: item.required,
        state: item.state,
        value: row ? vitalValue(measure, row) : null,
        observedAt: row ? localParts(row.takenAt, timezone).time : null,
        by: item.by,
      };
    });

  return {
    window,
    items,
    support,
    plan,
    medications,
    health,
    meals,
    scheduleRows,
    therapy: sessions
      .filter((row) => within(row.startTime, window))
      .map((row) => ({
        time: row.startTime,
        purpose: row.purpose,
        minutes: row.durationMinutes,
        status: words(row.status),
      })),
  };
}
