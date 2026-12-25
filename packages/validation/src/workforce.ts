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
const instant = z.iso.datetime({ offset: true, message: 'Enter a date and time' });
const optionalInstant = z.union([z.literal('').transform(() => null), instant]).nullish();
const flag = z.enum(['true', 'false']).optional();
const decimals = (places: number) => (value: number) =>
  Math.abs(value * 10 ** places - Math.round(value * 10 ** places)) < 1e-6;
/** An amount of money, at most two decimal places. */
export const moneySchema = z.coerce
  .number('Enter an amount')
  .min(0, 'Cannot be negative')
  .max(100_000_000, 'Too large')
  .refine(decimals(2), 'Use at most two decimal places');
const hours = z.coerce
  .number('Enter a number')
  .min(0)
  .max(744)
  .refine(decimals(2), 'Use at most two decimal places');

// Employees

export const EMPLOYMENT_CATEGORIES = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'TEMPORARY'] as const;
export const EMPLOYMENT_STATUSES = [
  'ONBOARDING',
  'ACTIVE',
  'SUSPENDED',
  'OFFBOARDING',
  'OFFBOARDED',
] as const;

const employeeShape = {
  facilityId: id,
  branchId: optionalId,
  departmentId: optionalId,
  jobTitle: required(120),
  category: z.enum(EMPLOYMENT_CATEGORIES),
  startedOn: date,
  probationEndsOn: optionalDate,
  nationalId: optionalText(64),
  emergencyContactName: optionalText(160),
  emergencyContactPhone: optionalText(32),
  phone: optionalText(32),
  address: optionalText(500),
};
export const createEmployeeSchema = z.strictObject({ userId: id, ...employeeShape });
export const updateEmployeeSchema = z.strictObject({ ...employeeShape, version });
export const employeeQuerySchema = paginationQuerySchema.extend({
  status: z.enum(EMPLOYMENT_STATUSES).optional(),
  category: z.enum(EMPLOYMENT_CATEGORIES).optional(),
  facilityId: id.optional(),
});
export const employmentStatusSchema = z.strictObject({
  status: z.enum(['ACTIVE', 'SUSPENDED']),
  reason: required(1000),
  version,
});
export const SEPARATION_TYPES = [
  'RESIGNATION',
  'TERMINATION',
  'END_OF_CONTRACT',
  'RETIREMENT',
  'OTHER',
] as const;
export const startOffboardingSchema = z.strictObject({
  separationType: z.enum(SEPARATION_TYPES).default('OTHER'),
  endedOn: date,
  reason: required(1000),
  version,
});
export const completeOffboardingSchema = z.strictObject({ version });
export const checklistItemSchema = z.strictObject({ label: required(200) });
export const checklistToggleSchema = z.strictObject({ done: z.boolean() });
export const contractSchema = z
  .strictObject({
    category: z.enum(EMPLOYMENT_CATEGORIES),
    startsOn: date,
    endsOn: optionalDate,
    hoursPerWeek: z
      .union([
        z.literal('').transform(() => null),
        z.coerce.number('Enter a number').min(0).max(168).refine(decimals(1), 'One decimal place'),
      ])
      .nullish(),
    reference: optionalText(80),
    notes: optionalText(2000),
  })
  .refine((value) => !value.endsOn || value.endsOn >= value.startsOn, {
    path: ['endsOn'],
    message: 'This must be on or after the start date',
  });

// Credentials, documents and reviews

export const CREDENTIAL_KINDS = [
  'QUALIFICATION',
  'CERTIFICATION',
  'TRAINING',
  'COMPETENCY',
  'REGISTRATION',
] as const;
export const CREDENTIAL_STATUSES = ['PLANNED', 'COMPLETED', 'REVOKED'] as const;
export const EMPLOYEE_DOCUMENT_CATEGORIES = [
  'CONTRACT',
  'IDENTIFICATION',
  'QUALIFICATION',
  'CERTIFICATE',
  'OTHER',
] as const;

const credentialShape = {
  name: required(160),
  issuer: optionalText(160),
  reference: optionalText(80),
  status: z.enum(CREDENTIAL_STATUSES),
  completedOn: optionalDate,
  expiresOn: optionalDate,
  documentId: optionalId,
  note: optionalText(1000),
};
type Dates = { status: string; completedOn?: string | null; expiresOn?: string | null };
const datesFit = (value: Dates) =>
  !value.expiresOn || !value.completedOn || value.expiresOn >= value.completedOn;
const completedDated = (value: Dates) => value.status !== 'COMPLETED' || !!value.completedOn;
const EXPIRY = { path: ['expiresOn'], message: 'This must be after the completion date' };
const COMPLETION = { path: ['completedOn'], message: 'Enter when it was completed' };
export const createCredentialSchema = z
  .strictObject({ employeeId: id, kind: z.enum(CREDENTIAL_KINDS), ...credentialShape })
  .refine(datesFit, EXPIRY)
  .refine(completedDated, COMPLETION);
