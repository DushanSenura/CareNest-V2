import { type Role, ROLE_DETAILS, ROLES } from './roles.js';

/** Roles an organization administrator may grant. */
const TENANT_ROLES = ROLES.filter((role) => !['SUPER_ADMIN', 'ADMIN', 'GUEST'].includes(role));

/** HR cannot grant management, finance or other HR authority. */
const HR_GRANTABLE: readonly Role[] = TENANT_ROLES.filter(
  (role) => !['HR_MANAGER', 'FINANCE_OFFICER', 'FACILITY_MANAGER', 'BRANCH_MANAGER'].includes(role),
);

const none: readonly Role[] = [];

/**
 * Which account roles each role may create and modify. This stops privilege escalation: nobody
 * outside the platform team can create administrators. Administrators manage family accounts,
 * which are only created together with a resident link.
 */
export const MANAGEABLE_ROLES: Record<Role, readonly Role[]> = {
  ...(Object.fromEntries(ROLES.map((role) => [role, none])) as Record<Role, readonly Role[]>),
  SUPER_ADMIN: ['SUPER_ADMIN', 'ADMIN'],
  ADMIN: [...TENANT_ROLES, 'GUEST'],
  HR_MANAGER: HR_GRANTABLE,
};

/** Roles whose grant, change or removal is recorded as a critical security event. */
export const PRIVILEGED_ROLES: readonly Role[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'HR_MANAGER',
  'FINANCE_OFFICER',
  'FACILITY_MANAGER',
  'BRANCH_MANAGER',
];

/**
 * Pairs one person may not hold together (segregation of duties). Platform administration is
 * additionally never combined with a tenant role.
 */
const INCOMPATIBLE: readonly (readonly [Role, Role])[] = [
  // Payroll preparation and payroll approval.
  ['HR_MANAGER', 'FINANCE_OFFICER'],
];

/** The first rule a set of roles breaks, or `null` when they may be combined. */
export function roleConflict(roles: readonly Role[]): [Role, Role] | null {
  const held = new Set(roles);
  if (held.has('SUPER_ADMIN')) {
    const other = roles.find((role) => role !== 'SUPER_ADMIN');
    if (other) return ['SUPER_ADMIN', other];
  }
  const pair = INCOMPATIBLE.find(([a, b]) => held.has(a) && held.has(b));
  return pair ? [...pair] : null;
}

export function canManageRole(actor: Role, target: Role): boolean {
  return MANAGEABLE_ROLES[actor].includes(target);
}

export function mayCoverOrganization(role: Role): boolean {
  return ROLE_DETAILS[role].level === 'organization';
}
