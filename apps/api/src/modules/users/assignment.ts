import type { RoleAssignment } from '@carenest/types';
import type { Prisma } from '../../generated/prisma/client.js';

const named = { select: { id: true, name: true, status: true } } as const;

export const assignmentSelect = {
  id: true,
  isPrimary: true,
  testing: true,
  roleKey: true,
  organizationId: true,
  facilityId: true,
  branchId: true,
  organization: named,
  facility: named,
  branch: named,
} satisfies Prisma.UserRoleSelect;

/** The primary role first, then in the order they were granted. */
export const assignmentOrder = [
  { isPrimary: 'desc' },
  { createdAt: 'asc' },
  { id: 'asc' },
] satisfies Prisma.UserRoleOrderByWithRelationInput[];

export type SelectedAssignment = Prisma.UserRoleGetPayload<{ select: typeof assignmentSelect }>;

interface TenantUnits {
  organization: { status: string } | null;
  facility: { status: string } | null;
  branch: { status: string } | null;
}

/** A suspended organization, facility or branch closes access through assignments inside it. */
export function isTenantOpen(assignment: TenantUnits): boolean {
  return [assignment.organization, assignment.facility, assignment.branch].every(
    (unit) => unit === null || unit.status === 'ACTIVE',
  );
}

/**
 * The grants that count. One added for testing counts only where role testing is on, and only
 * while the account still administers the platform.
 */
export function usable<T extends { testing: boolean; roleKey: string }>(
  assignments: readonly T[],
  testingEnabled: boolean,
): T[] {
  const platform = assignments.some((a) => a.roleKey === 'SUPER_ADMIN' && !a.testing);
  return assignments.filter((a) => !a.testing || (testingEnabled && platform));
}

/**
 * The preferred assignment if it is usable, otherwise the primary one, otherwise any usable one.
 * `assignments` must be ordered with the primary first.
 */
export function pickAssignment<T extends TenantUnits & { id: string }>(
  assignments: readonly T[],
  preferredId: string | null,
): T | undefined {
  const open = assignments.filter(isTenantOpen);
  return open.find((assignment) => assignment.id === preferredId) ?? open[0];
}

const ref = (unit: { id: string; name: string } | null) => unit && { id: unit.id, name: unit.name };

export function toAssignment(assignment: SelectedAssignment): RoleAssignment {
  return {
    id: assignment.id,
    primary: assignment.isPrimary,
    available: isTenantOpen(assignment),
    role: assignment.roleKey,
    organization: ref(assignment.organization),
    facility: ref(assignment.facility),
    branch: ref(assignment.branch),
  };
}
