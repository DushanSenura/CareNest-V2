/**
 * Pure rules of the Morning Session: which activities a resident's plans ask for on a day, and
 * where each stands. Times are the facility's local wall clock.
 */
import type { DailyEntryView, MorningItem, MorningProgress } from '@carenest/types';
import {
  describeDailyData,
  HEALTH_MEASURES,
  HEALTH_WINDOW_MINUTES,
  MORNING_ACTIVITIES,
  MORNING_ASSISTANCE,
  type MorningSectionKey,
  type MorningState,
  morningStateOf,
  SUPPORT_PLAN_LEVELS,
  type SupportAnswers,
  supportSection,
} from '@carenest/validation';
import { GRACE_MINUTES } from '../care/schedule.js';

export const DEFAULT_WINDOW = { from: '06:00', to: '11:59' };
export type Window = typeof DEFAULT_WINDOW;

export const within = (time: string | null, window: Window) =>
  !!time && time >= window.from && time <= window.to;

export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** A schedule that applies on the day, a resident's own already preferred to the facility's. */
export interface ScheduleSetting {
  itemKey: string;
  own: boolean;
  enabled: boolean;
  required: boolean;
  time: string;
  weekdays: number[];
}

export interface PlanRecord {
  by: string | null;
  at: string | null;
}

export interface MorningInput {
  window: Window;
  weekday: number;
  /** The facility's clock now, in minutes of the report's day; past days are beyond it. */
  nowMinutes: number;
  final: boolean;
  /** Null when no support plan is in effect. */
  support: SupportAnswers | null;
  schedules: ScheduleSetting[];
  /** The report's entries; replaced ones are ignored. */
  entries: DailyEntryView[];
  carePlan: {
    activityId: string;
    section: MorningSectionKey;
    title: string;
    time: string;
    instruction: string | null;
    outcome: 'DONE' | 'PARTLY_DONE' | 'REFUSED' | 'NOT_DONE' | null;
    record: PlanRecord | null;
  }[];
  meals: ({ time: string | null; detail: string; refused: boolean } & PlanRecord)[];
  vitals: ({ time: string; measures: string[]; id: string } & PlanRecord)[];
  medications: ({
    id: string;
    title: string;
    time: string;
    outcome: 'ADMINISTERED' | 'REFUSED' | 'MISSED' | 'WITHHELD' | null;
    treatment: boolean;
  } & PlanRecord)[];
  therapy: ({
    id: string;
    title: string;
    time: string;
    status: string;
  } & PlanRecord)[];
}

type Rule = 'required' | 'optional' | 'hidden';

