/** Pure rules about when care is due. Times are the facility's local wall clock. */
import type { CareReportRow, CareOutcome, SlotState } from '@carenest/types';

/** How long after its time a slot may be recorded before it is shown as overdue. */
export const GRACE_MINUTES = 120;
/** How long before its time a slot is shown as due now. */
export const LEAD_MINUTES = 60;
/** Without review rights, care may be recorded for today and this many days back. */
export const BACKDATE_DAYS = 2;

export function nowIn(timezone: string, now = new Date()): { date: string; minutes: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

/** 1 for Monday to 7 for Sunday. */
export const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;

/** Whether an approved plan applies on a day. The end day belongs to its successor. */
export const planCovers = (
  plan: { activatedOn: string | null; endedOn: string | null },
  day: string,
) => !!plan.activatedOn && plan.activatedOn <= day && (!plan.endedOn || day < plan.endedOn);

export function slotState(
  slot: { date: string; time: string; outcome?: CareOutcome | null },
  now: { date: string; minutes: number },
): SlotState {
  if (slot.outcome) return slot.outcome;
  if (slot.date < now.date) return 'OVERDUE';
  if (slot.date > now.date) return 'UPCOMING';
  const [hours, minutes] = slot.time.split(':').map(Number) as [number, number];
  const due = hours * 60 + minutes;
  if (now.minutes > due + GRACE_MINUTES) return 'OVERDUE';
  return now.minutes >= due - LEAD_MINUTES ? 'DUE' : 'UPCOMING';
}

/**
 * Whether the resident was at the facility on a day, from the history of status changes. Care is
 * not expected before admission, while away or after the residency ended.
 */
export function presentOn(
  history: { toStatus: string; effectiveOn: string; createdAt: Date }[],
  day: string,
): boolean {
  const latest = history
    .filter((item) => item.effectiveOn <= day)
    .sort(
      (a, b) =>
        a.effectiveOn.localeCompare(b.effectiveOn) || a.createdAt.getTime() - b.createdAt.getTime(),
    )
    .at(-1);
  return latest?.toStatus === 'ACTIVE';
}

export const emptyRow = (): CareReportRow => ({
  scheduled: 0,
  done: 0,
  partly: 0,
  refused: 0,
  notDone: 0,
  unrecorded: 0,
});

export function count(row: CareReportRow, outcome: CareOutcome | null): void {
  row.scheduled += 1;
  const key = outcome
    ? ({ DONE: 'done', PARTLY_DONE: 'partly', REFUSED: 'refused', NOT_DONE: 'notDone' } as const)[
        outcome
      ]
    : 'unrecorded';
  row[key] += 1;
}
