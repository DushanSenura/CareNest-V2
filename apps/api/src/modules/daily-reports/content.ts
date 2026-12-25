/**
 * Gathers a resident's day from the records that hold it. Nothing is copied back to them and
 * nothing is invented: a category with no record stays empty.
 */
import type { DailyAlert, DailyContent, DailyEntryView, DailySourceItem } from '@carenest/types';
import type { DailyCategoryKey } from '@carenest/validation';
import type { Prisma } from '../../generated/prisma/client.js';
import { allergyWarnings } from '../clinical/allergy-warnings.js';
import { planCovers, presentOn, weekdayOf } from '../care/schedule.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { localParts, zonedInstant } from '../scheduling/time.js';
import { loadMorning } from './morning-data.js';
import { morningProgress } from './morning-rules.js';
import { loadRoundRecords } from './rounds-report.js';
import {
  CARE_TO_DAILY,
  deadlineOf,
  evaluateChecks,
  type PlannedCheck,
  shiftOf,
  summarise,
} from './rules.js';

export interface ReportDay {
  id: string;
  residentId: string;
  date: string;
  timezone: string;
}

const words = (value: string) =>
  value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ');
const join = (...parts: (string | number | null | undefined | false)[]) =>
  parts.filter(Boolean).join(' · ') || null;

const OBSERVATION_TO_DAILY: Record<string, DailyCategoryKey> = {
  GENERAL: 'SYMPTOMS',
  MOOD: 'WELLBEING',
  SKIN: 'SKIN',
  APPETITE: 'NUTRITION',
  SLEEP: 'SLEEP',
  MOBILITY: 'MOBILITY',
  DISCOMFORT: 'SYMPTOMS',
};

const CARE_STATE = {
  DONE: 'COMPLETED',
  PARTLY_DONE: 'COMPLETED',
  REFUSED: 'DECLINED',
  NOT_DONE: 'MISSED',
} as const;