/** Which routine activities the support plan makes necessary, possible or irrelevant. */
export function ruleOf(key: string, support: SupportAnswers | null): Rule {
  const answer = (section: string) => support?.[section];
  const has = (section: string, ...options: string[]) =>
    options.some((option) => answer(section)?.options.includes(option));
  const level = (section: string) => answer(section)?.level ?? 'NOT_ASSESSED';
  const helped = (section: string) => ['SOME', 'FULL'].includes(level(section));
  const answered = (section: string) => {
    const value = answer(section);
    return !!value && (value.options.length > 0 || value.level !== 'NOT_ASSESSED');
  };
  const when = (condition: boolean, otherwise: Rule = 'hidden'): Rule =>
    condition ? 'required' : otherwise;
  const dentures = has('oral', 'DENTURES', 'PARTIAL_DENTURES');
  const teeth =
    has('oral', 'NATURAL_TEETH', 'PARTIAL_DENTURES') ||
    (!dentures && !has('oral', 'NO_NATURAL_TEETH'));
  const aids = has('mobility-aids', 'FRAME', 'STICK', 'WHEELCHAIR', 'OTHER');

  switch (key) {
    case 'WAKE_UP':
    case 'FACE_WASH':
    case 'HAND_WASH':
    case 'GROOMING':
    case 'CLOTHING':
    case 'APPEARANCE':
    case 'CALL_BELL_REACH':
    case 'PATHWAYS':
    case 'FLOOR':
    case 'HANDOVER':
      return 'required';
    // Only on the days a schedule gives.
    case 'HAIR_WASH':
    case 'SHAVING':
    case 'NAIL_CARE':
    case 'PRESSURE_RELIEF':
    case 'EXERCISE':
    case 'REPOSITIONING':
      return 'hidden';
    case 'TEETH':
      return when(teeth);
    case 'DENTURE_CLEAN':
    case 'DENTURE_FIT':
      return when(dentures);
    case 'SKIN_INSPECTION':
      return when(answered('skin-eye'), 'optional');
    case 'SKIN_CLEANING':
      return when(helped('skin-eye'), 'optional');
    case 'MOISTURISER':
      return when(has('skin-eye', 'EMOLLIENTS'));
    case 'EYE_CARE':
      return when(has('skin-eye', 'EYE'));
    case 'TOILETING':
      return level('toileting') === 'NOT_APPLICABLE' ? 'optional' : 'required';
    case 'PAD_CHECK':
      return when(has('toileting', 'PADS', 'KYLIE'));
    case 'CONTINENCE_CARE':
      return has('toileting', 'PADS', 'KYLIE') ? 'optional' : 'hidden';
    case 'CATHETER_CARE':
      return when(has('toileting', 'CATHETER'));
    case 'STOMA_CARE':
      return when(has('toileting', 'STOMA'));
    case 'GLASSES':
      return when(has('communication', 'GLASSES'));
    case 'HEARING_AID':
      return when(has('communication', 'HEARING_AID'));
    case 'COMMUNICATION_AID':
    case 'TRANSLATION':
      return when(has('communication', 'AIDS'));
    case 'BED_CHAIR':
      return when(helped('transfers'), 'optional');
    case 'CHAIR_WHEELCHAIR':
      if (!has('mobility-aids', 'WHEELCHAIR')) return 'hidden';
      return when(helped('transfers'), 'optional');
    case 'WALKING':
      return when(helped('ambulation'), 'optional');
    case 'AID_PREPARATION':
      return when(aids);
    case 'EQUIPMENT_READY':
      return when(aids, 'optional');
    default:
      return 'optional';
  }
}

const levelLabel = (support: SupportAnswers | null, section?: string) => {
  const level = section ? support?.[section]?.level : undefined;
  if (!level || level === 'NOT_ASSESSED') return null;
  return SUPPORT_PLAN_LEVELS.find(([value]) => value === level)![1];
};

/** The plan's own words for one of its sections. */
export function instructionOf(support: SupportAnswers | null, section?: string): string | null {
  const value = section ? support?.[section] : undefined;
  if (!value || !section) return null;
  const info = supportSection(section)!;
  const chosen = value.options.map((option) => info.options.find(([key]) => key === option)?.[1]);
  const level = levelLabel(support, section);
  const parts = [level, ...chosen, value.detail, value.service].filter(Boolean);
  return parts.length ? `${info.title}: ${parts.join(' · ')}` : null;
}

/** Where something stands that has no record yet. */
function unrecorded(
  input: MorningInput,
  time: string | null,
  required: boolean,
): Extract<MorningState, 'PENDING' | 'OVERDUE' | 'MISSED'> {
  if (!required) return 'PENDING';
  if (input.final) return 'MISSED';
  const due = time ? minutesOf(time) + GRACE_MINUTES : minutesOf(input.window.to);
  return input.nowMinutes > due ? 'OVERDUE' : 'PENDING';
}

const blank = {
  planned: null,
  instruction: null,
  detail: null,
  by: null,
  recordedAt: null,
  activityId: null,
} satisfies Partial<MorningItem>;

const standing = (entries: DailyEntryView[]) =>
  entries
    .filter((entry) => !entry.replaced)
    .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));

