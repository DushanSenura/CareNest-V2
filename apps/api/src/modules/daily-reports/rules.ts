/** Pure rules of the Daily Resident Report. Times are the facility's local wall clock. */
import type {
  DailyAlert,
  DailyCheckState,
  DailyCheckView,
  DailyContent,
  DailyEntryView,
  DailyHydration,
  DailyProgress,
  DailySourceItem,
  ReportRoundRecord,
} from '@carenest/types';
import {
  categoryInfo,
  DAILY_SHIFTS,
  type DailyCategoryKey,
  type DailyShiftKey,
  describeDailyData,
  morningStateOf,
} from '@carenest/validation';
import { addDays } from '../accommodation/state.js';
import { GRACE_MINUTES } from '../care/schedule.js';
import { zonedInstant } from '../scheduling/time.js';

/** A report stays open until midnight at the end of its day, in the facility's timezone. */
export const deadlineOf = (date: string, timezone: string) =>
  zonedInstant(addDays(date, 1), '00:00', timezone);

export function shiftOf(time: string): DailyShiftKey {
  if (time >= '06:00' && time < '12:00') return 'MORNING';
  if (time >= '12:00' && time < '17:00') return 'AFTERNOON';
  if (time >= '17:00' && time < '21:00') return 'EVENING';
  return 'NIGHT';
}

export const CARE_TO_DAILY: Record<string, DailyCategoryKey> = {
  HYGIENE: 'PERSONAL_CARE',
  BATHING_GROOMING: 'PERSONAL_CARE',
  TOILETING: 'PERSONAL_CARE',
  MOBILITY: 'MOBILITY',
  MEALS: 'NUTRITION',
  HYDRATION: 'HYDRATION',
  SLEEP: 'SLEEP',
  WELLBEING: 'WELLBEING',
  ACTIVITY: 'WELLBEING',
  OTHER: 'HANDOVER',
};

export interface PlannedCheck {
  key: string;
  category: DailyCategoryKey;
  title: string;
  time: string;
  /** Set when the care plan's own record says what happened. */
  recorded?: DailyCheckState;
}

export interface Mark {
  checkKey: string;
  status: 'DECLINED' | 'NOT_APPLICABLE' | 'REQUIRES_REVIEW';
  reason: string;
}

/**
 * Where each expected check stands. A mark given by staff wins. At finalization a check that was
 * expected and has nothing to show for it is missed; nothing else is filled in.
 */
export function evaluateChecks(input: {
  planned: PlannedCheck[];
  marks: Mark[];
  entries: DailyEntryView[];
  sources: DailySourceItem[];
  date: string;
  timezone: string;
  at: Date;
  final: boolean;
}): DailyCheckView[] {
  const latest = new Map(input.marks.map((mark) => [mark.checkKey, mark]));
  return input.planned
    .map((check) => {
      const shift = shiftOf(check.time);
      const mark = latest.get(check.key);
      const shown =
        check.key.startsWith('schedule:') &&
        [
          ...input.entries.filter((entry) => !entry.replaced),
          ...input.sources.filter((item) => item.evidence),
        ].some((item) => item.category === check.category && item.shift === shift);
      const late =
        input.at.getTime() >
        zonedInstant(input.date, check.time, input.timezone).getTime() + GRACE_MINUTES * 60_000;
      const open: DailyCheckState = input.final ? 'MISSED' : late ? 'OVERDUE' : 'PENDING';
      return {
        key: check.key,
        category: check.category,
        title: check.title,
        time: check.time,
        shift,
        state: mark?.status ?? check.recorded ?? (shown ? 'COMPLETED' : open),
        reason: mark?.reason ?? null,
      };
    })
    .sort((a, b) => a.time.localeCompare(b.time) || a.title.localeCompare(b.title));
}

export function progressOf(checks: DailyCheckView[]): DailyProgress {
  const count = (state: DailyCheckState) => checks.filter((check) => check.state === state).length;
  const notApplicable = count('NOT_APPLICABLE');
  const applicable = checks.length - notApplicable;
  const completed = count('COMPLETED');
  return {
    applicable,
    completed,
    pending: count('PENDING'),
    overdue: count('OVERDUE'),
    missed: count('MISSED'),
    declined: count('DECLINED'),
    requiresReview: count('REQUIRES_REVIEW'),
    notApplicable,
    percent: applicable ? Math.round((completed / applicable) * 100) : null,
  };
}

/**
 * Fluid from report entries, care records, meals and care rounds. Progress only against an own
 * target.
 */
