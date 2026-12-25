/**
 * Pure rules of the care rounds: which activities a resident's plans ask for in a round, and where
 * each stands. Times are the facility's local wall clock. The night round runs past midnight, so
 * times are measured in minutes from the start of the day the round began.
 */
import type { RoundItem, RoundProgress } from '@carenest/types';
import {
  assistanceLabel,
  type RoundActivity,
  ROUND_ACTIVITIES,
  SUPPORT_PLAN_LEVELS,
  type SupportAnswers,
} from '@carenest/validation';

/** How long after its time an activity may wait before it is late. */
export const ROUND_GRACE_MINUTES = 60;

export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

export interface RoundPeriodTimes {
  from: string;
  to: string;
}

/** Minutes from midnight of the round's first day; times before the start belong to the next day. */
export const roundMinute = (time: string, period: RoundPeriodTimes) =>
  minutesOf(time) + (period.to < period.from && time < period.from ? 24 * 60 : 0);

export interface RoundSchedule {
  itemKey: string;
  enabled: boolean;
  required: boolean;
  time: string;
  weekdays: number[];
}

export interface RoundRecordRow {
  id: string;
  activity: string;
  status: string;
  assistance: string | null;
  service: string | null;
  data: Record<string, unknown>;
  note: string | null;
  time: string;
  by: string;
  recordedAt: string;
}

export interface RoundCarePlanItem {
  activityId: string;
  title: string;
  time: string;
  /** The calendar day the activity belongs to. */
  date?: string;
  category?: string;
  instruction: string | null;
  outcome: 'DONE' | 'PARTLY_DONE' | 'REFUSED' | 'NOT_DONE' | null;
  by: string | null;
  at: string | null;
}

export interface RoundInput {
  period: RoundPeriodTimes;
  weekday: number;
  /** The facility's clock now, in minutes from midnight of the round's first day. */
  nowMinutes: number;
  support: SupportAnswers | null;
  schedules: RoundSchedule[];
  /** Records of the round, newest last. */
  records: RoundRecordRow[];
  carePlan: RoundCarePlanItem[];
  /** The approved diet, in words, for the meals. */
  diet: string | null;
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
  const when = (condition: boolean, otherwise: Rule = 'optional'): Rule =>
    condition ? 'required' : otherwise;
  // With no plan nothing is known, so the common care is offered rather than required.
  const unknown = !support;

  switch (key) {
    case 'LUNCH':
    case 'DINNER':
    case 'NIGHTWEAR':
    case 'BEDTIME':
    case 'SLEEP_CHECK':
    case 'SAFETY_NIGHT':
    case 'HANDOVER_PM':
    case 'HANDOVER_EVE':
    case 'HANDOVER_NIGHT':
      return 'required';
    case 'TOILETING_PM':
    case 'TOILETING_EVE':
      return unknown || level('toileting') === 'NOT_APPLICABLE' ? 'optional' : 'required';
    case 'MOBILITY_PM':
      return when(helped('ambulation') || has('mobility-aids', 'FRAME', 'STICK', 'WHEELCHAIR'));
    case 'EVENING_CARE':
      return when(helped('showering'));
    case 'ORAL_PM':
      return answered('oral') ? 'required' : 'optional';
    case 'SKIN_PM':
      return unknown ? 'optional' : when(answered('skin-eye'), 'hidden');
    case 'CONTINENCE_NIGHT':
      if (has('toileting', 'PADS', 'KYLIE', 'CATHETER', 'STOMA')) return 'required';
      return helped('toileting') ? 'optional' : 'hidden';
    case 'HYDRATION_NIGHT':
      return answered('fluids') ? 'optional' : 'hidden';
    case 'REST':
    case 'SOCIAL':
    case 'COMFORT':
      return 'optional';
    case 'AFTERNOON_SNACK':
      return answered('diet') || answered('fluids') ? 'optional' : 'hidden';
    // Only when a schedule, a clinician or a plan asks for them.
    case 'REHAB':
    case 'REPOSITIONING':
    case 'CLINICAL_PM':
    case 'CLINICAL_EVE':
    case 'CLINICAL_NIGHT':
    default:
      return 'hidden';
  }
}

const levelOf = (support: SupportAnswers | null, section?: string) => {
  const level = section ? support?.[section]?.level : undefined;
  if (!level || level === 'NOT_ASSESSED' || level === 'NOT_APPLICABLE') return null;
  return SUPPORT_PLAN_LEVELS.find(([value]) => value === level)?.[1] ?? null;
};

