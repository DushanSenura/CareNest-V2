/**
 * What a person may do once overrides are applied. The role's own grants come first, then the
 * role's overrides for the organization, then the person's own. At each step a revoke outweighs a
 * grant, and the person's step outweighs the role's. Fixed permissions are never touched.
 */
import { ConflictException } from '@nestjs/common';
import {
  isFixed,
  permissionConflict,
  PERMISSIONS,
  type Permission,
  ROLE_PERMISSIONS,
  type Role,
} from '@carenest/permissions';
import type { Prisma } from '../../generated/prisma/client.js';

export interface OverrideRow {
  subject: 'ROLE' | 'USER';
  effect: 'GRANT' | 'REVOKE';
  permissionKey: string;
}

const known = new Set<string>(PERMISSIONS);

export function applyOverrides(
  base: ReadonlySet<Permission>,
  overrides: readonly OverrideRow[],
): Set<Permission> {
  const result = new Set<Permission>(base);
  for (const subject of ['ROLE', 'USER'] as const) {
    const step = overrides.filter(
      (row) =>
        row.subject === subject && known.has(row.permissionKey) && !isFixed(row.permissionKey),
    );
    for (const row of step.filter((item) => item.effect === 'GRANT')) {
      result.add(row.permissionKey as Permission);
    }
    for (const row of step.filter((item) => item.effect === 'REVOKE')) {
      result.delete(row.permissionKey as Permission);
    }
  }
  return result;
}

/** Nobody ends up able to prepare and approve the same pay. */
export function assertCompatiblePermissions(held: ReadonlySet<string>): void {
  const conflict = permissionConflict(held);
  if (conflict) {
    throw new ConflictException({
      code: 'INCOMPATIBLE_PERMISSIONS',
      message: `${conflict[0]} and ${conflict[1]} cannot be held together.`,
    });
  }
}

/**
 * Checks a role someone is about to receive against what the organization changed for that role
 * and for them: the two together may complete a pair that neither does alone.
 */
export async function assertRoleKeepsDutiesApart(
  db: Prisma.TransactionClient,
  organizationId: string | null,
  userId: string,
  roleKey: Role,
): Promise<void> {
  if (!organizationId) return;
  const overrides = await db.accessOverride.findMany({
    where: {
      organizationId,
      OR: [
        { subject: 'ROLE', roleKey },
        { subject: 'USER', userId },
      ],
    },
    select: { subject: true, effect: true, permissionKey: true },
  });
  assertCompatiblePermissions(applyOverrides(new Set(ROLE_PERMISSIONS[roleKey]), overrides));
}
