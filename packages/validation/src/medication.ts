import { z } from 'zod';
import { paginationQuerySchema } from './pagination.js';

const id = z.uuid();
const version = z.number().int().min(1);
const required = (max: number) => z.string().trim().min(1, 'Required').max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullish();
const optionalId = z.union([z.literal('').transform(() => null), id]).nullish();
const date = z.iso.date('Enter a date');
const optionalDate = z.union([z.literal('').transform(() => null), z.iso.date()]).nullish();
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const instant = z.iso.datetime({ offset: true, message: 'Enter a date and time' });
const flag = z.enum(['true', 'false']).optional();

const twoDecimals = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
/** A quantity of medication, in the medicine's own unit. */
export const quantitySchema = z.coerce
  .number('Enter a number')
  .positive('Enter more than zero')
  .max(1_000_000, 'Too large')
  .refine(twoDecimals, 'Use at most two decimal places');
const optionalCount = (max: number) =>
  z
    .union([
      z.literal('').transform(() => null),
      z.coerce.number('Enter a number').int('Use a whole number').min(1).max(max),
    ])
    .nullish();

export const MEDICATION_FORMS = [
  'TABLET',
  'CAPSULE',
  'LIQUID',
  'INJECTION',
  'INHALER',
  'CREAM',
  'DROPS',
  'PATCH',
  'SUPPOSITORY',
  'OTHER',
] as const;
export const MEDICATION_ROUTES = [
  'ORAL',
  'SUBLINGUAL',
  'TOPICAL',
  'INHALED',
  'SUBCUTANEOUS',
  'INTRAMUSCULAR',
  'INTRAVENOUS',
  'OPHTHALMIC',
  'OTIC',
  'NASAL',
  'RECTAL',
  'TRANSDERMAL',
  'OTHER',
] as const;
export const PRESCRIPTION_STATUSES = ['ACTIVE', 'ON_HOLD', 'DISCONTINUED', 'SUPERSEDED'] as const;
export const ADMINISTRATION_OUTCOMES = ['ADMINISTERED', 'REFUSED', 'MISSED', 'WITHHELD'] as const;
export const DISPENSE_REQUEST_STATUSES = ['OPEN', 'FULFILLED', 'CANCELLED'] as const;
export const STOCK_MOVEMENT_KINDS = [
  'RECEIVED',
  'DISPENSED',
  'RETURNED',
  'TRANSFER_OUT',
  'TRANSFER_IN',
  'ADJUSTMENT',
  'DISPOSED',
] as const;

// Catalogue

const medicationShape = {
  name: required(160),
  strength: required(60),
  form: z.enum(MEDICATION_FORMS),
  unit: required(30),
  /** Active substances, used to compare with recorded allergies. */
  ingredients: z.array(required(120)).max(20),
  manufacturer: optionalText(160),
  supplier: optionalText(160),
  storage: optionalText(300),
};
export const createMedicationSchema = z.strictObject(medicationShape);
export const updateMedicationSchema = z.strictObject({
  ...medicationShape,
  active: z.boolean(),
  version,
});
export const medicationQuerySchema = paginationQuerySchema.extend({ active: flag });

// Stock

export const receiveStockSchema = z.strictObject({
  facilityId: id,
  medicationId: id,
  batchNumber: required(60),
  expiresOn: date,
  quantity: quantitySchema,
  supplier: optionalText(160),
  note: optionalText(1000),
});
export const adjustStockSchema = z.strictObject({
  /** What is actually on the shelf; the difference is recorded. */
  countedQuantity: z.coerce
    .number('Enter a number')
    .min(0)
    .max(1_000_000)
    .refine(twoDecimals, 'Use at most two decimal places'),
  expectedQuantity: z.number().min(0),
  reason: required(1000),
});
export const disposeStockSchema = z.strictObject({
  quantity: quantitySchema,
  reason: required(1000),
});
export const transferStockSchema = z.strictObject({
  toFacilityId: id,
  quantity: quantitySchema,
  reason: required(1000),
});
export const reorderLevelSchema = z.strictObject({
  facilityId: id,
  medicationId: id,
  reorderLevel: z.coerce
    .number('Enter a number')
    .min(0)
    .max(1_000_000)
    .refine(twoDecimals, 'Use at most two decimal places'),
});
export const batchQuerySchema = paginationQuerySchema.extend({
  facilityId: id.optional(),
  medicationId: id.optional(),
  expiry: z.enum(['expiring', 'expired']).optional(),
  inStock: flag,
});
export const movementQuerySchema = paginationQuerySchema.extend({
  facilityId: id.optional(),
  batchId: id.optional(),
  kind: z.enum(STOCK_MOVEMENT_KINDS).optional(),
});