function activityItems(input: MorningInput): MorningItem[] {
  const items: MorningItem[] = [];
  const recorded = standing(input.entries).filter((entry) => entry.category === 'MORNING');
  for (const activity of MORNING_ACTIVITIES) {
    const own = recorded.filter((entry) => entry.data.activity === activity.key);
    // A resident's own setting is preferred to the facility's.
    const setting = input.schedules
      .filter((row) => row.itemKey === activity.key)
      .sort((a, b) => Number(b.own) - Number(a.own))[0];
    let rule = ruleOf(activity.key, input.support);
    if (setting) {
      rule =
        setting.enabled && setting.weekdays.includes(input.weekday)
          ? setting.required
            ? 'required'
            : 'optional'
          : 'hidden';
    }
    // Care that was given is shown whether or not it was asked for.
    if (rule === 'hidden' && own.length === 0) continue;
    const required = rule === 'required';
    const time = setting && rule !== 'hidden' ? setting.time : null;
    const latest = own.at(-1);
    let state: MorningState = unrecorded(input, time, required);
    if (latest) {
      state = morningStateOf(latest.data);
      // A concern raised earlier stays until someone replaces that entry.
      if (own.some((entry) => morningStateOf(entry.data) === 'REQUIRES_REVIEW')) {
        state = 'REQUIRES_REVIEW';
      }
      if (state === 'PENDING') state = unrecorded(input, time, required);
    }
    const planned = levelLabel(input.support, activity.support);
    items.push({
      ...blank,
      key: activity.key,
      section: activity.section,
      kind: 'ACTIVITY',
      title: activity.title,
      required,
      time,
      state,
      planned,
      instruction: instructionOf(input.support, activity.support),
      detail: latest
        ? [
            describeDailyData('MORNING', latest.data).replace(`${activity.title} · `, ''),
            latest.note,
          ]
            .filter(Boolean)
            .join(' · ')
        : null,
      by: latest?.by ?? null,
      recordedAt: latest?.recordedAt ?? null,
    });
  }
  return items;
}

function breakfastItems(input: MorningInput): MorningItem[] {
  const meals = standing(input.entries).filter((entry) => entry.category === 'NUTRITION');
  const of = (meal: string) => meals.filter((entry) => entry.data.meal === meal);
  const assistance = instructionOf(input.support, 'meal-assistance');
  const breakfast = of('BREAKFAST').at(-1);
  const served = input.meals.at(-1);
  let state: MorningState = unrecorded(input, null, true);
  if (breakfast) {
    state = breakfast.data.intake === 'REFUSED' ? 'DECLINED' : 'COMPLETED';
    if (
      breakfast.reviewReason ||
      breakfast.data.dietCheck === 'CONCERN' ||
      breakfast.data.swallowingDifficulty === true ||
      breakfast.data.coughingOrChoking === true
    ) {
      state = 'REQUIRES_REVIEW';
    }
  } else if (served) {
    state = served.refused ? 'DECLINED' : 'COMPLETED';
  }
  const snacks = of('MORNING_SNACK');
  return [
    {
      ...blank,
      key: 'BREAKFAST',
      section: 'BREAKFAST',
      kind: 'BREAKFAST',
      title: 'Breakfast',
      required: true,
      time: null,
      state,
      planned: levelLabel(input.support, 'meal-assistance'),
      instruction: assistance,
      detail: breakfast ? describeDailyData('NUTRITION', breakfast.data) : (served?.detail ?? null),
      by: breakfast?.by ?? served?.by ?? null,
      recordedAt: breakfast?.recordedAt ?? served?.at ?? null,
    },
    {
      ...blank,
      key: 'SNACK',
      section: 'BREAKFAST',
      kind: 'SNACK',
      title: 'Morning snacks',
      required: false,
      time: null,
      state: snacks.length ? 'COMPLETED' : 'PENDING',
      detail: snacks.length ? `${snacks.length} recorded` : null,
      by: snacks.at(-1)?.by ?? null,
      recordedAt: snacks.at(-1)?.recordedAt ?? null,
    },
  ];
}