export const updateCredentialSchema = z
  .strictObject({ ...credentialShape, version })
  .refine(datesFit, EXPIRY)
  .refine(completedDated, COMPLETION);
export const credentialQuerySchema = paginationQuerySchema.extend({
  employeeId: id.optional(),
  kind: z.enum(CREDENTIAL_KINDS).optional(),
  expiry: z.enum(['expiring', 'expired']).optional(),
});

export const uploadEmployeeDocumentSchema = z.strictObject({
  category: z.enum(EMPLOYEE_DOCUMENT_CATEGORIES),
  title: required(160),
});
export const archiveEmployeeDocumentSchema = z.strictObject({ reason: required(400) });

const reviewShape = {
  periodFrom: date,
  periodTo: date,
  rating: z.coerce.number('Choose a rating').int().min(1).max(5),
  strengths: required(4000),
  goals: required(4000),
};
const periodFits = (value: { periodFrom: string; periodTo: string }) =>
  value.periodTo >= value.periodFrom;
const PERIOD = { path: ['periodTo'], message: 'End after the start' };
export const createPerformanceReviewSchema = z.strictObject(reviewShape).refine(periodFits, PERIOD);
export const updatePerformanceReviewSchema = z
  .strictObject({ ...reviewShape, version })
  .refine(periodFits, PERIOD);
export const shareReviewSchema = z.strictObject({ version });
export const acknowledgeReviewSchema = z.strictObject({
  comment: optionalText(2000),
  version,
});

// Attendance and leave

export const clockSchema = z.strictObject({ note: optionalText(1000) });
const attendanceShape = {
  workDate: date,
  clockIn: instant,
  clockOut: optionalInstant,
  note: required(1000),
};
const outAfterIn = (value: { clockIn: string; clockOut?: string | null }) =>
  !value.clockOut || Date.parse(value.clockOut) > Date.parse(value.clockIn);
const withinDay = (value: { clockIn: string; clockOut?: string | null }) =>
  !value.clockOut || Date.parse(value.clockOut) - Date.parse(value.clockIn) <= 24 * 3_600_000;
const OUT = { path: ['clockOut'], message: 'This must be after the start' };
const LONG = { path: ['clockOut'], message: 'One entry covers at most 24 hours' };
export const createAttendanceSchema = z
  .strictObject({ employeeId: id, ...attendanceShape })
  .refine(outAfterIn, OUT)
  .refine(withinDay, LONG);
export const correctAttendanceSchema = z
  .strictObject({ ...attendanceShape, voided: z.boolean() })
  .refine(outAfterIn, OUT)
  .refine(withinDay, LONG);
export const attendanceQuerySchema = paginationQuerySchema.extend({
  employeeId: id.optional(),
  from: date.optional(),
  to: date.optional(),
  open: flag,
});

export const LEAVE_TYPES = ['ANNUAL', 'CASUAL', 'SICK', 'MATERNITY', 'UNPAID', 'OTHER'] as const;
const leaveCode = z.string().regex(/^[A-Z][A-Z0-9_]{0,39}$/, 'Choose a type of leave');
/** Adds a kind of leave, or sets the rules of one. The code of a new kind comes from its name. */
export const leaveTypeSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1, 'Required')
    .max(40)
    .regex(/^[A-Za-z][A-Za-z0-9 _-]*$/, 'Use letters, numbers and spaces'),
  defaultDays: z
    .union([
      z.literal('').transform(() => null),
      z.coerce
        .number('Enter a number of days')
        .min(0)
        .max(366)
        .refine((value) => Number.isInteger(value * 2), 'Use whole or half days'),
    ])
    .nullish(),
  categories: z.array(z.enum(EMPLOYMENT_CATEGORIES)).default([]),
  paid: z.boolean().default(true),
  active: z.boolean().default(true),
});
export const LEAVE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
const calendarDays = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
export const requestLeaveSchema = z
  .strictObject({
    type: leaveCode,
    startsOn: date,
    endsOn: date,
    /** Days of leave taken, which can be fewer than the calendar days. */
    days: z.coerce
      .number('Enter a number of days')
      .positive('Enter more than zero')
      .max(366)
      .refine((value) => Number.isInteger(value * 2), 'Use whole or half days'),
    reason: optionalText(1000),
  })
  .refine((value) => value.endsOn >= value.startsOn, {
    path: ['endsOn'],
    message: 'End on or after the start',
  })
  .refine((value) => value.days <= calendarDays(value.startsOn, value.endsOn), {
    path: ['days'],
    message: 'More days than the dates cover',
  });