export function hydrationOf(
  entries: DailyEntryView[],
  sources: DailySourceItem[],
  targetMl: number | null,
  rounds: Pick<ReportRoundRecord, 'time' | 'fluidMl'>[] = [],
): DailyHydration {
  const byShift: Record<string, number> = Object.fromEntries(DAILY_SHIFTS.map((s) => [s, 0]));
  let totalMl = 0;
  const add = (shift: string | null, amount: number) => {
    totalMl += amount;
    if (shift) byShift[shift] = (byShift[shift] ?? 0) + amount;
  };
  for (const entry of entries) {
    if (entry.category === 'HYDRATION' && !entry.replaced && !entry.data.refused) {
      add(entry.shift, Number(entry.data.consumedMl) || 0);
    }
  }
  for (const item of sources) if (item.fluidMl) add(item.shift, item.fluidMl);
  for (const record of rounds) if (record.fluidMl) add(shiftOf(record.time), record.fluidMl);
  return {
    totalMl,
    targetMl,
    percent: targetMl ? Math.round((totalMl / targetMl) * 100) : null,
    byShift,
  };
}

function entryAlert(entry: DailyEntryView): string | null {
  const data = entry.data;
  const list = (name: string) => (data[name] as string[] | undefined) ?? [];
  if (entry.reviewReason) return `Review asked: ${entry.reviewReason}`;
  if (entry.category === 'MORNING' && morningStateOf(data) === 'REQUIRES_REVIEW') {
    return describeDailyData(entry.category, data);
  }
  if (entry.category === 'NUTRITION' && data.dietCheck === 'CONCERN') {
    return 'A dietary concern was noted';
  }
  if (entry.category === 'SYMPTOMS' && (data.severity === 'SEVERE' || data.escalated === true)) {
    return describeDailyData(entry.category, data);
  }
  if (entry.category === 'WELLBEING' && data.suddenChange === true) {
    return 'Sudden change from usual';
  }
  if (entry.category === 'SAFETY' && data.status === 'UNSAFE') {
    return describeDailyData(entry.category, data);
  }
  if (
    entry.category === 'SKIN' &&
    list('findings').some((f) => f === 'PRESSURE_INJURY' || f === 'POSSIBLE_INFECTION')
  ) {
    return describeDailyData(entry.category, data);
  }
  if (
    entry.category === 'MOBILITY' &&
    list('concerns').some((c) => c === 'FALL' || c === 'NEAR_FALL')
  ) {
    return 'A fall or near fall was noted';
  }
  return null;
}

export function alertsOf(entries: DailyEntryView[], sources: DailySourceItem[]): DailyAlert[] {
  const alerts: DailyAlert[] = [];
  for (const entry of entries) {
    const text = !entry.replaced && entryAlert(entry);
    if (text) alerts.push({ category: entry.category, text: `${entry.time} · ${text}` });
  }
  for (const item of sources) {
    if (item.alert) alerts.push({ category: item.category, text: item.alert });
  }
  return alerts;
}

export function contributorsOf(
  entries: DailyEntryView[],
  sources: DailySourceItem[],
  rounds: ReportRoundRecord[] = [],
): DailyContent['contributors'] {
  const people = new Map<string, { name: string; role: string; count: number }>();
  const add = (id: string, name: string, role: string) => {
    const person = people.get(id) ?? { name, role, count: 0 };
    person.count += 1;
    person.role ||= role;
    people.set(id, person);
  };
  for (const entry of entries) add(entry.byId, entry.by, entry.role);
  for (const item of sources) {
    if (item.byId && item.evidence) add(item.byId, item.by ?? 'Unknown', '');
  }
  // Clinical care is named only to those who may read it, so it is not counted here.
  for (const record of rounds) {
    if (!record.clinical) add(record.byId, record.by, record.role);
  }
  return [...people.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Everything that follows from the entries, source records and checks. */
export function summarise(
  content: Pick<DailyContent, 'resident' | 'careTeam' | 'entries' | 'sources' | 'checks'> & {
    targetMl: number | null;
    standingAlerts?: DailyAlert[];
    rounds?: ReportRoundRecord[];
    /** False where an earlier revision was totalled without the care rounds. */
    countRoundFluid?: boolean;
  },
): DailyContent {
  const { targetMl, standingAlerts = [], rounds = [], countRoundFluid = true, ...rest } = content;
  return {
    ...rest,
    progress: progressOf(rest.checks),
    hydration: hydrationOf(rest.entries, rest.sources, targetMl, countRoundFluid ? rounds : []),
    contributors: contributorsOf(rest.entries, rest.sources, rounds),
    alerts: [...standingAlerts, ...alertsOf(rest.entries, rest.sources)],
  };
}

/** One category as lines of text, for showing what an amendment changed. */
export function linesOf(content: DailyContent, category: string): string[] {
  return [
    ...content.entries
      .filter((entry) => entry.category === category && !entry.replaced)
      .map((entry) =>
        [entry.time, describeDailyData(category, entry.data), entry.note]
          .filter(Boolean)
          .join(' · '),
      ),
    ...content.sources
      .filter((item) => item.category === category)
      .map((item) => [item.time, item.title, item.detail].filter(Boolean).join(' · ')),
    ...content.checks
      .filter((check) => check.category === category)
      .map(
        (check) => `${check.time} ${check.title}: ${check.state.toLowerCase().replace('_', ' ')}`,
      ),
  ];
}

export const titleOf = (category: string) => categoryInfo(category as DailyCategoryKey).title;
