/** Push delivery, AI drafts, telemedicine and health devices. */
import { z } from 'zod';
import { paginationQuerySchema } from './pagination.js';

const id = z.uuid('Choose one');
const version = z.number().int().min(1);
const required = (max: number) => z.string().trim().min(1, 'Required').max(max);
const optionalId = z.union([z.literal('').transform(() => null), z.uuid()]).nullish();
const optionalDate = z
  .union([z.literal('').transform(() => null), z.iso.date('Enter a date')])
  .nullish();
const time = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time, for example 08:30');

// Web push

/**
 * The push services browsers use. The server posts to the address a browser gives it, so any
 * other host is refused: otherwise a caller could make the server request addresses of its choice.
 */
const PUSH_HOSTS = [
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  '.push.apple.com',
  '.notify.windows.com',
];

export function isPushService(address: string): boolean {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return false;
  return PUSH_HOSTS.some((host) =>
    host.startsWith('.') ? url.hostname.endsWith(host) : url.hostname === host,
  );
}

const base64url = (min: number, max: number) =>
  z
    .string()
    .min(min)
    .max(max)
    .regex(/^[A-Za-z0-9_-]+={0,2}$/);

const endpoint = z.string().max(1000).refine(isPushService, 'This push service is not supported');

export const pushSubscribeSchema = z.strictObject({
  endpoint,
  p256dh: base64url(40, 200),
  auth: base64url(16, 100),
});
export const pushRemoveSchema = z.strictObject({ endpoint: z.string().max(1000) });

// AI drafts

export const AI_DRAFT_KINDS = ['CARE_SUMMARY', 'INCIDENT_SUMMARY', 'REPORT_SUMMARY'] as const;

export const aiDraftSchema = z
  .strictObject({
    kind: z.enum(AI_DRAFT_KINDS),
    residentId: optionalId,
    incidentId: optionalId,
    reportKey: z.string().trim().max(60).nullish(),
    from: z.iso.date('Enter a date'),
    to: z.iso.date('Enter a date'),
  })
  .superRefine((value, context) => {
    const fail = (path: string, message: string) =>
      context.addIssue({ code: 'custom', path: [path], message });
    const days = (Date.parse(value.to) - Date.parse(value.from)) / 86_400_000;
    if (!(days >= 0 && days <= 31)) fail('to', 'Choose up to 31 days, ending after the start');
    if (value.kind === 'CARE_SUMMARY' && !value.residentId) fail('residentId', 'Choose a resident');
    if (value.kind === 'INCIDENT_SUMMARY' && !value.incidentId) {
      fail('incidentId', 'Choose an incident');
    }
    if (value.kind === 'REPORT_SUMMARY' && !value.reportKey) fail('reportKey', 'Choose a report');
  });
export const aiReviewSchema = z
  .strictObject({
    decision: z.enum(['APPROVE', 'REJECT']),
    /** The text as the reviewer accepts it, edited where needed. */
    text: z.string().trim().max(8000),
    note: z.string().trim().max(500),
    version,
  })
  .superRefine((value, context) => {
    if (value.decision === 'APPROVE' && !value.text) {
      context.addIssue({ code: 'custom', path: ['text'], message: 'Required to approve' });
    }
    if (value.decision === 'REJECT' && !value.note) {
      context.addIssue({ code: 'custom', path: ['note'], message: 'Say why it is rejected' });
    }
  });

// Telemedicine

export const CONSULTATION_STATUSES = [
  'SCHEDULED',
  'WAITING',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
] as const;

export const createConsultationSchema = z.strictObject({
  residentId: id,
  clinicianId: id,
  date: z.iso.date('Enter a date'),
  startTime: time,
  durationMinutes: z.coerce.number('Enter a number').int().min(10).max(120),
  reason: required(300),
  invitedUserId: optionalId,
});
export const consultationConsentSchema = z.strictObject({ consentBy: required(160), version });
export const consultationStatusSchema = z.strictObject({
  status: z.enum(['WAITING', 'IN_PROGRESS', 'NO_SHOW']),
  version,
});
export const completeConsultationSchema = z.strictObject({
  notes: required(8000),
  followUpOn: optionalDate,
  version,
});
export const cancelConsultationSchema = z.strictObject({ reason: required(500), version });
export const consultationQuerySchema = paginationQuerySchema.extend({
  status: z.enum(CONSULTATION_STATUSES).optional(),
});

// Health devices

export const MEASUREMENT_TYPES = [
  'HEART_RATE',
  'OXYGEN_SATURATION',
  'STEPS',
  'ACTIVITY_MINUTES',
  'SLEEP_MINUTES',
] as const;

export const registerDeviceSchema = z.strictObject({
  facilityId: id,
  name: required(120),
  model: required(120),
  serialNumber: required(80),
});
export const assignDeviceSchema = z.strictObject({ residentId: optionalId, version });
export const deviceStatusSchema = z.strictObject({
  status: z.enum(['ACTIVE', 'DISABLED']),
  version,
});
export const deviceKeySchema = z.strictObject({ version });
export const deviceQuerySchema = paginationQuerySchema;

/** What a device, or the gateway that collects from it, sends. */
export const deviceReadingsSchema = z.strictObject({
  batteryPercent: z.number().int().min(0).max(100).optional(),
  readings: z
    .array(
      z.strictObject({
        type: z.enum(MEASUREMENT_TYPES),
        value: z.number().min(0).max(1_000_000),
        measuredAt: z.iso.datetime({ offset: true }),
      }),
    )
    .max(200),
});

export type PushSubscribeInput = z.output<typeof pushSubscribeSchema>;
export type PushRemoveInput = z.output<typeof pushRemoveSchema>;
export type AiDraftInput = z.output<typeof aiDraftSchema>;
export type AiReviewInput = z.output<typeof aiReviewSchema>;
export type CreateConsultationInput = z.output<typeof createConsultationSchema>;
export type ConsultationConsentInput = z.output<typeof consultationConsentSchema>;
export type ConsultationStatusInput = z.output<typeof consultationStatusSchema>;
export type CompleteConsultationInput = z.output<typeof completeConsultationSchema>;
export type CancelConsultationInput = z.output<typeof cancelConsultationSchema>;
export type ConsultationQuery = z.output<typeof consultationQuerySchema>;
export type RegisterDeviceInput = z.output<typeof registerDeviceSchema>;
export type AssignDeviceInput = z.output<typeof assignDeviceSchema>;
export type DeviceStatusInput = z.output<typeof deviceStatusSchema>;
export type DeviceKeyInput = z.output<typeof deviceKeySchema>;
export type DeviceReadingsInput = z.output<typeof deviceReadingsSchema>;
