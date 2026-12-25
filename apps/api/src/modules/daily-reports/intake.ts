/**
 * Pure rules for counting food, fluid and bowel observations that can be recorded in more than one
 * place. Two records are the same event only when the records themselves say so: the same meal of
 * the same day, or a later care round record replacing an earlier one.
 */
import { roundActivity } from '@carenest/validation';
import { bowelStatusOf } from './morning-rules.js';

/** What was eaten, as a share of the portion, from the words the care round uses. */
const EATEN: Record<string, number> = { ALL: 100, MOST: 75, HALF: 50, LITTLE: 25, NONE: 0 };

/** Meals a day holds once each, so that the kitchen's record and the carer's are one meal. */
const ONCE_A_DAY = ['BREAKFAST', 'LUNCH', 'DINNER'];

export interface RoundIntakeRow {
  id: string;
  activityKey: string;
  roundDate: Date;
  recordedAt: Date;
  status: string;
  data: unknown;
}

const dataOf = (row: { data: unknown }) => row.data as Record<string, unknown>;

/**
 * Records replaced by a later one. An activity done once in a round keeps its latest record; one
 * that repeats keeps them all.
 */
export function supersededRounds(
  rows: Pick<RoundIntakeRow, 'id' | 'activityKey' | 'roundDate' | 'recordedAt'>[],
): Set<string> {
  const latest = new Map<string, (typeof rows)[number]>();
  const superseded = new Set<string>();
  for (const row of rows) {
    if (roundActivity(row.activityKey)?.repeatable) continue;
    const key = `${row.activityKey}|${row.roundDate.toISOString()}`;
    const earlier = latest.get(key);
    if (!earlier) latest.set(key, row);
    else if (row.recordedAt >= earlier.recordedAt) {
      superseded.add(earlier.id);
      latest.set(key, row);
    } else superseded.add(row.id);
  }
  return superseded;
}

/** Fluid a care round record says was taken. Nothing entered is nothing known. */
export function roundFluidOf(row: Pick<RoundIntakeRow, 'status' | 'data'>): number | null {
  const amount = Number(dataOf(row).fluidMl);
  return row.status !== 'NOT_APPLICABLE' && amount > 0 ? amount : null;
}

/** The meal a care round activity is, where it is one. */
export const roundMealOf = (activityKey: string): string | null =>
  ['LUNCH', 'AFTERNOON_SNACK', 'DINNER'].includes(activityKey) ? activityKey : null;

export interface MealEvent {
  date: string;
  /** BREAKFAST, LUNCH, ... Null where the record does not say which meal it was. */
  meal: string | null;
  /** STAFF is what a carer saw; KITCHEN is what was noted when the meal was served. */
  source: 'STAFF' | 'KITCHEN';
  percent: number;
  at: number;
}

export function roundMealPercent(row: Pick<RoundIntakeRow, 'status' | 'data'>): number | null {
  if (row.status === 'NOT_APPLICABLE') return null;
  const eaten = dataOf(row).eaten;
  if (typeof eaten === 'string' && eaten in EATEN) return EATEN[eaten]!;
  return row.status === 'DECLINED' ? 0 : null;
}

export function entryMealPercent(data: Record<string, unknown>): number | null {
  if (data.intake === 'REFUSED') return 0;
  const value = Number(data.intake);
  return typeof data.intake === 'string' && Number.isFinite(value) ? value : null;
}

/**
 * One share of the portion for each meal of each day. A carer's observation stands for the meal
 * over the kitchen's note, and the latest observation over earlier ones. Records that cannot be
 * matched to a particular meal are each counted.
 */
export function mealShares(events: MealEvent[]): Map<string, number> {
  const meals = new Map<string, MealEvent>();
  const loose: MealEvent[] = [];
  const matched = (event: MealEvent) =>
    !!event.meal &&
    event.meal !== 'ADDITIONAL' &&
    (ONCE_A_DAY.includes(event.meal) || event.source === 'STAFF');
  for (const event of events) {
    if (!matched(event)) {
      loose.push(event);
      continue;
    }
    const key = `${event.date}|${event.meal}`;
    const current = meals.get(key);
    const better =
      !current ||
      (event.source === current.source ? event.at >= current.at : event.source === 'STAFF');
    if (better) meals.set(key, event);
  }
  const days = new Map<string, number[]>();
  for (const event of [...meals.values(), ...loose]) {
    days.set(event.date, [...(days.get(event.date) ?? []), event.percent]);
  }
  return new Map(
    [...days].map(([date, list]) => [
      date,
      Math.round(list.reduce((sum, value) => sum + value, 0) / list.length),
    ]),
  );
}

/**
 * Bowel openings on each day that has a known answer. A day on which the bowels were seen not to
 * open is zero; a day with nothing observed, or only "unknown", has no figure at all.
 */
export function bowelCounts(
  entries: { date: string; data: Record<string, unknown> }[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { date, data } of entries) {
    const status = bowelStatusOf(data);
    if (status !== 'BO' && status !== 'BNO') continue;
    counts.set(date, (counts.get(date) ?? 0) + (status === 'BO' ? 1 : 0));
  }
  return counts;
}
