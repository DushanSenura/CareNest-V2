'use client';

import type { PrescriptionEntry } from '@carenest/types';
import { Alert, Badge } from '@carenest/ui';
import { useState } from 'react';
import { useSave } from '@/features/organizations/shared';
import { formatDay } from '@/features/residents/shared';
import { humanise } from '@/lib/format';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const amount = (quantity: number, unit: string) => `${quantity} × ${unit}`;

export function directions(item: PrescriptionEntry) {
  const dose = `${amount(item.dose, item.medication.unit)}, ${humanise(item.route).toLowerCase()}`;
  if (item.asNeeded) {
    const gap = item.minHoursBetween ? `, at least ${item.minHoursBetween} hours apart` : '';
    return `${dose}, as needed for ${item.indication}. At most ${item.maxPerDay} in 24 hours${gap}.`;
  }
  const days =
    item.weekdays.length === 7
      ? 'every day'
      : item.weekdays.map((day) => WEEKDAYS[day - 1]).join(', ');
  return `${dose}, ${days} at ${item.times.join(', ')}.`;
}

export const courseText = (item: PrescriptionEntry) =>
  `From ${formatDay(item.startsOn)}${item.endsOn ? ` to ${formatDay(item.endsOn)}` : ''}`;

/** Conditions a person should know before giving or supplying this medicine. */
export function PrescriptionWarnings({ item }: { item: PrescriptionEntry }) {
  const current = item.status === 'ACTIVE' || item.status === 'ON_HOLD';
  return (
    <>
      {item.allergyConflicts.length > 0 && (
        <Alert tone="danger">
          Matches a recorded allergy: {item.allergyConflicts.join(', ')}.{' '}
          {item.allergyOverride
            ? `The prescriber gave a reason: ${item.allergyOverride}`
            : 'Do not give it. Contact the prescriber.'}
        </Alert>
      )}
      {current && item.openQuery && (
        <Alert>
          Pharmacy query from {item.openQuery.by}: {item.openQuery.text}
        </Alert>
      )}
    </>
  );
}

export const VerificationBadge = ({ item }: { item: PrescriptionEntry }) =>
  item.status === 'ACTIVE' || item.status === 'ON_HOLD' ? (
    item.verified ? (
      <Badge tone="success">Pharmacy verified</Badge>
    ) : (
      <Badge tone="warning">Not verified</Badge>
    )
  ) : null;

/**
 * Saves a critical operation with one request key for as long as the form is open, so pressing the
 * button again after a lost reply cannot perform it twice.
 */
export function useOnce() {
  const save = useSave();
  const [key] = useState(() => crypto.randomUUID());
  return (path: string, body: unknown, message: string) =>
    save('POST', path, body, message, { 'idempotency-key': key });
}
