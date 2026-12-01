import { z } from 'zod';
import { paginationQuerySchema } from './pagination.js';

const id = z.uuid();
const version = z.number().int().min(1);
const required = (max: number) => z.string().trim().min(1, 'Required').max(max);
/** Empty form fields clear the value. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullish();
const optionalEmail = z
  .union([z.literal('').transform(() => null), z.string().trim().toLowerCase().pipe(z.email())])
  .nullish();
const date = z.iso.date('Enter a date');
const optionalDate = z.union([z.literal('').transform(() => null), z.iso.date()]).nullish();
const optionalId = z.union([z.literal('').transform(() => null), id]).nullish();
const notInFuture = (value: string) => value <= new Date(Date.now() + 86_400_000).toISOString();
const birthDate = date
  .refine((value) => value >= '1900-01-01', 'Check the year')
  .refine(notInFuture, 'The date is in the future');

export const RESIDENT_STATUSES = [
  'PENDING_ADMISSION',
  'ACTIVE',
  'TEMPORARILY_ABSENT',
  'HOSPITALIZED',
  'TRANSFERRED',
  'DISCHARGED',
  'DECEASED',
  'ARCHIVED',
] as const;
export const GENDERS = ['FEMALE', 'MALE', 'OTHER', 'UNDISCLOSED'] as const;
export const CONSENT_TYPES = [
  'CARE',
  'MEDICAL_TREATMENT',
  'INFORMATION_SHARING',
  'PHOTOGRAPHY',
  'DATA_PROCESSING',
  'HEALTH_DEVICES',
  'TELEMEDICINE',
] as const;
export const CONSENT_DECISIONS = ['GRANTED', 'REFUSED', 'WITHDRAWN'] as const;
export const CARE_ROLES = [
  'PRIMARY_CAREGIVER',
  'CAREGIVER',
  'NURSE',
  'DOCTOR',
  'CARE_MANAGER',
  'THERAPIST',
] as const;
export const DOCUMENT_CATEGORIES = [
  'ADMISSION',
  'IDENTIFICATION',
  'CONSENT',
  'MEDICAL_REPORT',
  'PHOTOGRAPH',
  'FINANCIAL',
  'OTHER',
] as const;
export const ENQUIRY_STATUSES = ['OPEN', 'FOLLOW_UP', 'CONVERTED', 'CLOSED'] as const;
export const APPLICATION_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'ASSESSED',
  'APPROVED',
  'REJECTED',
  'WITHDRAWN',
  'ADMITTED',
] as const;
export const CARE_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'SPECIALIST'] as const;
export const RECOMMENDATIONS = ['ACCEPT', 'ACCEPT_WITH_CONDITIONS', 'DECLINE'] as const;

// Residents

export const residentQuerySchema = paginationQuerySchema.extend({
  facilityId: id.optional(),
  branchId: id.optional(),
  status: z.enum(RESIDENT_STATUSES).optional(),
  /** Lists deactivated residents, which are otherwise left out. */
  deactivated: z.literal('true').optional(),
  /** A caregiver also sees, in outline, current residents who are not assigned to them. */
  reach: z.literal('all').optional(),
});

const identity = {
  firstName: required(80),
  lastName: required(80),
  preferredName: optionalText(80),
  gender: z.enum(GENDERS),
  nationalId: optionalText(64),
  preferredLanguage: optionalText(40),
};
const care = {
  careRequirements: optionalText(2000),
  mobilityNeeds: optionalText(1000),
  dietaryRequirements: optionalText(1000),
};

export const updateResidentSchema = z.strictObject({
  ...identity,
  dateOfBirth: birthDate,
  phone: optionalText(32),
  ...care,
  version,
});

const contactFields = {
  name: required(160),
  relationship: required(60),
  phone: optionalText(32),
  email: optionalEmail,
  isEmergency: z.boolean(),
  isGuardian: z.boolean(),
  legalAuthority: optionalText(240),
};
const reachable = (value: { phone?: string | null; email?: string | null }) =>
  !!(value.phone || value.email);
const REACHABLE = { path: ['phone'], message: 'Give a phone number or an email address' };

export const createContactSchema = z.strictObject(contactFields).refine(reachable, REACHABLE);
export const updateContactSchema = z
  .strictObject({ ...contactFields, version })
  .refine(reachable, REACHABLE);
export const removeContactSchema = z.strictObject({ version: z.coerce.number().int().min(1) });

export const recordConsentSchema = z.strictObject({
  type: z.enum(CONSENT_TYPES),
  decision: z.enum(CONSENT_DECISIONS),
  givenBy: required(160),
  relationship: optionalText(60),
  effectiveOn: date.refine(notInFuture, 'The date is in the future'),
  notes: optionalText(1000),
});

export const assignCarerSchema = z.strictObject({
  userId: z.uuid('Choose a staff member'),
  careRole: z.enum(CARE_ROLES),
});

export const changeStatusSchema = z.strictObject({
  /** Discharge has its own form, and admission goes through an application. */
  status: z.enum([
    'ACTIVE',
    'TEMPORARILY_ABSENT',
    'HOSPITALIZED',
    'TRANSFERRED',
    'DECEASED',
    'ARCHIVED',
  ]),
  reason: required(1000),
  effectiveOn: date.refine(notInFuture, 'The date is in the future'),
  version,
});

