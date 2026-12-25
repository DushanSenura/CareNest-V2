import { PERMISSIONS } from '@carenest/permissions';
import { z } from 'zod';
import { paginationQuerySchema } from './pagination.js';

const permission = z.enum(PERMISSIONS as unknown as [string, ...string[]], 'Unknown permission');

/** The organization to work in. A platform administrator must choose one; an administrator may not. */
export const accessScopeQuerySchema = z.strictObject({
  organizationId: z.uuid().optional(),
});

export const accessMemberQuerySchema = paginationQuerySchema.extend({
  organizationId: z.uuid().optional(),
});

/**
 * Changes to what a role or a person may do. `DEFAULT` removes an earlier change, so the subject
 * goes back to what its role gives. The reason is kept with the change.
 */
export const updateAccessSchema = z.strictObject({
  changes: z
    .array(
      z.strictObject({
        permission,
        effect: z.enum(['GRANT', 'REVOKE', 'DEFAULT']),
      }),
    )
    .min(1, 'Choose at least one change')
    .max(200),
  reason: z.string().trim().min(1, 'Say why').max(500),
});

export const resetAccessSchema = z.strictObject({
  reason: z.string().trim().min(1, 'Say why').max(500),
});

export type AccessScopeQuery = z.output<typeof accessScopeQuerySchema>;
export type AccessMemberQuery = z.output<typeof accessMemberQuerySchema>;
export type UpdateAccessInput = z.output<typeof updateAccessSchema>;
export type ResetAccessInput = z.output<typeof resetAccessSchema>;
