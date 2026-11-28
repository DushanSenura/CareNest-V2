/**
 * Compares measurements with limits a clinician approved. CareNest ships no limits of its own and
 * draws no conclusion: a flag only says that a value is outside an approved range.
 */
import type { VitalFlag } from '@carenest/types';
import { VITAL_KEYS, VITAL_MEASURES } from '@carenest/validation';

export type VitalValues = Partial<Record<(typeof VITAL_KEYS)[number], number | null>>;
export type Measure = (typeof VITAL_MEASURES)[number];

export interface Limit {
  residentId: string | null;
  measure: Measure;
  severity: 'ALERT' | 'URGENT';
  low: number | null;
  high: number | null;
}

/** `heartRate` is stored and entered under that name; limits call it `HEART_RATE`. */
export const measureOf = (key: (typeof VITAL_KEYS)[number]): Measure =>
  key.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase() as Measure;

/**
 * For each measure and severity a resident's own limit replaces the organization's. The most
 * severe breach of a measure is reported.
 */
export function evaluate(
  values: VitalValues,
  limits: Limit[],
): { flags: VitalFlag[]; checked: boolean } {
  const flags: VitalFlag[] = [];
  let checked = false;
  for (const key of VITAL_KEYS) {
    const value = values[key];
    if (value === null || value === undefined) continue;
    const measure = measureOf(key);
    for (const severity of ['URGENT', 'ALERT'] as const) {
      const matching = limits.filter((l) => l.measure === measure && l.severity === severity);
      const limit =
        matching.find((l) => l.residentId !== null) ?? matching.find((l) => l.residentId === null);
      if (!limit) continue;
      checked = true;
      const outside =
        (limit.low !== null && value < limit.low) || (limit.high !== null && value > limit.high);
      if (outside) {
        flags.push({ measure, severity, value, low: limit.low, high: limit.high });
        break;
      }
    }
  }
  return { flags, checked };
}
