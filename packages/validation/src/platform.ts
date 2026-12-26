import { z } from 'zod';
import { looksLikeCardNumber } from './finance.js';
import { paginationQuerySchema } from './pagination.js';

const version = z.number().int().min(1);
const limit = z.number().int().min(1).max(1_000_000).nullish();
const description = z
  .string()
  .trim()
  .max(400)
  .transform((value) => value || null)
  .nullish();

/** Money travels as a decimal string so that no floating-point rounding can occur. */
const money = z
  .string()
  .trim()
  .regex(/^\d{1,10}(\.\d{1,2})?$/, 'Enter an amount such as 49.00');
const currency = z
  .string()
  .trim()
  .toUpperCase()
  .pipe(z.string().regex(/^[A-Z]{3}$/, 'Use a three-letter currency code'));

const planFields = {
  name: z.string().trim().min(2, 'Enter at least 2 characters').max(80),
  description,
  maxFacilities: limit,
  maxUsers: limit,
  maxResidents: limit,
  maxStorageGb: limit,
  monthlyPrice: money,
  currency,
};

export const createPlanSchema = z.strictObject({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9-]{1,31}$/, 'Use letters, digits and hyphens')),
  ...planFields,
});

export const updatePlanSchema = z.strictObject({
  ...planFields,
  active: z.boolean(),
  version,
});

export const assignSubscriptionSchema = z
  .strictObject({
    planId: z.uuid('Choose a plan'),
    status: z.enum(['TRIAL', 'ACTIVE', 'CANCELLED']),
    startsOn: z.iso.date('Enter a start date'),
    endsOn: z.union([z.literal('').transform(() => null), z.iso.date()]).nullish(),
  })
  .refine((value) => !value.endsOn || value.endsOn >= value.startsOn, {
    path: ['endsOn'],
    message: 'The end date is before the start date',
  });

export const renewSubscriptionSchema = z.strictObject({
  months: z.coerce.number('Enter a number').int().min(1).max(60),
});
export const platformInvoiceSchema = z.strictObject({
  periodStart: z.iso.date('Enter a date'),
  dueDays: z.coerce.number('Enter a number').int().min(0).max(120),
});
export const platformPaymentSchema = z
  .strictObject({
    amount: money,
    method: z.enum(['CASH', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'OTHER']),
    reference: z
      .string()
      .trim()
      .max(120)
      .refine((value) => !looksLikeCardNumber(value), 'Never enter a card number.')
      .transform((value) => value || null)
      .nullish(),
    receivedOn: z.iso.date('Enter a date'),
  })
  .refine((v) => v.method === 'CASH' || !!v.reference, {
    path: ['reference'],
    message: 'Enter the bank, cheque or terminal reference',
  });
export const platformReasonSchema = z.strictObject({
  reason: z.string().trim().min(1, 'Required').max(300),
});
export const graceDaysSchema = z.strictObject({
  days: z.coerce.number('Enter a number').int().min(0).max(180),
});
export type RenewSubscriptionInput = z.output<typeof renewSubscriptionSchema>;
export type PlatformInvoiceInput = z.output<typeof platformInvoiceSchema>;
export type PlatformPaymentInput = z.output<typeof platformPaymentSchema>;
export type PlatformReasonInput = z.output<typeof platformReasonSchema>;
export type GraceDaysInput = z.output<typeof graceDaysSchema>;

/** Settings whose effect is implemented. Each has its own value shape. */
export const PLATFORM_SETTING_KEYS = ['maintenance', 'announcement'] as const;
export type PlatformSettingKey = (typeof PLATFORM_SETTING_KEYS)[number];

export const updateSettingSchema = z
  .strictObject({
    enabled: z.boolean(),
    message: z.string().trim().max(300),
    /** 0 when the setting has never been saved. */
    version: z.number().int().min(0),
  })
  .refine((value) => !value.enabled || value.message.length > 0, {
    path: ['message'],
    message: 'Write the message people will see',
  });

export const auditQuerySchema = paginationQuerySchema.extend({
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  actorId: z.uuid().optional(),
  resourceId: z.string().trim().min(1).max(100).optional(),
  category: z
    .enum([
      'AUTH',
      'SECURITY',
      'ACCOUNT',
      'ORGANIZATION',
      'PLATFORM',
      'RESIDENT',
      'ADMISSION',
      'CLINICAL',
      'MEDICATION',
      'INCIDENT',
      'WORKFORCE',
      'PAYROLL',
      'SCHEDULE',
      'NUTRITION',
      'KITCHEN',
      'ENGAGEMENT',
      'VISITOR',
      'TRANSPORT',
      'INVENTORY',
      'PROCUREMENT',
      'MAINTENANCE',
      'FINANCE',
      'FAMILY',
      'COMMUNICATION',
      'REPORT',
    ])
    .optional(),
  outcome: z.enum(['SUCCESS', 'FAILURE', 'DENIED']).optional(),
  severity: z.enum(['INFO', 'WARNING', 'CRITICAL']).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

export const sessionQuerySchema = paginationQuerySchema;

export type CreatePlanInput = z.infer<typeof createPlanSchema>;
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;
export type AssignSubscriptionInput = z.infer<typeof assignSubscriptionSchema>;
export type UpdateSettingInput = z.infer<typeof updateSettingSchema>;
export type AuditQuery = z.infer<typeof auditQuerySchema>;

/** A role the platform administrator adds to their own account in order to test it. */
export const addTestRoleSchema = z.strictObject({
  role: z.string('Choose a role').min(1, 'Choose a role').max(32),
  organizationId: z.uuid('Choose an organization'),
  facilityId: z.union([z.literal('').transform(() => null), z.uuid()]).nullish(),
  branchId: z.union([z.literal('').transform(() => null), z.uuid()]).nullish(),
});
export type AddTestRoleInput = z.output<typeof addTestRoleSchema>;