const describe = (record: RoundRecordRow, definition?: RoundActivity) => {
  const parts: string[] = [];
  for (const field of definition?.fields ?? []) {
    const value = record.data[field.name];
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value) && value.length === 0) continue;
    const label = (item: unknown) =>
      field.options?.find(([option]) => option === item)?.[1] ?? String(item);
    const shown = Array.isArray(value) ? value.map(label).join(', ') : label(value);
    parts.push(field.type === 'text' ? shown : `${field.label}: ${shown}`);
  }
  return parts.join(' · ') || null;
};
export const detailOf = describe;

const OUTCOMES: Record<NonNullable<RoundCarePlanItem['outcome']>, string> = {
  DONE: 'COMPLETED',
  PARTLY_DONE: 'PARTIALLY_COMPLETED',
  REFUSED: 'DECLINED',
  NOT_DONE: 'UNABLE',
};

function stateOf(time: string, recorded: string | null, input: RoundInput): string {
  if (recorded) return recorded;
  const at = roundMinute(time, input.period);
  const end = roundMinute(input.period.to, input.period);
  if (input.nowMinutes > end) return 'MISSED';
  return input.nowMinutes > at + ROUND_GRACE_MINUTES ? 'OVERDUE' : 'PENDING';
}

export function roundItems(round: string, input: RoundInput): RoundItem[] {
  const items: RoundItem[] = [];
  for (const activity of ROUND_ACTIVITIES.filter((item) => item.round === round)) {
    const schedule = input.schedules.find((row) => row.itemKey === activity.key);
    const today =
      !schedule || schedule.weekdays.length === 0 || schedule.weekdays.includes(input.weekday);
    let rule = ruleOf(activity.key, input.support);
    let source = rule === 'hidden' ? '' : input.support ? 'Support plan' : 'Facility routine';
    if (schedule) {
      if (!schedule.enabled || !today) rule = 'hidden';
      else {
        rule = schedule.required ? 'required' : 'optional';
        source = 'Care schedule';
      }
    }
    const records = input.records.filter((record) => record.activity === activity.key);
    // What was done is shown whatever the rules now say.
    if (rule === 'hidden' && records.length === 0) continue;
    if (rule === 'hidden') source = 'Recorded';
    const last = records.at(-1);
    const answer = activity.support ? input.support?.[activity.support] : undefined;
    const time = schedule?.time ?? activity.time;
    const meal =
      activity.key === 'LUNCH' || activity.key === 'DINNER' || activity.key === 'AFTERNOON_SNACK';
    items.push({
      key: activity.key,
      kind: 'ACTIVITY',
      title: activity.title,
      icon: activity.icon,
      time,
      required: rule === 'required',
      source,
      state: stateOf(time, last?.status ?? null, input),
      planned: levelOf(input.support, activity.support),
      service: answer?.service || null,
      instruction: [answer?.detail, meal ? input.diet : null].filter(Boolean).join('. ') || null,
      clinical: !!activity.clinical,
      repeatable: !!activity.repeatable,
      records: records.length,
      lastRecordedAt: last?.recordedAt ?? null,
      by: last?.by ?? null,
      detail: last ? describe(last, activity) : null,
      activityId: null,
    });
  }
  for (const slot of input.carePlan) {
    items.push({
      key: `plan:${slot.activityId}:${slot.time}`,
      kind: 'CARE_PLAN',
      title: slot.title,
      date: slot.date,
      category: slot.category,
      icon: 'clipboard',
      time: slot.time,
      required: true,
      source: 'Care plan',
      state: stateOf(slot.time, slot.outcome ? OUTCOMES[slot.outcome] : null, input),
      planned: null,
      service: null,
      instruction: slot.instruction,
      clinical: false,
      repeatable: false,
      records: slot.outcome ? 1 : 0,
      lastRecordedAt: slot.at,
      by: slot.by,
      detail: null,
      activityId: slot.activityId,
    });
  }
  return items.sort(
    (a, b) =>
      roundMinute(a.time, input.period) - roundMinute(b.time, input.period) ||
      a.title.localeCompare(b.title),
  );
}

export function roundProgress(items: RoundItem[]): RoundProgress {
  const required = items.filter((item) => item.required && item.state !== 'NOT_APPLICABLE');
  const count = (...states: string[]) =>
    required.filter((item) => states.includes(item.state)).length;
  const completed = count('COMPLETED', 'PARTIALLY_COMPLETED');
  return {
    applicable: required.length,
    completed,
    pending: count('PENDING'),
    overdue: count('OVERDUE'),
    missed: count('MISSED'),
    declined: count('DECLINED', 'UNABLE'),
    requiresReview: items.filter((item) => item.state === 'REQUIRES_REVIEW').length,
    percent: required.length ? Math.round((completed / required.length) * 100) : null,
  };
}

export { assistanceLabel };