/** The morning's bowel observation. Nothing recorded is nothing known. */
export function bowelStatusOf(data: Record<string, unknown>): string | null {
  if (data.kind === 'URINE') return null;
  return (data.bowelStatus as string | undefined) ?? (data.bristol ? 'BO' : null);
}

function bowelItem(input: MorningInput): MorningItem {
  const latest = standing(input.entries)
    .filter((entry) => entry.category === 'ELIMINATION' && within(entry.time, input.window))
    .filter((entry) => bowelStatusOf(entry.data))
    .at(-1);
  return {
    ...blank,
    key: 'BOWEL',
    section: 'TOILETING',
    kind: 'BOWEL',
    title: 'Morning bowel observation',
    required: true,
    time: null,
    state: latest
      ? latest.reviewReason
        ? 'REQUIRES_REVIEW'
        : 'COMPLETED'
      : unrecorded(input, null, true),
    detail: latest ? describeDailyData('ELIMINATION', latest.data) : null,
    by: latest?.by ?? null,
    recordedAt: latest?.recordedAt ?? null,
  };
}

const OUTCOME_STATE = {
  DONE: 'COMPLETED',
  PARTLY_DONE: 'COMPLETED',
  REFUSED: 'DECLINED',
  NOT_DONE: 'MISSED',
} as const;

const DOSE_STATE = {
  ADMINISTERED: 'COMPLETED',
  REFUSED: 'DECLINED',
  MISSED: 'MISSED',
  WITHHELD: 'NOT_APPLICABLE',
} as const;

function recordItems(input: MorningInput): MorningItem[] {
  const carePlan = input.carePlan.map((slot): MorningItem => ({
    ...blank,
    key: `care:${slot.activityId}:${slot.time}`,
    section: slot.section,
    kind: 'CARE_PLAN',
    title: slot.title,
    required: true,
    time: slot.time,
    state: slot.outcome ? OUTCOME_STATE[slot.outcome] : unrecorded(input, slot.time, true),
    instruction: slot.instruction,
    by: slot.record?.by ?? null,
    recordedAt: slot.record?.at ?? null,
    activityId: slot.activityId,
  }));
  const medications = input.medications.map((dose): MorningItem => ({
    ...blank,
    key: `dose:${dose.id}:${dose.time}`,
    section: 'MEDICATION',
    kind: 'MEDICATION',
    title: dose.title,
    required: true,
    time: dose.time,
    state: dose.outcome ? DOSE_STATE[dose.outcome] : unrecorded(input, dose.time, true),
    by: dose.by,
    recordedAt: dose.at,
  }));
  const therapy = input.therapy.map((session): MorningItem => ({
    ...blank,
    key: `therapy:${session.id}`,
    section: 'MOBILITY',
    kind: 'THERAPY',
    title: session.title,
    required: true,
    time: session.time,
    state:
      session.status === 'ATTENDED'
        ? 'COMPLETED'
        : session.status === 'SCHEDULED'
          ? unrecorded(input, session.time, true)
          : session.status === 'MISSED'
            ? 'MISSED'
            : 'DECLINED',
    by: session.by,
    recordedAt: session.at,
  }));
  return [...carePlan, ...medications, ...therapy];
}

/**
 * Scheduled measurements. One answers a check only when taken close to the scheduled time, so
 * that an earlier, unrelated measurement does not count.
 */