/** Used both to deactivate a resident and to reactivate one. */
export const residentActivationSchema = z.strictObject({ reason: required(1000), version });

export const transferResidentSchema = z.strictObject({
  facilityId: z.uuid('Choose a facility'),
  branchId: optionalId,
  reason: required(1000),
  effectiveOn: date.refine(notInFuture, 'The date is in the future'),
  version,
});

export const dischargeResidentSchema = z.strictObject({
  dischargedOn: date.refine(notInFuture, 'The date is in the future'),
  destination: required(240),
  reason: required(1000),
  summary: optionalText(4000),
  version,
});

// Admissions

const place = { facilityId: z.uuid('Choose a facility'), branchId: optionalId };

export const enquiryQuerySchema = paginationQuerySchema.extend({
  facilityId: id.optional(),
  status: z.enum(ENQUIRY_STATUSES).optional(),
});

const enquiryFields = {
  prospectiveName: required(160),
  contactName: required(160),
  contactPhone: optionalText(32),
  contactEmail: optionalEmail,
  relationship: optionalText(60),
  notes: optionalText(2000),
};
const contactable = (value: { contactPhone?: string | null; contactEmail?: string | null }) =>
  !!(value.contactPhone || value.contactEmail);
const CONTACTABLE = { path: ['contactPhone'], message: 'Give a phone number or an email address' };

export const createEnquirySchema = z
  .strictObject({ ...place, ...enquiryFields })
  .refine(contactable, CONTACTABLE);
export const updateEnquirySchema = z
  .strictObject({
    ...enquiryFields,
    status: z.enum(['OPEN', 'FOLLOW_UP', 'CLOSED']),
    version,
  })
  .refine(contactable, CONTACTABLE);

export const applicationQuerySchema = paginationQuerySchema.extend({
  facilityId: id.optional(),
  status: z.enum(APPLICATION_STATUSES).optional(),
});

/** A draft may be incomplete; submission checks what is required. */
const applicationFields = {
  firstName: required(80),
  lastName: required(80),
  preferredName: optionalText(80),
  dateOfBirth: z.union([z.literal('').transform(() => null), birthDate]).nullish(),
  gender: z.enum(GENDERS).default('UNDISCLOSED'),
  nationalId: optionalText(64),
  preferredLanguage: optionalText(40),
  careRequirements: optionalText(2000),
  mobilityNeeds: optionalText(1000),
  dietaryRequirements: optionalText(1000),
  contactName: optionalText(160),
  contactRelationship: optionalText(60),
  contactPhone: optionalText(32),
  contactEmail: optionalEmail,
  requestedStartOn: optionalDate,
  financialArrangement: optionalText(1000),
};

export const createApplicationSchema = z.strictObject({
  ...place,
  enquiryId: optionalId,
  ...applicationFields,
});
export const updateApplicationSchema = z.strictObject({ ...applicationFields, version });

export const applicationActionSchema = z.strictObject({
  version,
  note: optionalText(1000),
});
export const decisionSchema = z.strictObject({ version, reason: required(1000) });
/** The server dates an admission: the day it is confirmed. */
export const admitSchema = z.strictObject({ version });

export const assessmentSchema = z.strictObject({
  careLevel: z.enum(CARE_LEVELS),
  recommendation: z.enum(RECOMMENDATIONS),
  notes: required(4000),
  assessedOn: date.refine(notInFuture, 'The date is in the future'),
  version,
});

// Documents (sent as multipart form fields beside the file)

export const uploadDocumentSchema = z.strictObject({
  category: z.enum(DOCUMENT_CATEGORIES),
  title: required(160),
  replacesId: optionalId,
});
export const archiveDocumentSchema = z.strictObject({ reason: required(400) });

export type ResidentQuery = z.infer<typeof residentQuerySchema>;
export type UpdateResidentInput = z.infer<typeof updateResidentSchema>;
export type CreateContactInput = z.infer<typeof createContactSchema>;
export type UpdateContactInput = z.infer<typeof updateContactSchema>;
export type RecordConsentInput = z.infer<typeof recordConsentSchema>;
export type AssignCarerInput = z.infer<typeof assignCarerSchema>;
export type ChangeStatusInput = z.infer<typeof changeStatusSchema>;
export type TransferResidentInput = z.infer<typeof transferResidentSchema>;
export type DischargeResidentInput = z.infer<typeof dischargeResidentSchema>;
export type EnquiryQuery = z.infer<typeof enquiryQuerySchema>;
export type CreateEnquiryInput = z.infer<typeof createEnquirySchema>;
export type UpdateEnquiryInput = z.infer<typeof updateEnquirySchema>;
export type ApplicationQuery = z.infer<typeof applicationQuerySchema>;
export type CreateApplicationInput = z.infer<typeof createApplicationSchema>;
export type UpdateApplicationInput = z.infer<typeof updateApplicationSchema>;
export type ApplicationActionInput = z.infer<typeof applicationActionSchema>;
export type DecisionInput = z.infer<typeof decisionSchema>;
export type AdmitInput = z.infer<typeof admitSchema>;
export type AssessmentInput = z.infer<typeof assessmentSchema>;
export type UploadDocumentInput = z.infer<typeof uploadDocumentSchema>;
export type ResidentActivationInput = z.infer<typeof residentActivationSchema>;
export type ArchiveDocumentInput = z.infer<typeof archiveDocumentSchema>;
