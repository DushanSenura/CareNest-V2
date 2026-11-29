/**
 * Tenant filters. Every query for tenant-owned records must be combined with one of these, so a
 * record outside the caller's scope behaves exactly like a record that does not exist.
 */
import type { Prisma } from '../../generated/prisma/client.js';
import type { Principal } from './principal.js';

/** Matches nothing. Used if an account that should have an organization somehow has none. */
const NOTHING = { id: { in: [] as string[] } };

const isPlatform = (principal: Principal) => principal.role === 'SUPER_ADMIN';

export function organizationScope(principal: Principal): Prisma.OrganizationWhereInput {
  if (isPlatform(principal)) return {};
  const { organizationId } = principal.scope;
  return organizationId ? { id: organizationId } : NOTHING;
}

export function facilityScope(principal: Principal): Prisma.FacilityWhereInput {
  if (isPlatform(principal)) return {};
  const { organizationId, facilityId } = principal.scope;
  if (!organizationId) return NOTHING;
  return { organizationId, ...(facilityId ? { id: facilityId } : {}) };
}

export function branchScope(principal: Principal): Prisma.BranchWhereInput {
  if (isPlatform(principal)) return {};
  const { organizationId, facilityId, branchId } = principal.scope;
  if (!organizationId) return NOTHING;
  return {
    organizationId,
    ...(facilityId ? { facilityId } : {}),
    ...(branchId ? { id: branchId } : {}),
  };
}

/** Platform administrators deal only with administrator accounts. */
export function userScope(principal: Principal): Prisma.UserWhereInput {
  if (isPlatform(principal)) {
    return { assignments: { some: { roleKey: { in: ['SUPER_ADMIN', 'ADMIN'] } } } };
  }
  const { organizationId, facilityId, branchId } = principal.scope;
  if (!organizationId) return NOTHING;
  return {
    assignments: {
      some: {
        organizationId,
        ...(facilityId ? { facilityId } : {}),
        ...(branchId ? { branchId } : {}),
        testing: false,
      },
    },
  };
}
