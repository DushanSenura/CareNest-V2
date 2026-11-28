/**
 * Pure medication safety rules. The allergy comparison is a name match only: it is not a clinical
 * interaction or cross-sensitivity check, and its silence is never evidence that a medicine is safe.
 */
import type { DoseState } from '@carenest/types';

/** How long before its time a dose may be recorded as given. */
export const EARLY_MINUTES = 60;
/** How long after its time a dose is shown as due before it is overdue. */
export const LATE_MINUTES = 60;

const normal = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');

/** Recorded substances that appear in a medicine's name or ingredients, or contain them. */
export function allergyMatches(
  medicine: { name: string; ingredients: string[] },
  substances: string[],
): string[] {
  const terms = [medicine.name, ...medicine.ingredients].map(normal).filter((t) => t.length >= 3);
  return substances.filter((substance) => {
    const wanted = normal(substance);
    return (
      wanted.length >= 3 && terms.some((term) => term.includes(wanted) || wanted.includes(term))
    );
  });
}

export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

export interface Course {
  asNeeded: boolean;
  times: string[];
  weekdays: number[];
  startsOn: string;
  endsOn: string | null;
  /** When it was written and when it stopped applying, on the facility's clock. */
  written: { date: string; minutes: number };
  ended: { date: string; minutes: number } | null;
}

export const coursesCovers = (course: Course, date: string) =>
  course.startsOn <= date &&
  (!course.endsOn || date <= course.endsOn) &&
  course.written.date <= date &&
  (!course.ended || date <= course.ended.date);

/**
 * The times a scheduled prescription expects a dose on a day. Times that had already passed when it
 * was written, or that fall after it stopped, are not expected.
 */
export function dosesOn(course: Course, date: string): string[] {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
  if (course.asNeeded || !coursesCovers(course, date) || !course.weekdays.includes(weekday)) {
    return [];
  }
  return [...course.times].sort().filter((time) => {
    const due = minutesOf(time);
    if (date === course.written.date && due < course.written.minutes - LATE_MINUTES) return false;
    return !(course.ended && date === course.ended.date && due > course.ended.minutes);
  });
}

export function doseState(
  slot: { date: string; time: string },
  now: { date: string; minutes: number },
): DoseState {
  if (slot.date < now.date) return 'OVERDUE';
  if (slot.date > now.date) return 'UPCOMING';
  const due = minutesOf(slot.time);
  if (now.minutes > due + LATE_MINUTES) return 'OVERDUE';
  return now.minutes >= due - EARLY_MINUTES ? 'DUE' : 'UPCOMING';
}

/** Whether another as-needed dose is allowed at a moment, given when earlier ones were taken. */
export function asNeededRefusal(
  limits: { maxPerDay: number; minHoursBetween: number | null },
  given: Date[],
  at: Date,
): 'LIMIT' | 'TOO_SOON' | null {
  const HOUR = 3_600_000;
  const times = given.map((value) => value.getTime());
  // No 24-hour window containing the new dose may hold more than the limit.
  const all = [...times, at.getTime()].sort((a, b) => a - b);
  const crowded = all.some(
    (start) =>
      at.getTime() >= start &&
      at.getTime() - start < 24 * HOUR &&
      all.filter((time) => time >= start && time - start < 24 * HOUR).length > limits.maxPerDay,
  );
  if (crowded) return 'LIMIT';
  const gap = (limits.minHoursBetween ?? 0) * HOUR;
  return gap && times.some((time) => Math.abs(at.getTime() - time) < gap) ? 'TOO_SOON' : null;
}
