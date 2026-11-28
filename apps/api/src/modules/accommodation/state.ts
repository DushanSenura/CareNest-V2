/** Pure rules about beds and calendar dates. */
import type { BedCondition, BedStatus, BedTotals } from '@carenest/types';

/** The calendar date at a facility, whatever the server's clock zone is. */
export function todayIn(timezone: string, now = new Date()): string {
  // `en-CA` writes dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export const addDays = (day: string, count: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
};

/** An allocation covers its first day up to, not including, the day it ended. */
export const stayCovers = (stay: { startsOn: string; endsOn: string | null }, day: string) =>
  stay.startsOn <= day && (stay.endsOn === null || day < stay.endsOn);

/** A reservation covers both of its dates. */
export const reservationCovers = (held: { startsOn: string; endsOn: string }, day: string) =>
  held.startsOn <= day && day <= held.endsOn;

/**
 * What a bed is on a given day. A person in the bed is the most important fact, then its physical
 * state, then any reservation.
 */
export function bedStatus(bed: {
  occupied: boolean;
  condition: BedCondition;
  roomInService: boolean;
  reserved: boolean;
}): BedStatus {
  if (bed.occupied) return 'OCCUPIED';
  if (bed.condition === 'MAINTENANCE') return 'MAINTENANCE';
  if (bed.condition === 'UNAVAILABLE' || !bed.roomInService) return 'UNAVAILABLE';
  return bed.reserved ? 'RESERVED' : 'AVAILABLE';
}

export function totalsOf(statuses: BedStatus[]): BedTotals {
  const count = (status: BedStatus) => statuses.filter((item) => item === status).length;
  return {
    beds: statuses.length,
    occupied: count('OCCUPIED'),
    reserved: count('RESERVED'),
    available: count('AVAILABLE'),
    unavailable: count('UNAVAILABLE'),
    maintenance: count('MAINTENANCE'),
  };
}
