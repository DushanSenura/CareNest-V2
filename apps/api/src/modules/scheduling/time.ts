/** Conversion between a facility's wall clock and instants. */
import { addDays } from '../accommodation/state.js';
import { nowIn } from '../care/schedule.js';

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/**
 * The instant at which a facility's clock shows the given day and time. A time skipped by a clock
 * change resolves to the matching instant after it.
 */
export function zonedInstant(date: string, time: string, timezone: string): Date {
  const wanted = Date.parse(`${date}T${time}:00Z`);
  let instant = wanted;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const shown = nowIn(timezone, new Date(instant));
    const seen = Date.parse(`${shown.date}T00:00:00Z`) + shown.minutes * 60_000;
    if (seen === wanted) break;
    instant += wanted - seen;
  }
  return new Date(instant);
}

/** A shift that does not end after it starts runs into the next day. */
export const isOvernight = (startTime: string, endTime: string) =>
  minutesOf(endTime) <= minutesOf(startTime);

export function shiftSpan(date: string, startTime: string, endTime: string, timezone: string) {
  return {
    startsAt: zonedInstant(date, startTime, timezone),
    endsAt: zonedInstant(
      isOvernight(startTime, endTime) ? addDays(date, 1) : date,
      endTime,
      timezone,
    ),
  };
}

/** The wall-clock day and time of an instant. */
export function localParts(instant: Date, timezone: string) {
  const { date, minutes } = nowIn(timezone, instant);
  const pad = (value: number) => String(value).padStart(2, '0');
  return { date, time: `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}` };
}