export const decideLeaveSchema = z
  .strictObject({
    decision: z.enum(['APPROVED', 'REJECTED']),
    note: optionalText(1000),
    version,
  })
  .refine((value) => value.decision === 'APPROVED' || !!value.note, {
    path: ['note'],
    message: 'Say why it is refused',
  });
export const cancelLeaveSchema = z.strictObject({ version });
export const leaveBalanceSchema = z.strictObject({
  year: z.coerce.number().int().min(2000).max(2100),
  type: leaveCode,
  entitledDays: z.coerce
    .number('Enter a number of days')
    .min(0)
    .max(366)
    .refine((value) => Number.isInteger(value * 2), 'Use whole or half days'),
});
export const leaveQuerySchema = paginationQuerySchema.extend({
  employeeId: id.optional(),
  status: z.enum(LEAVE_STATUSES).optional(),
});

export const probationSchema = z
  .strictObject({
    outcome: z.enum(['CONFIRMED', 'EXTENDED']),
    endsOn: optionalDate,
    note: required(400),
    version,
  })
  .refine((value) => value.outcome !== 'EXTENDED' || !!value.endsOn, {
    path: ['endsOn'],
    message: 'Enter the new end date',
  });
export type LeaveTypeInput = z.infer<typeof leaveTypeSchema>;
export const verifyCredentialSchema = z.strictObject({ version });
export const trainingRequirementSchema = z.strictObject({
  kind: z.enum(CREDENTIAL_KINDS),
  name: required(160),
  /** Empty means every job title. */
  jobTitle: optionalText(120),
});
export const attendanceApprovalSchema = z.strictObject({ ids: z.array(id).min(1).max(100) });
export const attendanceMonthQuerySchema = paginationQuerySchema.extend({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Choose a month'),
  employeeId: id.optional(),
});

export const hrReportQuerySchema = z
  .strictObject({ from: date, to: date })
  .refine((value) => value.from <= value.to, { path: ['to'], message: 'End after the start' })
  .refine((value) => calendarDays(value.from, value.to) <= 93, {
    path: ['to'],
    message: 'Choose at most 93 days',
  });

// Payroll

export const PAY_TYPES = ['MONTHLY', 'HOURLY'] as const;
export const PAYROLL_RULE_KINDS = ['EMPLOYEE_DEDUCTION', 'TAX', 'EMPLOYER_CONTRIBUTION'] as const;
export const PAYROLL_RULE_METHODS = ['PERCENT', 'BRACKETS', 'FIXED'] as const;
export const PAYROLL_RULE_BASES = ['BASIC', 'GROSS'] as const;
export const PAYROLL_RUN_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'APPROVED',
  'PAID',
  'CANCELLED',
] as const;
const currency = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'Use a three-letter currency code');
const percent = z.coerce
  .number('Enter a percentage')
  .min(0)
  .max(100)
  .refine(decimals(4), 'Use at most four decimal places');

export const payComponentSchema = z.strictObject({
  label: required(80),
  kind: z.enum(['ALLOWANCE', 'DEDUCTION']),
  amount: moneySchema,
});
export const salarySchema = z.strictObject({
  effectiveFrom: date,
  payType: z.enum(PAY_TYPES),
  currency,
  /** Monthly salary, or the hourly wage. */
  basicAmount: moneySchema.refine((value) => value > 0, 'Enter more than zero'),
  /** Amount paid for each hour of overtime. */
  overtimeRate: moneySchema,
  components: z.array(payComponentSchema).max(20),
  note: optionalText(1000),
});

export const taxBracketSchema = z.strictObject({
  /** Upper limit of the band for one pay period; null for the last band. */
  upTo: moneySchema.nullable(),
  rate: percent,
});
export const payrollRuleSchema = z
  .strictObject({
    name: required(120),
    kind: z.enum(PAYROLL_RULE_KINDS),
    method: z.enum(PAYROLL_RULE_METHODS),
    base: z.enum(PAYROLL_RULE_BASES),
    rate: z.union([z.literal('').transform(() => null), percent]).nullish(),
    amount: z.union([z.literal('').transform(() => null), moneySchema]).nullish(),
    brackets: z.array(taxBracketSchema).max(20).nullish(),
    effectiveFrom: date,
    /** The law, circular or advice the figures were taken from. */
    basis: required(1000),
  })
  .superRefine((value, context) => {
    const issue = (path: string, message: string) =>
      context.addIssue({ code: 'custom', path: [path], message });
    if (value.method === 'PERCENT' && typeof value.rate !== 'number') {
      issue('rate', 'Enter the percentage');
    }
    if (value.method === 'FIXED' && typeof value.amount !== 'number') {
      issue('amount', 'Enter the amount');
    }
    if (value.method === 'BRACKETS') {
      const bands = value.brackets ?? [];
      const limits = bands.slice(0, -1).map((band) => band.upTo);
      const ordered = limits.every(
        (limit, index) =>
          limit !== null && limit > (index === 0 ? 0 : (limits[index - 1] as number)),
      );
      if (!bands.length || bands.at(-1)!.upTo !== null || !ordered) {
        issue('brackets', 'List bands in rising order, with no upper limit on the last');
      }
    }
  });
