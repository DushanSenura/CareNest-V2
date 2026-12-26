import { ROLES } from '@carenest/permissions';
import { z } from 'zod';
import { emailSchema } from './auth.js';
import { paginationQuerySchema } from './pagination.js';

const id = z.uuid();
const name = z.string().trim().min(2, 'Enter at least 2 characters').max(160);
/** Empty form fields clear the value. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullish();
const optionalEmail = z.union([z.literal('').transform(() => null), emailSchema]).nullish();
const status = z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']);
const version = z.number().int().min(1);

const contact = {
  addressLine: optionalText(240),
  contactEmail: optionalEmail,
  contactPhone: optionalText(32),
};

const code = z
  .string()
  .trim()
  .toUpperCase()
  .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9-]{0,31}$/, 'Use letters, digits and hyphens (max 32)'));

export const timezoneSchema = z.string().refine((value) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, 'Enter a valid time zone, for example Asia/Colombo');

const capacity = z.number().int().min(0).max(100_000).nullish();

export const createOrganizationSchema = z.strictObject({
  name,
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(
      z
        .string()
        .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lower-case letters, digits and hyphens')
        .max(80),
    ),
  ...contact,
});

export const updateOrganizationSchema = z.strictObject({
  name: name.optional(),
  status: status.optional(),
  ...contact,
  version,
});

export const FACILITY_KINDS = [
  'RESIDENTIAL_CARE',
  'NURSING_HOME',
  'ASSISTED_LIVING',
  'MEMORY_CARE',
  'REHABILITATION',
  'DAY_CARE',
] as const;

export const createFacilitySchema = z.strictObject({
  organizationId: id,
  code,
  name,
  timezone: timezoneSchema,
  kind: z.enum(FACILITY_KINDS).nullish(),
  capacity,
  ...contact,
});

export const updateFacilitySchema = z.strictObject({
  name: name.optional(),
  timezone: timezoneSchema.optional(),
  kind: z.enum(FACILITY_KINDS).nullish(),
  capacity,
  status: status.optional(),
  ...contact,
  version,
});

export const createBranchSchema = z.strictObject({ facilityId: id, code, name, ...contact });

export const updateBranchSchema = z.strictObject({
  name: name.optional(),
  status: status.optional(),
  ...contact,
  version,
});

export const organizationQuerySchema = paginationQuerySchema;
export const facilityQuerySchema = paginationQuerySchema.extend({
  organizationId: id.optional(),
});
export const branchQuerySchema = facilityQuerySchema.extend({ facilityId: id.optional() });
export const userQuerySchema = branchQuerySchema.extend({
  role: z.enum(ROLES).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
});

const personName = z.string().trim().min(1, 'Required').max(80);
const assignment = {
  role: z.enum(ROLES),
  organizationId: id.nullish(),
  facilityId: id.nullish(),
  branchId: id.nullish(),
};

export const createUserSchema = z.strictObject({
  email: emailSchema,
  firstName: personName,
  lastName: personName,
  phone: optionalText(32),
  ...assignment,
});

export const updateUserSchema = z.strictObject({
  email: emailSchema.optional(),
  firstName: personName.optional(),
  lastName: personName.optional(),
  phone: optionalText(32),
  version,
});

export const assignRoleSchema = z.strictObject({ ...assignment, version });
export const roleApprovalQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).optional(),
});
export const decideRoleApprovalSchema = z
  .strictObject({
    decision: z.enum(['APPROVE', 'REJECT']),
    note: optionalText(500),
  })
  .refine((value) => value.decision === 'APPROVE' || value.note, {
    path: ['note'],
    message: 'Say why it is rejected',
  });
/** Closing an organization or facility, or opening it again. */
export const archiveSchema = z.strictObject({
  reason: z.string().trim().min(5, 'Give a reason').max(500),
  version,
});
export type RoleApprovalQuery = z.infer<typeof roleApprovalQuerySchema>;
export type DecideRoleApprovalInput = z.infer<typeof decideRoleApprovalSchema>;
export type ArchiveInput = z.infer<typeof archiveSchema>;
/** Query of the role removal request. */
export const removeRoleSchema = z.strictObject({ version: z.coerce.number().int().min(1) });

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;
export type CreateFacilityInput = z.infer<typeof createFacilitySchema>;
export type UpdateFacilityInput = z.infer<typeof updateFacilitySchema>;
export type CreateBranchInput = z.infer<typeof createBranchSchema>;
export type UpdateBranchInput = z.infer<typeof updateBranchSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type AssignRoleInput = z.infer<typeof assignRoleSchema>;
export type FacilityQuery = z.infer<typeof facilityQuerySchema>;
export type BranchQuery = z.infer<typeof branchQuerySchema>;
export type UserQuery = z.infer<typeof userQuerySchema>;