function healthItems(input: MorningInput): MorningItem[] {
  return input.schedules
    .filter(
      (row) =>
        row.itemKey.startsWith('health:') &&
        row.enabled &&
        row.weekdays.includes(input.weekday) &&
        within(row.time, input.window),
    )
    .map((row): MorningItem => {
      const measure = row.itemKey.slice('health:'.length);
      const close = (time: string) =>
        Math.abs(minutesOf(time) - minutesOf(row.time)) <= HEALTH_WINDOW_MINUTES;
      let found: (PlanRecord & { review?: boolean }) | undefined;
      if (measure === 'mood') {
        const entry = standing(input.entries)
          .filter((item) => item.category === 'WELLBEING' && close(item.time))
          .at(-1);
        found = entry && { by: entry.by, at: entry.recordedAt, review: !!entry.reviewReason };
      } else {
        found = input.vitals.filter((v) => v.measures.includes(measure) && close(v.time)).at(-1);
      }
      return {
        ...blank,
        key: `${row.itemKey}:${row.time}`,
        section: 'HEALTH',
        kind: 'HEALTH',
        title: HEALTH_MEASURES.find(([key]) => key === measure)?.[1] ?? measure,
        required: row.required,
        time: row.time,
        state: found
          ? found.review
            ? 'REQUIRES_REVIEW'
            : 'COMPLETED'
          : unrecorded(input, row.time, row.required),
        by: found?.by ?? null,
        recordedAt: found?.at ?? null,
      };
    });
}

export const morningItems = (input: MorningInput): MorningItem[] => [
  ...activityItems(input),
  ...breakfastItems(input),
  bowelItem(input),
  ...recordItems(input),
  ...healthItems(input),
];

/** Optional, unscheduled and inapplicable items are outside the count. */
export function morningProgress(items: MorningItem[]): MorningProgress {
  const counted = items.filter(
    (item) => item.required && item.state !== 'NOT_APPLICABLE' && item.state !== 'NOT_SCHEDULED',
  );
  const count = (state: MorningState) => counted.filter((item) => item.state === state).length;
  const completed = count('COMPLETED');
  return {
    applicable: counted.length,
    completed,
    pending: count('PENDING'),
    overdue: count('OVERDUE'),
    declined: count('DECLINED'),
    missed: count('MISSED'),
    requiresReview: items.filter((item) => item.state === 'REQUIRES_REVIEW').length,
    percent: counted.length ? Math.round((completed / counted.length) * 100) : null,
  };
}

/**
 * A stored morning after an amendment: only the items the added entries bear on are worked out
 * again; everything else stays as it was finalized.
 */
export function amendedItems(
  before: MorningItem[],
  fresh: MorningItem[],
  added: Pick<DailyEntryView, 'category' | 'data'>[],
): MorningItem[] {
  const bearsOn = (item: MorningItem) =>
    added.some(
      (entry) =>
        (entry.category === 'MORNING' && item.key === entry.data.activity) ||
        (entry.category === 'NUTRITION' && ['BREAKFAST', 'SNACK'].includes(item.key)) ||
        (entry.category === 'ELIMINATION' && item.key === 'BOWEL') ||
        (entry.category === 'WELLBEING' && item.key.startsWith('health:mood')),
    );
  const again = new Map(fresh.filter(bearsOn).map((item) => [item.key, item]));
  const kept = before.map((item) => again.get(item.key) ?? item);
  const known = new Set(before.map((item) => item.key));
  return [...kept, ...[...again.values()].filter((item) => !known.has(item.key))];
}

/** What the morning's records say, in plain statements. It draws no conclusion. */
export function summaryOf(items: MorningItem[], fluidMl: number): string[] {
  const named = (states: string[]) =>
    items.filter((item) => states.includes(item.state)).map((item) => item.title);
  const line = (label: string, list: string[]) =>
    list.length ? `${label} (${list.length}): ${list.join(', ')}.` : null;
  const breakfast = items.find((item) => item.key === 'BREAKFAST');
  return [
    line('Completed', named(['COMPLETED'])),
    line('Declined', named(['DECLINED'])),
    line('Missed', named(['MISSED'])),
    line('Needs review', named(['REQUIRES_REVIEW'])),
    line(
      'Outstanding',
      items
        .filter((item) => item.required && ['PENDING', 'OVERDUE'].includes(item.state))
        .map((item) => item.title),
    ),
    breakfast?.detail ? `Breakfast: ${breakfast.detail}.` : null,
    `Fluid recorded this morning: ${fluidMl} ml.`,
  ].filter((value): value is string => !!value);
}

export const assistanceLabel = (value: string) =>
  MORNING_ASSISTANCE.find(([key]) => key === value)?.[1] ?? value;