export const createPayrollRunSchema = z
  .strictObject({ label: required(120), periodFrom: date, periodTo: date, currency })
  .refine((value) => value.periodTo >= value.periodFrom, {
    path: ['periodTo'],
    message: 'End after the start',
  })
  .refine(
    (value) => {
      const [year, month] = value.periodFrom.split('-').map(Number) as [number, number];
      const last = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
      return value.periodFrom.endsWith('-01') && value.periodTo === last;
    },
    { path: ['periodTo'], message: 'A pay period is one whole calendar month' },
  );
export const payrollLineSchema = z.strictObject({
  overtimeHours: hours,
  adjustments: z
    .array(
      z.strictObject({
        label: required(80),
        kind: z.enum(['EARNING', 'DEDUCTION']),
        amount: moneySchema.refine((value) => value > 0, 'Enter more than zero'),
        reason: required(400),
      }),
    )
    .max(20),
  version,
});
export const payrollActionSchema = z.strictObject({ version });
export const payrollReturnSchema = z.strictObject({ note: required(1000), version });
export const payrollPaymentSchema = z.strictObject({
  paymentReference: required(120),
  version,
});

export type CreateEmployeeInput = z.output<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.output<typeof updateEmployeeSchema>;
export type EmployeeQuery = z.output<typeof employeeQuerySchema>;
export type EmploymentStatusInput = z.output<typeof employmentStatusSchema>;
export type StartOffboardingInput = z.output<typeof startOffboardingSchema>;
export type CompleteOffboardingInput = z.output<typeof completeOffboardingSchema>;
export type ChecklistItemInput = z.output<typeof checklistItemSchema>;
export type ChecklistToggleInput = z.output<typeof checklistToggleSchema>;
export type ContractInput = z.output<typeof contractSchema>;
export type CreateCredentialInput = z.output<typeof createCredentialSchema>;
export type UpdateCredentialInput = z.output<typeof updateCredentialSchema>;
export type CredentialQuery = z.output<typeof credentialQuerySchema>;
export type UploadEmployeeDocumentInput = z.output<typeof uploadEmployeeDocumentSchema>;
export type ArchiveEmployeeDocumentInput = z.output<typeof archiveEmployeeDocumentSchema>;
export type CreatePerformanceReviewInput = z.output<typeof createPerformanceReviewSchema>;
export type UpdatePerformanceReviewInput = z.output<typeof updatePerformanceReviewSchema>;
export type ShareReviewInput = z.output<typeof shareReviewSchema>;
export type AcknowledgeReviewInput = z.output<typeof acknowledgeReviewSchema>;
export type ClockInput = z.output<typeof clockSchema>;
export type CreateAttendanceInput = z.output<typeof createAttendanceSchema>;
export type CorrectAttendanceInput = z.output<typeof correctAttendanceSchema>;
export type AttendanceQuery = z.output<typeof attendanceQuerySchema>;
export type RequestLeaveInput = z.output<typeof requestLeaveSchema>;
export type DecideLeaveInput = z.output<typeof decideLeaveSchema>;
export type CancelLeaveInput = z.output<typeof cancelLeaveSchema>;
export type LeaveBalanceInput = z.output<typeof leaveBalanceSchema>;
export type LeaveQuery = z.output<typeof leaveQuerySchema>;
export type HrReportQuery = z.output<typeof hrReportQuerySchema>;
export type SalaryInput = z.output<typeof salarySchema>;
export type PayrollRuleInput = z.output<typeof payrollRuleSchema>;
export type CreatePayrollRunInput = z.output<typeof createPayrollRunSchema>;
export type PayrollLineInput = z.output<typeof payrollLineSchema>;
export type PayrollActionInput = z.output<typeof payrollActionSchema>;
export type PayrollReturnInput = z.output<typeof payrollReturnSchema>;
export type PayrollPaymentInput = z.output<typeof payrollPaymentSchema>;

export type ProbationInput = z.output<typeof probationSchema>;
export type VerifyCredentialInput = z.output<typeof verifyCredentialSchema>;
export type TrainingRequirementInput = z.output<typeof trainingRequirementSchema>;
export type AttendanceApprovalInput = z.output<typeof attendanceApprovalSchema>;
export type AttendanceMonthQuery = z.output<typeof attendanceMonthQuerySchema>;