// Prescriptions

const prescriptionShape = {
  medicationId: id,
  dose: quantitySchema,
  route: z.enum(MEDICATION_ROUTES),
  asNeeded: z.boolean(),
  times: z.array(z.string().regex(TIME, 'Use 24-hour time')).max(12),
  /** 1 for Monday to 7 for Sunday. */
  weekdays: z.array(z.number().int().min(1).max(7)).max(7),
  indication: optionalText(500),
  maxPerDay: optionalCount(24),
  minHoursBetween: optionalCount(48),
  instructions: optionalText(2000),
  startsOn: date,
  endsOn: optionalDate,
  reviewOn: date,
  /** The prescriber's reason for prescribing despite a matching allergy. */
  allergyOverride: optionalText(1000),
};
type Shape = {
  asNeeded: boolean;
  times: string[];
  weekdays: number[];
  indication?: string | null;
  maxPerDay?: number | null;
  startsOn: string;
  endsOn?: string | null;
  reviewOn: string;
};
function checkPrescription(
  value: Shape,
  context: { addIssue: (issue: { code: 'custom'; path: string[]; message: string }) => void },
) {
  const issue = (path: string, message: string) =>
    context.addIssue({ code: 'custom', path: [path], message });
  if (value.asNeeded) {
    if (value.times.length) issue('times', 'As-needed medication has no set times');
    if (!value.indication) issue('indication', 'Say what it is to be given for');
    if (!value.maxPerDay) issue('maxPerDay', 'Set the most doses in 24 hours');
  } else {
    if (!value.times.length) issue('times', 'Enter at least one time');
    if (new Set(value.times).size !== value.times.length) issue('times', 'Times repeat');
    if (!value.weekdays.length) issue('weekdays', 'Choose at least one day');
  }
  if (value.endsOn && value.endsOn < value.startsOn) {
    issue('endsOn', 'This must be on or after the start date');
  }
  if (value.reviewOn < value.startsOn) {
    issue('reviewOn', 'This must be on or after the start date');
  }
}
export const createPrescriptionSchema = z
  .strictObject({ residentId: id, ...prescriptionShape })
  .superRefine(checkPrescription);
export const amendPrescriptionSchema = z
  .strictObject({ ...prescriptionShape, reason: required(1000), version })
  .superRefine(checkPrescription);
export const prescriptionActionSchema = z.strictObject({ version });
export const prescriptionStatusSchema = z.strictObject({
  status: z.enum(['ACTIVE', 'ON_HOLD', 'DISCONTINUED']),
  reason: required(1000),
  version,
});
export const prescriptionNoteSchema = z.strictObject({ note: required(2000), version });
export const prescriptionReviewSchema = z.strictObject({
  note: required(2000),
  nextReviewOn: date,
  version,
});
export const prescriptionQuerySchema = paginationQuerySchema.extend({
  residentId: id.optional(),
  status: z.enum(PRESCRIPTION_STATUSES).optional(),
  attention: z.enum(['unverified', 'queried', 'review']).optional(),
});

// Dispensing

export const dispenseRequestSchema = z.strictObject({
  prescriptionId: id,
  quantity: quantitySchema,
  note: optionalText(1000),
});
export const cancelRequestSchema = z.strictObject({ reason: required(1000) });
export const dispenseRequestQuerySchema = paginationQuerySchema.extend({
  status: z.enum(DISPENSE_REQUEST_STATUSES).optional(),
});
export const dispenseSchema = z.strictObject({
  prescriptionId: id,
  batchId: id,
  requestId: optionalId,
  quantity: quantitySchema,
  note: optionalText(1000),
});
export const returnMedicationSchema = z.strictObject({
  quantity: quantitySchema,
  restock: z.boolean(),
  reason: required(1000),
});
export const dispensingQuerySchema = paginationQuerySchema.extend({
  residentId: id.optional(),
  prescriptionId: id.optional(),
});

