/** Operational and clinical alerts. Nothing is preset: each organization chooses its own timings. */
import { z } from 'zod';
import { paginationQuerySchema } from './pagination.js';

export const ALERT_KINDS = [
  'CARE_TASK_OVERDUE',
  'DAILY_CHECK_MISSED',
  'MEDICATION_OVERDUE',
  'VITAL_ABNORMAL',
  'CLINICAL_ESCALATION',
  'INCIDENT',
  'EMERGENCY',
  'APPOINTMENT_UPCOMING',
  'CERTIFICATION_EXPIRY',
  'LOW_STOCK',
  'MEDICATION_EXPIRY',
  'MAINTENANCE_DUE',
  'INVOICE_OVERDUE',
] as const;
export type AlertKindName = (typeof ALERT_KINDS)[number];

interface AlertInfo {
  label: string;
  /** A clinical rule runs only once someone qualified has approved it. */
  clinical: boolean;
  /** What the number in the rule means; null when there is none. */
  threshold: string | null;
}

export const ALERT_INFO: Record<AlertKindName, AlertInfo> = {
  CARE_TASK_OVERDUE: {
    label: 'Overdue care task',
    clinical: true,
    threshold: 'Minutes after it was due',
  },
  DAILY_CHECK_MISSED: { label: 'Missed daily care check', clinical: true, threshold: null },
  MEDICATION_OVERDUE: {
    label: 'Overdue medication',
    clinical: true,
    threshold: 'Minutes after the dose was due (at least 60)',
  },
  VITAL_ABNORMAL: { label: 'Abnormal vital signs', clinical: true, threshold: null },
  CLINICAL_ESCALATION: {
    label: 'Unacknowledged clinical escalation',
    clinical: true,
    threshold: 'Minutes without acknowledgement',
  },
  INCIDENT: {
    label: 'Incident awaiting review',
    clinical: true,
    threshold: 'Minutes without review',
  },
  EMERGENCY: {
    label: 'Unacknowledged internal emergency',
    clinical: true,
    threshold: 'Minutes without acknowledgement',
  },
  APPOINTMENT_UPCOMING: {
    label: 'Upcoming appointment',
    clinical: false,
    threshold: 'Minutes ahead',
  },
  CERTIFICATION_EXPIRY: {
    label: 'Certification expiring',
    clinical: false,
    threshold: 'Days ahead',
  },
  LOW_STOCK: { label: 'Low inventory', clinical: false, threshold: null },
  MEDICATION_EXPIRY: { label: 'Medication expiring', clinical: false, threshold: 'Days ahead' },
  MAINTENANCE_DUE: { label: 'Maintenance deadline', clinical: false, threshold: 'Days ahead' },
  INVOICE_OVERDUE: { label: 'Overdue invoice', clinical: false, threshold: 'Days past due' },
};

export const alertRuleSchema = z.strictObject({
  enabled: z.boolean(),
  threshold: z.number('Enter a number').int().min(0).max(100_000),
  /** Null means it is never escalated. */
  escalateAfterMinutes: z.number().int().min(1).max(100_000).nullish(),
  /** Zero when the rule has never been saved. */
  version: z.number().int().min(0),
});
export const alertRuleActionSchema = z.strictObject({ version: z.number().int().min(1) });
export const alertQuerySchema = paginationQuerySchema.extend({
  state: z.enum(['OPEN', 'ACKNOWLEDGED', 'RESOLVED']).optional(),
  kind: z.enum(ALERT_KINDS).optional(),
});

export type AlertRuleInput = z.output<typeof alertRuleSchema>;
export type AlertQuery = z.output<typeof alertQuerySchema>;
