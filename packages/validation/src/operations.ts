import { z } from 'zod';
import { paginationQuerySchema } from './pagination.js';

const id = z.uuid();
const version = z.number().int().min(1);
const name = z.string().trim().min(2, 'Enter at least 2 characters').max(160);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullish();
const optionalId = z.union([z.literal('').transform(() => null), id]).nullish();
const status = z.enum(['ACTIVE', 'INACTIVE']);
const time = z
  .union([
    z.literal('').transform(() => null),
    z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time, for example 09:30'),
  ])
  .nullish();

export const SERVICE_CATEGORIES = [
  'ACCOMMODATION',
  'PERSONAL_CARE',
  'CLINICAL',
  'REHABILITATION',
  'MEALS',
  'ACTIVITIES',
  'TRANSPORT',
  'OTHER',
] as const;

export const unitQuerySchema = paginationQuerySchema.extend({ facilityId: id.optional() });

const departmentFields = { name, description: optionalText(400), headUserId: optionalId };

export const createDepartmentSchema = z.strictObject({
  facilityId: z.uuid('Choose a facility'),
  branchId: optionalId,
  code: z
    .string()
    .trim()
    .toUpperCase()
    .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9-]{0,31}$/, 'Use letters, digits and hyphens')),
  ...departmentFields,
});
export const updateDepartmentSchema = z.strictObject({ ...departmentFields, status, version });

const serviceFields = {
  name,
  category: z.enum(SERVICE_CATEGORIES),
  description: optionalText(400),
};
export const createServiceSchema = z.strictObject({
  facilityId: z.uuid('Choose a facility'),
  ...serviceFields,
});
export const updateServiceSchema = z.strictObject({ ...serviceFields, status, version });

export const facilitySettingsSchema = z
  .strictObject({
    admissionsOpen: z.boolean(),
    visitingFrom: time,
    visitingTo: time,
    emergencyPhone: optionalText(32),
    operatingNotes: optionalText(2000),
    /** The Morning Session of daily care. Empty keeps 06:00 to 11:59. */
    morningFrom: time.optional(),
    morningTo: time.optional(),
    /** The other care rounds. The night round may end after midnight. */
    afternoonFrom: time.optional(),
    afternoonTo: time.optional(),
    eveningFrom: time.optional(),
    eveningTo: time.optional(),
    nightFrom: time.optional(),
    nightTo: time.optional(),
    /** 0 when the settings have never been saved. */
    version: z.number().int().min(0),
  })
  .refine((value) => !value.visitingFrom === !value.visitingTo, {
    path: ['visitingTo'],
    message: 'Give both visiting times or neither',
  })
  .refine((value) => !value.visitingFrom || value.visitingFrom < value.visitingTo!, {
    path: ['visitingTo'],
    message: 'Visiting must end after it starts',
  })
  .refine((value) => !value.morningFrom === !value.morningTo, {
    path: ['morningTo'],
    message: 'Give both morning times or neither',
  })
  .refine((value) => !value.morningFrom || value.morningFrom < value.morningTo!, {
    path: ['morningTo'],
    message: 'The morning must end after it starts',
  })
  .refine((value) => !value.afternoonFrom === !value.afternoonTo, {
    path: ['afternoonTo'],
    message: 'Give both afternoon times or neither',
  })
  .refine((value) => !value.afternoonFrom || value.afternoonFrom < value.afternoonTo!, {
    path: ['afternoonTo'],
    message: 'The afternoon must end after it starts',
  })
  .refine((value) => !value.eveningFrom === !value.eveningTo, {
    path: ['eveningTo'],
    message: 'Give both evening times or neither',
  })
  .refine((value) => !value.eveningFrom || value.eveningFrom < value.eveningTo!, {
    path: ['eveningTo'],
    message: 'The evening must end after it starts',
  })
  .refine((value) => !value.nightFrom === !value.nightTo, {
    path: ['nightTo'],
    message: 'Give both night times or neither',
  });

export const organizationProfileSchema = z.strictObject({
  name,
  addressLine: optionalText(240),
  contactEmail: z
    .union([z.literal('').transform(() => null), z.string().trim().toLowerCase().pipe(z.email())])
    .nullish(),
  contactPhone: optionalText(32),
  version,
});

export type UnitQuery = z.infer<typeof unitQuerySchema>;
export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>;
export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;
export type FacilitySettingsInput = z.infer<typeof facilitySettingsSchema>;
export type OrganizationProfileInput = z.infer<typeof organizationProfileSchema>;