// Administration

const administrationShape = {
  outcome: z.enum(ADMINISTRATION_OUTCOMES),
  occurredAt: instant,
  dose: z.union([z.literal('').transform(() => null), quantitySchema]).nullish(),
  reason: optionalText(1000),
};
type Given = { outcome: string; dose?: number | null; reason?: string | null };
function checkOutcome(
  value: Given,
  context: { addIssue: (issue: { code: 'custom'; path: string[]; message: string }) => void },
) {
  if (value.outcome === 'ADMINISTERED') {
    if (!value.dose)
      context.addIssue({ code: 'custom', path: ['dose'], message: 'Enter the dose' });
  } else if (!value.reason) {
    context.addIssue({ code: 'custom', path: ['reason'], message: 'Say why it was not given' });
  }
}
export const administerSchema = z
  .strictObject({
    prescriptionId: id,
    scheduledDate: date,
    /** Null for an as-needed dose. */
    scheduledTime: z.string().regex(TIME).nullable(),
    ...administrationShape,
    /** Also raise a clinical escalation about this dose. */
    escalate: z.boolean().default(false),
  })
  .superRefine((value, context) => {
    checkOutcome(value, context);
    if (!value.scheduledTime) {
      if (value.outcome === 'ADMINISTERED' && !value.reason) {
        context.addIssue({
          code: 'custom',
          path: ['reason'],
          message: 'Say why it was needed',
        });
      }
      if (value.outcome === 'MISSED') {
        context.addIssue({
          code: 'custom',
          path: ['outcome'],
          message: 'An as-needed dose cannot be missed',
        });
      }
    }
  });
export const correctAdministrationSchema = z
  .strictObject({ ...administrationShape, correctionReason: required(1000) })
  .superRefine(checkOutcome);
export const scheduleQuerySchema = z.strictObject({
  date: date.optional(),
  residentId: id.optional(),
});
export const administrationQuerySchema = paginationQuerySchema.extend({
  residentId: id.optional(),
  prescriptionId: id.optional(),
  outcome: z.enum(ADMINISTRATION_OUTCOMES).optional(),
  exceptions: flag,
});

export type CreateMedicationInput = z.output<typeof createMedicationSchema>;
export type UpdateMedicationInput = z.output<typeof updateMedicationSchema>;
export type MedicationQuery = z.output<typeof medicationQuerySchema>;
export type ReceiveStockInput = z.output<typeof receiveStockSchema>;
export type AdjustStockInput = z.output<typeof adjustStockSchema>;
export type DisposeStockInput = z.output<typeof disposeStockSchema>;
export type TransferStockInput = z.output<typeof transferStockSchema>;
export type ReorderLevelInput = z.output<typeof reorderLevelSchema>;
export type BatchQuery = z.output<typeof batchQuerySchema>;
export type MovementQuery = z.output<typeof movementQuerySchema>;
export type CreatePrescriptionInput = z.output<typeof createPrescriptionSchema>;
export type AmendPrescriptionInput = z.output<typeof amendPrescriptionSchema>;
export type PrescriptionActionInput = z.output<typeof prescriptionActionSchema>;
export type PrescriptionStatusInput = z.output<typeof prescriptionStatusSchema>;
export type PrescriptionNoteInput = z.output<typeof prescriptionNoteSchema>;
export type PrescriptionReviewInput = z.output<typeof prescriptionReviewSchema>;
export type PrescriptionQuery = z.output<typeof prescriptionQuerySchema>;
export type DispenseRequestInput = z.output<typeof dispenseRequestSchema>;
export type CancelRequestInput = z.output<typeof cancelRequestSchema>;
export type DispenseRequestQuery = z.output<typeof dispenseRequestQuerySchema>;
export type DispenseInput = z.output<typeof dispenseSchema>;
export type ReturnMedicationInput = z.output<typeof returnMedicationSchema>;
export type DispensingQuery = z.output<typeof dispensingQuerySchema>;
export type AdministerInput = z.output<typeof administerSchema>;
export type CorrectAdministrationInput = z.output<typeof correctAdministrationSchema>;
export type ScheduleQuery = z.output<typeof scheduleQuerySchema>;
export type AdministrationQuery = z.output<typeof administrationQuerySchema>;