async function sourcesOf(db: Prisma.TransactionClient, day: ReportDay) {
  const { residentId, date, timezone } = day;
  const on = toDate(date);
  const within = { gte: zonedInstant(date, '00:00', timezone), lt: deadlineOf(date, timezone) };
  const current = { residentId, correctedBy: null };
  const [
    vitals,
    care,
    meals,
    doses,
    prescriptions,
    therapy,
    incidents,
    observations,
    activities,
    escalations,
    handovers,
    notes,
  ] = [
    await db.vitalSet.findMany({ where: { ...current, takenAt: within } }),
    await db.careRecord.findMany({ where: { ...current, careDate: on } }),
    await db.mealOrder.findMany({
      where: { residentId, mealDate: on, status: { not: 'CANCELLED' } },
      include: { recipe: { select: { name: true } } },
    }),
    await db.medicationAdministration.findMany({
      where: { ...current, scheduledDate: on },
      include: { prescription: { include: { medication: true } } },
    }),
    await db.prescription.findMany({
      where: {
        residentId,
        status: 'ACTIVE',
        startsOn: { lte: on },
        OR: [{ endsOn: null }, { endsOn: { gte: on } }],
      },
      include: { medication: true },
    }),
    await db.therapySession.findMany({
      where: { residentId, sessionDate: on, status: { not: 'CANCELLED' } },
    }),
    await db.incident.findMany({ where: { residentId, occurredAt: within } }),
    await db.careObservation.findMany({ where: { residentId, createdAt: within } }),
    await db.activityParticipant.findMany({
      where: { residentId, activity: { activityDate: on }, status: { not: 'WITHDRAWN' } },
      include: { activity: true },
    }),
    await db.clinicalEscalation.findMany({ where: { residentId, raisedAt: within } }),
    await db.handoverItem.findMany({
      where: { residentId, handover: { shiftDate: on } },
      include: { handover: true },
    }),
    await db.clinicalRecord.findMany({
      where: {
        residentId,
        kind: { in: ['NURSING_NOTE', 'CLINICAL_NOTE', 'CONSULTATION'] },
        signedAt: { not: null },
        versions: { some: { occurredOn: on } },
      },
      include: { versions: { orderBy: { number: 'desc' } } },
    }),
  ];

  const name = await namesOf(
    db,
    [
      ...vitals.map((r) => r.recordedById),
      ...care.map((r) => r.recordedById),
      ...meals.map((r) => r.servedById),
      ...doses.map((r) => r.recordedById),
      ...therapy.map((r) => r.therapistId),
      ...incidents.map((r) => r.reportedById),
      ...observations.map((r) => r.recordedById),
      ...escalations.map((r) => r.raisedById),
      ...handovers.map((r) => r.handover.createdById),
      ...notes.map((r) => r.authorId),
    ].filter((id): id is string => !!id),
  );

  const items: DailySourceItem[] = [];
  const add = (
    item: Pick<DailySourceItem, 'id' | 'kind' | 'category' | 'title'> &
      Partial<DailySourceItem> & { at?: Date | null },
  ) => {
    const { at, ...rest } = item;
    const time = rest.time ?? (at ? localParts(at, timezone).time : null);
    items.push({
      detail: null,
      requires: null,
      evidence: false,
      fluidMl: null,
      alert: null,
      ...rest,
      byId: rest.byId ?? null,
      by: rest.byId ? name(rest.byId) : null,
      time,
      shift: time ? shiftOf(time) : null,
    });
  };

  for (const row of vitals) {
    const detail = join(
      row.systolic && `BP ${row.systolic}/${row.diastolic ?? '–'} mmHg`,
      row.heartRate && `Pulse ${row.heartRate} bpm`,
      row.temperature && `Temp ${row.temperature.toString()} °C`,
      row.respiratoryRate && `Resp ${row.respiratoryRate}/min`,
      row.oxygenSaturation && `SpO2 ${row.oxygenSaturation}%`,
      row.bloodGlucose && `Glucose ${row.bloodGlucose.toString()}`,
      row.weight && `Weight ${row.weight.toString()} kg`,
      row.pain !== null && `Pain ${row.pain}/10`,
      row.note,
    );
    add({
      id: row.id,
      kind: 'VITALS',
      category: 'VITALS',
      title: 'Vital signs',
      detail,
      at: row.takenAt,
      byId: row.recordedById,
      requires: 'vitals.read',
      evidence: true,
      alert: row.flagged ? `Vital signs outside the usual range: ${detail ?? ''}` : null,
    });
  }
  for (const row of care) {
    const recorded = localParts(row.recordedAt, timezone);
    const category = CARE_TO_DAILY[row.category]!;
    const done = row.outcome === 'DONE' || row.outcome === 'PARTLY_DONE';
    add({
      id: row.id,
      kind: 'CARE',
      category,
      title: row.title,
      detail: join(
        words(row.outcome),
        row.assistance && `Assistance: ${words(row.assistance).toLowerCase()}`,
        row.amount !== null && `Amount ${row.amount}`,
        row.note,
        row.followUp && `Follow-up: ${row.followUp}`,
      ),
      time: row.dueTime ?? (recorded.date === date ? recorded.time : null),
      byId: row.recordedById,
      evidence: done,
      fluidMl: done && category === 'HYDRATION' ? row.amount : null,
    });
  }
  for (const row of meals) {
    const served = row.status === 'DELIVERED';
    add({
      id: row.id,
      kind: 'MEAL',
      category: 'NUTRITION',
      title: `${words(row.period)}: ${row.recipe.name}`,
      detail: join(
        words(row.status),
        row.intakePercent !== null && `Eaten ${row.intakePercent}%`,
        row.fluidMl !== null && `Fluid ${row.fluidMl} ml`,
        row.missedReason,
        row.note,
      ),
      at: row.servedAt,
      byId: row.servedById,
      evidence: served,
      fluidMl: served ? row.fluidMl : null,
    });
  }
  for (const row of prescriptions) {
    add({
      id: row.id,
      kind: 'PRESCRIPTION',
      category: 'MEDICATION',
      title: `${row.medication.name} ${row.medication.strength}`,
      detail: join(
        `${row.dose.toString()} ${row.medication.unit}`,
        words(row.route),
        row.asNeeded ? 'As needed' : row.times.join(', '),
      ),
      requires: 'medications.read',
    });
  }
  for (const row of doses) {
    add({
      id: row.id,
      kind: 'ADMINISTRATION',
      category: 'MEDICATION',
      title: row.prescription.medication.name,
      detail: join(words(row.outcome), row.reason),
      at: row.occurredAt,
      byId: row.recordedById,
      requires: 'medications.read',
      evidence: true,
      alert:
        row.outcome === 'ADMINISTERED'
          ? null
          : `${row.prescription.medication.name}: ${words(row.outcome).toLowerCase()}`,
    });
  }
  for (const row of therapy) {
    add({
      id: row.id,
      kind: 'THERAPY',
      category: 'MOBILITY',
      title: `Therapy: ${row.purpose}`,
      detail: join(words(row.status), `${row.durationMinutes} minutes`, row.notes),
      time: row.startTime,
      byId: row.therapistId,
      requires: 'rehabilitation.read',
      evidence: row.status === 'ATTENDED',
    });
  }
  for (const row of incidents) {
    add({
      id: row.id,
      kind: 'INCIDENT',
      category: row.category === 'FALL' ? 'MOBILITY' : 'SAFETY',
      title: `Incident ${row.reference}: ${words(row.category)}`,
      detail: join(words(row.severity), row.location, row.immediateAction),
      at: row.occurredAt,
      byId: row.reportedById,
      requires: 'incidents.read',
      alert: `Incident ${row.reference} (${words(row.category).toLowerCase()})`,
    });
  }
  for (const row of observations) {
    const category = OBSERVATION_TO_DAILY[row.category]!;
    add({
      id: row.id,
      kind: 'OBSERVATION',
      category,
      title: `${words(row.category)} observation`,
      detail: row.note,
      at: row.createdAt,
      byId: row.recordedById,
      evidence: true,
      alert: row.concern ? `Concern: ${row.note}` : null,
    });
  }
  for (const row of activities) {
    add({
      id: row.activityId,
      kind: 'ACTIVITY',
      category: 'WELLBEING',
      title: row.activity.title,
      detail: join(words(row.status), row.feedback),
      time: row.activity.startTime,
      evidence: row.status === 'ATTENDED',
    });
  }
  for (const row of escalations) {
    add({
      id: row.id,
      kind: 'ESCALATION',
      category: 'SYMPTOMS',
      title: `Escalation: ${words(row.urgency).toLowerCase()}`,
      detail: join(row.summary, words(row.status)),
      at: row.raisedAt,
      byId: row.raisedById,
      alert: `Escalated: ${row.summary}`,
    });
  }
  for (const row of handovers) {
    add({
      id: row.id,
      kind: 'HANDOVER',
      category: 'HANDOVER',
      title: `${words(row.handover.period)} handover`,
      detail: row.note,
      at: row.handover.createdAt,
      byId: row.handover.createdById,
    });
  }
  for (const row of notes) {
    // The newest signed version; a later unsigned draft is not part of the record yet.
    const version = row.versions.find((item) => item.signedAt);
    if (!version || fromDate(version.occurredOn) !== date) continue;
    add({
      id: row.id,
      kind: 'NOTE',
      category: 'SYMPTOMS',
      title: `${words(row.kind)}: ${version.title}`,
      detail: version.body,
      at: version.createdAt,
      byId: row.authorId,
      requires: 'clinical_notes.read',
    });
  }
  items.sort((a, b) => (a.time ?? '').localeCompare(b.time ?? '') || a.id.localeCompare(b.id));
  const periods = new Map(meals.map((row) => [row.id, row.period as string]));
  return { items, care, periods };
}

