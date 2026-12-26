/** Family access and the family portal. */
import { z } from 'zod';
import { paginationQuerySchema } from './pagination.js';

const id = z.uuid('Choose one');
const version = z.number().int().min(1);
const required = (max: number) => z.string().trim().min(1, 'Required').max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullish();
const time = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time, for example 08:30');

export const FAMILY_BASES = ['RESIDENT_CONSENT', 'LEGAL_AUTHORITY'] as const;
export const FAMILY_SCOPES = [
  'WELLBEING',
  'CARE',
  'HEALTH',
  'ACTIVITIES',
  'PHOTOS',
  'APPOINTMENTS',
  'VISITS',
  'BILLING',
  'DOCUMENTS',
] as const;
export const FAMILY_UPDATE_KINDS = ['WELLBEING', 'CARE', 'HEALTH', 'ACTIVITIES', 'PHOTOS'] as const;
export const FAMILY_REQUEST_KINDS = [
  'ENQUIRY',
  'FEEDBACK',
  'SERVICE_REQUEST',
  'COMPLAINT',
] as const;
export const FAMILY_REQUEST_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED'] as const;

const linkShape = {
  relationship: required(60),
  basis: z.enum(FAMILY_BASES),
  basisNote: optionalText(400),
  scopes: z.array(z.enum(FAMILY_SCOPES)).min(1, 'Choose what may be shared'),
  /** The last day of access; null for no end. */
  expiresOn: z.union([z.literal('').transform(() => null), z.iso.date('Enter a date')]).nullish(),
};
const authority = (value: { basis: string; basisNote?: string | null }) =>
  value.basis !== 'LEGAL_AUTHORITY' || !!value.basisNote;
const AUTHORITY = { path: ['basisNote'], message: 'Say what gives the legal authority' };

export const createFamilyLinkSchema = z
  .strictObject({
    residentId: id,
    /** An existing family account, or null with the details of a new one. */
    userId: z.union([z.literal('').transform(() => null), z.uuid()]).nullish(),
    email: z.union([z.literal('').transform(() => null), z.email('Enter an email')]).nullish(),
    firstName: optionalText(80),
    lastName: optionalText(80),
    ...linkShape,
  })
  .refine(authority, AUTHORITY)
  .refine((v) => !!v.userId || (!!v.email && !!v.firstName && !!v.lastName), {
    path: ['email'],
    message: 'Choose an account, or enter the name and email of a new one',
  });
export const updateFamilyLinkSchema = z
  .strictObject({ ...linkShape, version })
  .refine(authority, AUTHORITY);
export const revokeFamilyLinkSchema = z.strictObject({ reason: required(500), version });
export const familyLinkQuerySchema = paginationQuerySchema.extend({
  residentId: z.uuid().optional(),
});

const updateShape = {
  kind: z.enum(FAMILY_UPDATE_KINDS),
  title: required(160),
  body: required(4000),
  documentId: z.union([z.literal('').transform(() => null), z.uuid()]).nullish(),
};
export const createFamilyUpdateSchema = z.strictObject({ residentId: id, ...updateShape });
export const editFamilyUpdateSchema = z.strictObject({ ...updateShape, version });
export const publishFamilyUpdateSchema = z.strictObject({ version });
export const withdrawFamilyUpdateSchema = z.strictObject({ note: required(500), version });
export const familyUpdateQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['DRAFT', 'PUBLISHED', 'WITHDRAWN']).optional(),
  residentId: z.uuid().optional(),
});

export const familyRequestSchema = z.strictObject({
  residentId: id,
  kind: z.enum(FAMILY_REQUEST_KINDS),
  subject: required(160),
  message: required(4000),
});
export const familyReplySchema = z.strictObject({
  message: required(4000),
  /** Only staff may change where a request stands. */
  status: z.enum(FAMILY_REQUEST_STATUSES).optional(),
  version,
});
export const familyRequestQuerySchema = paginationQuerySchema.extend({
  status: z.enum(FAMILY_REQUEST_STATUSES).optional(),
});

export const familyVisitSchema = z
  .strictObject({
    visitDate: z.iso.date('Enter a date'),
    startTime: time,
    endTime: time,
    partySize: z.coerce.number('Enter a number').int().min(1).max(20),
    purpose: required(300),
  })
  .refine((v) => v.endTime > v.startTime, { path: ['endTime'], message: 'End after the start' });

export type CreateFamilyLinkInput = z.output<typeof createFamilyLinkSchema>;
export type UpdateFamilyLinkInput = z.output<typeof updateFamilyLinkSchema>;
export type RevokeFamilyLinkInput = z.output<typeof revokeFamilyLinkSchema>;
export type FamilyLinkQuery = z.output<typeof familyLinkQuerySchema>;
export type CreateFamilyUpdateInput = z.output<typeof createFamilyUpdateSchema>;
export type EditFamilyUpdateInput = z.output<typeof editFamilyUpdateSchema>;
export type PublishFamilyUpdateInput = z.output<typeof publishFamilyUpdateSchema>;
export type WithdrawFamilyUpdateInput = z.output<typeof withdrawFamilyUpdateSchema>;
export type FamilyUpdateQuery = z.output<typeof familyUpdateQuerySchema>;
export type FamilyRequestInput = z.output<typeof familyRequestSchema>;
export type FamilyReplyInput = z.output<typeof familyReplySchema>;
export type FamilyRequestQuery = z.output<typeof familyRequestQuerySchema>;
export type FamilyVisitInput = z.output<typeof familyVisitSchema>;
