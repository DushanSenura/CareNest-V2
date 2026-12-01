import type { Confirmation } from '@carenest/types';
import { fromDate } from '../residents/records.js';

/** Who confirmed an admission, in which role, and the date it took effect. */
export function confirmationOf(
  events: { status: string; actorId: string; actorRole: string | null; createdAt: Date }[],
  admittedOn: Date | null | undefined,
  name: (id: string) => string,
): Confirmation | null {
  const event = events.find((item) => item.status === 'ADMITTED');
  if (!event || !admittedOn) return null;
  return {
    admittedOn: fromDate(admittedOn),
    by: name(event.actorId),
    role: event.actorRole,
    at: event.createdAt.toISOString(),
  };
}