async function plannedOf(
  db: Prisma.TransactionClient,
  day: ReportDay,
  care: { activityId: string | null; dueTime: string | null; outcome: keyof typeof CARE_STATE }[],
): Promise<PlannedCheck[]> {
  const { residentId, date } = day;
  const history = await db.residentStatusHistory.findMany({ where: { residentId } });
  // Nothing is expected of a day the resident spent away.
  if (
    !presentOn(
      history.map((item) => ({ ...item, effectiveOn: fromDate(item.effectiveOn) })),
      date,
    )
  ) {
    return [];
  }
  const plans = await db.carePlan.findMany({
    where: { residentId, activatedOn: { lte: toDate(date) } },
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
  const weekday = weekdayOf(date);
  const fromPlan: PlannedCheck[] = (plan?.activities ?? [])
    .filter((activity) => activity.weekdays.includes(weekday))
    .flatMap((activity) =>
      activity.times.map((time) => {
        const record = care.find((r) => r.activityId === activity.id && r.dueTime === time);
        return {
          key: `care:${activity.id}:${time}`,
          category: CARE_TO_DAILY[activity.category]!,
          title: activity.title,
          time,
          recorded: record && CARE_STATE[record.outcome],
        };
      }),
    );
  const schedules = await db.dailyReportSchedule.findMany({
    where: {
      residentId,
      effectiveFrom: { lte: toDate(date) },
      OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: toDate(date) } }],
    },
  });
  return [
    ...fromPlan,
    ...schedules
      .filter((row) => row.weekdays.includes(weekday))
      .map((row) => ({
        key: `schedule:${row.id}`,
        category: row.category,
        title: row.title,
        time: row.time,
      })),
  ];
}

