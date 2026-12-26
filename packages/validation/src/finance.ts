/** Billing, payments, payables, expenses and the ledger. */
import { z } from 'zod';
import { paginationQuerySchema } from './pagination.js';

const id = z.uuid('Choose one');
const version = z.number().int().min(1);

/** Whether text holds something that passes as a payment card number. */
export function looksLikeCardNumber(text: string): boolean {
  for (const [match] of text.matchAll(/\d(?:[ -]?\d){11,18}/g)) {
    const digits = match.replace(/\D/g, '');
    let sum = 0;
    for (let i = 0; i < digits.length; i += 1) {
      let digit = Number(digits[digits.length - 1 - i]);
      if (i % 2 === 1) digit = digit > 4 ? digit * 2 - 9 : digit * 2;
      sum += digit;
    }
    if (sum % 10 === 0) return true;
  }
  return false;
}
const NO_CARD = 'Never enter a card number. Use the terminal or bank reference.';
const required = (max: number) =>
  z
    .string()
    .trim()
    .min(1, 'Required')
    .max(max)
    .refine((value) => !looksLikeCardNumber(value), NO_CARD);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((value) => !looksLikeCardNumber(value), NO_CARD)
    .transform((value) => value || null)
    .nullish();
const optionalId = z.union([z.literal('').transform(() => null), z.uuid()]).nullish();
const date = z.iso.date('Enter a date');
const twoDecimals = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
const money = z.coerce
  .number('Enter an amount')
  .positive('Enter more than zero')
  .max(1_000_000_000)
  .refine(twoDecimals, 'Use at most two decimal places');
/** Negative for a discount. */
const signedMoney = z.coerce
  .number('Enter an amount')
  .min(-1_000_000_000)
  .max(1_000_000_000)
  .refine((v) => v !== 0, 'Enter an amount')
  .refine(twoDecimals, 'Use at most two decimal places');
const currency = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'Use a three-letter currency code');
const email = z.union([z.literal('').transform(() => null), z.email('Enter an email')]).nullish();

export const CHARGE_CATEGORIES = [
  'ADMISSION',
  'ACCOMMODATION',
  'RESIDENCE',
  'CARE',
  'MEDICATION',
  'THERAPY',
  'MEAL',
  'TRANSPORT',
  'NURSING',
  'CONSULTATION',
  'OTHER',
] as const;
/** Records a charge can be raised from. */
export const BILLABLE_SOURCES = ['TRIP', 'THERAPY_SESSION', 'CONSULTATION'] as const;
export const PAYMENT_METHODS = ['CASH', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'OTHER'] as const;
export const ADJUSTMENT_KINDS = ['CREDIT', 'DEBIT', 'WRITE_OFF'] as const;
export const EXPENSE_CATEGORIES = [
  'UTILITIES',
  'FOOD',
  'MEDICAL_SUPPLIES',
  'MAINTENANCE',
  'TRANSPORT',
  'OFFICE',
  'PROFESSIONAL',
  'OTHER',
] as const;
export const INVOICE_STATES = ['DRAFT', 'OUTSTANDING', 'OVERDUE', 'PAID', 'VOID'] as const;

const chargeShape = {
  code: required(32),
  name: required(160),
  category: z.enum(CHARGE_CATEGORIES),
  unitAmount: money,
  currency,
  taxRateId: optionalId,
};
export const createChargeSchema = z.strictObject(chargeShape);
export const updateChargeSchema = z.strictObject({
  ...chargeShape,
  active: z.boolean(),
  version,
});

const planShape = {
  name: required(160),
  currency,
  lines: z
    .array(z.strictObject({ chargeId: id, quantity: money }))
    .min(1, 'Add at least one charge')
    .max(30),
};
export const createBillingPlanSchema = z.strictObject(planShape);
export const updateBillingPlanSchema = z.strictObject({
  ...planShape,
  active: z.boolean(),
  version,
});

export const billingProfileSchema = z.strictObject({
  planId: optionalId,
  currency,
  payerName: required(160),
  payerEmail: email,
  payerAddress: optionalText(300),
  chargeRoom: z.boolean(),
  discountPercent: z.coerce
    .number('Enter a percentage')
    .min(0)
    .max(100)
    .refine(twoDecimals, 'Use at most two decimal places'),
  discountNote: optionalText(300),
  dueDays: z.coerce.number('Enter a number').int().min(0).max(365),
  active: z.boolean(),
  /** Zero when there is no profile yet. */
  version: z.number().int().min(0),
});

const invoiceLines = z
  .array(
    z
      .strictObject({
        description: required(200),
        category: z.enum(CHARGE_CATEGORIES),
        quantity: money,
        unitAmount: signedMoney,
        taxRateId: optionalId,
        sourceType: z.enum(BILLABLE_SOURCES).nullish(),
        sourceId: z.uuid().nullish(),
      })
      .refine((line) => !line.sourceType === !line.sourceId, {
        path: ['sourceId'],
        message: 'Choose the record again',
      }),
  )
  .min(1, 'Add at least one line')
  .max(100);