async function residentOf(db: Prisma.TransactionClient, day: ReportDay) {
  const on = toDate(day.date);
  const row = await db.resident.findUniqueOrThrow({
    where: { id: day.residentId },
    include: {
      assignments: { where: { endedAt: null }, include: { user: true } },
      bedAllocations: {
        where: { startsOn: { lte: on }, OR: [{ endsOn: null }, { endsOn: { gt: on } }] },
        include: { bed: { include: { room: true } } },
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
    },
  });
  const born = fromDate(row.dateOfBirth);
  const age =
    Number(day.date.slice(0, 4)) -
    Number(born.slice(0, 4)) -
    (day.date.slice(5) < born.slice(5) ? 1 : 0);
  const bed = row.bedAllocations[0]?.bed;
  return {
    resident: {
      name: `${row.firstName} ${row.lastName}`,
      reference: row.reference,
      age,
      room: bed ? `${bed.room.number} · ${bed.label}` : null,
    },
    careTeam: row.assignments.map(
      (item) => `${item.user.firstName} ${item.user.lastName} (${words(item.careRole)})`,
    ),
  };
}

export async function entriesOf(
  db: Prisma.TransactionClient,
  day: ReportDay,
): Promise<DailyEntryView[]> {
  const rows = await db.dailyReportEntry.findMany({
    where: { reportId: day.id },
    include: { correctedBy: { select: { id: true } } },
    orderBy: [{ observedAt: 'asc' }, { recordedAt: 'asc' }],
  });
  const name = await namesOf(
    db,
    rows.map((row) => row.recordedById),
  );
  return rows.map((row) => ({
    id: row.id,
    category: row.category,
    shift: row.shift,
    time: localParts(row.observedAt, day.timezone).time,
    data: row.data as Record<string, unknown>,
    note: row.note,
    followUp: row.followUp,
    reviewReason: row.reviewReason,
    by: name(row.recordedById),
    byId: row.recordedById,
    role: row.recordedByRole,
    recordedAt: row.recordedAt.toISOString(),
    correctsId: row.correctsId,
    replaced: !!row.correctedBy,
    amendment: !!row.amendmentId,
    scheduledTime: row.scheduledTime,
    requiredAssistance: row.requiredAssistance,
    supportPlanNumber: row.supportPlanNumber,
  }));
}

/**
 * The report as it stands at an instant. Queries run one after another so that the function also
 * works inside a transaction.
 */
export async function buildContent(
  db: Prisma.TransactionClient,
  day: ReportDay,
  at: Date,
  final: boolean,
): Promise<DailyContent> {
  const { items, care, periods } = await sourcesOf(db, day);
  const entries = await entriesOf(db, day);
  const marks = await db.dailyCheckMark.findMany({
    where: { reportId: day.id },
    orderBy: { createdAt: 'asc' },
  });
  const checks = evaluateChecks({
    planned: await plannedOf(db, day, care),
    marks,
    entries,
    sources: items,
    date: day.date,
    timezone: day.timezone,
    at,
    final,
  });
  const diet = await db.dietPlan.findFirst({
    where: { residentId: day.residentId, status: 'ACTIVE', startsOn: { lte: toDate(day.date) } },
    orderBy: { startsOn: 'desc' },
  });
  const allergies = (await allergyWarnings(db, [day.residentId]))(day.residentId);
  const standingAlerts: DailyAlert[] = allergies.items.length
    ? [
        {
          category: 'MEDICATION',
          text: `Allergies: ${allergies.items.map((item) => item.substance).join(', ')}`,
        },
      ]
    : [];
  const morning = await loadMorning(db, day, entries, at, final);
  const rounds = await loadRoundRecords(db, day);
  // Fluid a carer recorded with a meal stands for what the kitchen noted for the same meal.
  const covered = new Set(rounds.filter((row) => row.fluidMl).map((row) => row.activity));
  const counted = items.map((item) =>
    item.kind === 'MEAL' && covered.has(periods.get(item.id)!) ? { ...item, fluidMl: null } : item,
  );
  return {
    ...summarise({
      ...(await residentOf(db, day)),
      entries,
      sources: counted,
      checks,
      targetMl: diet?.fluidTargetMl ?? null,
      standingAlerts,
      rounds,
    }),
    morning: {
      window: morning.window,
      items: morning.items,
      progress: morningProgress(morning.items),
    },
    rounds,
  };
}