const invoiceShape = {
  payerName: required(160),
  payerAddress: optionalText(300),
  note: optionalText(1000),
  dueDays: z.coerce.number('Enter a number').int().min(0).max(365),
  lines: invoiceLines,
};
export const createInvoiceSchema = z.strictObject({
  residentId: id,
  currency,
  ...invoiceShape,
});
export const updateInvoiceSchema = z.strictObject({ ...invoiceShape, version });
export const generateInvoicesSchema = z.strictObject({
  facilityId: id,
  /** The month to bill, as YYYY-MM. */
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Choose a month'),
});
export const invoiceActionSchema = z.strictObject({ version });
export const voidInvoiceSchema = z.strictObject({ reason: required(500), version });
export const invoiceQuerySchema = paginationQuerySchema.extend({
  state: z.enum(INVOICE_STATES).optional(),
  residentId: z.uuid().optional(),
});
export const adjustmentSchema = z.strictObject({
  kind: z.enum(ADJUSTMENT_KINDS),
  amount: money,
  reason: required(500),
});
export const financeDecisionSchema = z
  .strictObject({ approve: z.boolean(), note: optionalText(500) })
  .refine((v) => v.approve || !!v.note, { path: ['note'], message: 'Say why it is refused' });

const allocations = z
  .array(z.strictObject({ invoiceId: id, amount: money }))
  .max(100)
  .default([]);
export const paymentSchema = z
  .strictObject({
    residentId: id,
    method: z.enum(PAYMENT_METHODS),
    amount: money,
    currency,
    receivedOn: date,
    reference: optionalText(80),
    payerName: required(160),
    note: optionalText(500),
    allocations,
  })
  .refine((v) => v.method === 'CASH' || !!v.reference, {
    path: ['reference'],
    message: 'Enter the bank, cheque or terminal reference',
  });
export const paymentAllocationSchema = z.strictObject({
  allocations: z
    .array(z.strictObject({ invoiceId: id, amount: money }))
    .min(1)
    .max(100),
  version,
});
export const releaseSchema = z.strictObject({
  invoiceId: id,
  amount: money,
  reason: required(500),
  version,
});
export const reversePaymentSchema = z.strictObject({ reason: required(500), version });
export const paymentQuerySchema = paginationQuerySchema.extend({
  method: z.enum([...PAYMENT_METHODS, 'ONLINE']).optional(),
  residentId: z.uuid().optional(),
  unallocated: z.enum(['true']).optional(),
});
export const refundRequestSchema = z.strictObject({ amount: money, reason: required(500) });
export const refundPaymentSchema = z
  .strictObject({
    method: z.enum(PAYMENT_METHODS),
    reference: optionalText(80),
    paidOn: date,
  })
  .refine((v) => v.method === 'CASH' || !!v.reference, {
    path: ['reference'],
    message: 'Enter the bank, cheque or terminal reference',
  });

export const supplierInvoiceSchema = z
  .strictObject({
    facilityId: id,
    supplierId: id,
    orderId: optionalId,
    number: required(60),
    invoicedOn: date,
    dueOn: date,
    amount: money,
    currency,
    note: optionalText(500),
  })
  .refine((v) => v.dueOn >= v.invoicedOn, {
    path: ['dueOn'],
    message: 'Due on or after the invoice date',
  });
export const approvePayableSchema = z.strictObject({ note: optionalText(500), version });
export const voidPayableSchema = z.strictObject({ reason: required(500), version });
export const supplierPaymentSchema = z
  .strictObject({
    amount: money,
    method: z.enum(PAYMENT_METHODS),
    reference: optionalText(80),
    paidOn: date,
    version,
  })
  .refine((v) => v.method === 'CASH' || !!v.reference, {
    path: ['reference'],
    message: 'Enter the bank, cheque or terminal reference',
  });

export const expenseSchema = z.strictObject({
  facilityId: id,
  category: z.enum(EXPENSE_CATEGORIES),
  description: required(300),
  payee: required(160),
  amount: money,
  currency,
  spentOn: date,
});
export const decideExpenseSchema = z
  .strictObject({ approve: z.boolean(), note: optionalText(500), version })
  .refine((v) => v.approve || !!v.note, { path: ['note'], message: 'Say why it is refused' });
export const payExpenseSchema = z
  .strictObject({
    method: z.enum(PAYMENT_METHODS),
    reference: optionalText(80),
    paidOn: date,
    version,
  })
  .refine((v) => v.method === 'CASH' || !!v.reference, {
    path: ['reference'],
    message: 'Enter the bank, cheque or terminal reference',
  });
export const financeQuerySchema = paginationQuerySchema.extend({
  status: z.string().max(24).optional(),
});

export const reconciliationQuerySchema = z.strictObject({ currency, to: date });
export const reconciliationSchema = z.strictObject({
  reference: required(80),
  statementDate: date,
  currency,
  statementAmount: z.coerce
    .number('Enter an amount')
    .min(-1_000_000_000)
    .max(1_000_000_000)
    .refine(twoDecimals, 'Use at most two decimal places'),
  note: optionalText(500),
  journalIds: z.array(id).min(1, 'Choose the entries on the statement').max(500),
});
export const financeRangeSchema = z
  .strictObject({ from: date, to: date })
  .refine((v) => v.from <= v.to, { path: ['to'], message: 'End after the start' })
  .refine((v) => Date.parse(v.to) - Date.parse(v.from) <= 366 * 86_400_000, {
    path: ['to'],
    message: 'Choose at most a year',
  });

const percent = z.coerce
  .number('Enter a percentage')
  .positive('Enter more than zero')
  .max(100)
  .refine(twoDecimals, 'Use at most two decimal places');
const taxRateShape = { code: required(32), name: required(60), percent };
export const createTaxRateSchema = z.strictObject(taxRateShape);
export const updateTaxRateSchema = z.strictObject({
  ...taxRateShape,
  active: z.boolean(),
  version,
});
export const financeSettingsSchema = z.strictObject({
  invoiceApproval: z.boolean(),
  roomTaxRateId: optionalId,
});
export const billingContactSchema = z
  .strictObject({
    name: required(160),
    relationship: optionalText(60),
    email,
    phone: optionalText(40),
  })
  .refine((v) => !!v.email || !!v.phone, {
    path: ['email'],
    message: 'Enter an email or a telephone number',
  });
export const billingAgreementSchema = z
  .strictObject({
    title: required(160),
    startsOn: date,
    endsOn: z.union([z.literal('').transform(() => null), date]).nullish(),
    terms: required(4000),
    signedBy: required(160),
    signedOn: date,
  })
  .refine((v) => !v.endsOn || v.endsOn >= v.startsOn, {
    path: ['endsOn'],
    message: 'End after the start',
  });
export const endAgreementSchema = z.strictObject({ endsOn: date, reason: required(300) });
export const billableQuerySchema = z.strictObject({ residentId: id });

export const checkoutSchema = z.strictObject({ amount: money });

export type CreateChargeInput = z.output<typeof createChargeSchema>;
export type UpdateChargeInput = z.output<typeof updateChargeSchema>;
export type CreateBillingPlanInput = z.output<typeof createBillingPlanSchema>;
export type UpdateBillingPlanInput = z.output<typeof updateBillingPlanSchema>;
export type BillingProfileInput = z.output<typeof billingProfileSchema>;
export type CreateInvoiceInput = z.output<typeof createInvoiceSchema>;
export type UpdateInvoiceInput = z.output<typeof updateInvoiceSchema>;
export type GenerateInvoicesInput = z.output<typeof generateInvoicesSchema>;
export type InvoiceActionInput = z.output<typeof invoiceActionSchema>;
export type VoidInvoiceInput = z.output<typeof voidInvoiceSchema>;
export type InvoiceQuery = z.output<typeof invoiceQuerySchema>;
export type AdjustmentInput = z.output<typeof adjustmentSchema>;
export type FinanceDecisionInput = z.output<typeof financeDecisionSchema>;
export type PaymentInput = z.output<typeof paymentSchema>;
export type PaymentAllocationInput = z.output<typeof paymentAllocationSchema>;
export type ReleaseInput = z.output<typeof releaseSchema>;
export type ReversePaymentInput = z.output<typeof reversePaymentSchema>;
export type PaymentQuery = z.output<typeof paymentQuerySchema>;
export type RefundRequestInput = z.output<typeof refundRequestSchema>;
export type RefundPaymentInput = z.output<typeof refundPaymentSchema>;
export type SupplierInvoiceInput = z.output<typeof supplierInvoiceSchema>;
export type ApprovePayableInput = z.output<typeof approvePayableSchema>;
export type VoidPayableInput = z.output<typeof voidPayableSchema>;
export type SupplierPaymentInput = z.output<typeof supplierPaymentSchema>;
export type ExpenseInput = z.output<typeof expenseSchema>;
export type DecideExpenseInput = z.output<typeof decideExpenseSchema>;
export type PayExpenseInput = z.output<typeof payExpenseSchema>;
export type FinanceQuery = z.output<typeof financeQuerySchema>;
export type ReconciliationQuery = z.output<typeof reconciliationQuerySchema>;
export type ReconciliationInput = z.output<typeof reconciliationSchema>;
export type FinanceRange = z.output<typeof financeRangeSchema>;
export type CheckoutInput = z.output<typeof checkoutSchema>;
export type CreateTaxRateInput = z.output<typeof createTaxRateSchema>;
export type UpdateTaxRateInput = z.output<typeof updateTaxRateSchema>;
export type FinanceSettingsInput = z.output<typeof financeSettingsSchema>;
export type BillingContactInput = z.output<typeof billingContactSchema>;
export type BillingAgreementInput = z.output<typeof billingAgreementSchema>;
export type EndAgreementInput = z.output<typeof endAgreementSchema>;
