/** Order follows the V2 role table; the first eight identifiers are unchanged from V1. */
export const ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'CARE_MANAGER',
  'CAREGIVER',
  'NURSE',
  'DOCTOR',
  'HR_MANAGER',
  'GUEST',
  'FACILITY_MANAGER',
  'BRANCH_MANAGER',
  'FINANCE_OFFICER',
  'PHARMACIST',
  'PHYSIOTHERAPIST',
  'NUTRITIONIST',
  'KITCHEN_MANAGER',
  'ACTIVITIES_COORDINATOR',
  'INVENTORY_OFFICER',
  'MAINTENANCE_OFFICER',
  'RECEPTIONIST',
  'TRANSPORTATION_COORDINATOR',
] as const;

export type Role = (typeof ROLES)[number];

/**
 * The widest place a role may be assigned to. `organization` roles may also be narrowed to a
 * facility; `facility` roles need one; `branch` roles need a branch.
 */
export type ScopeLevel = 'platform' | 'organization' | 'facility' | 'branch';

interface RoleDetail {
  label: string;
  idPrefix: string;
  portalPath: string;
  level: ScopeLevel;
}

const role = (label: string, idPrefix: string, slug: string, level: ScopeLevel): RoleDetail => ({
  label,
  idPrefix,
  portalPath: `/${slug}`,
  level,
});

export const ROLE_DETAILS: Record<Role, RoleDetail> = {
  SUPER_ADMIN: role('Super Admin', 'SA', 'super-admin', 'platform'),
  ADMIN: role('Admin', 'AD', 'admin', 'organization'),
  CARE_MANAGER: role('Care Manager', 'CM', 'care-manager', 'facility'),
  CAREGIVER: role('Caregiver', 'CG', 'caregiver', 'facility'),
  NURSE: role('Nurse', 'NU', 'nurse', 'facility'),
  DOCTOR: role('Doctor', 'DR', 'doctor', 'facility'),
  HR_MANAGER: role('HR Manager', 'HR', 'hr-manager', 'organization'),
  GUEST: role('Guest / Family Member', 'GU', 'guest', 'facility'),
  FACILITY_MANAGER: role('Facility Manager', 'FM', 'facility-manager', 'facility'),
  BRANCH_MANAGER: role('Branch Manager', 'BM', 'branch-manager', 'branch'),
  FINANCE_OFFICER: role('Finance Officer', 'FO', 'finance-officer', 'organization'),
  PHARMACIST: role('Pharmacist', 'PH', 'pharmacist', 'facility'),
  PHYSIOTHERAPIST: role('Physiotherapist', 'PT', 'physiotherapist', 'facility'),
  NUTRITIONIST: role('Nutritionist', 'NT', 'nutritionist', 'facility'),
  KITCHEN_MANAGER: role('Kitchen Manager', 'KM', 'kitchen-manager', 'facility'),
  ACTIVITIES_COORDINATOR: role(
    'Activities Coordinator',
    'AC',
    'activities-coordinator',
    'facility',
  ),
  INVENTORY_OFFICER: role('Inventory Officer', 'IO', 'inventory-officer', 'organization'),
  MAINTENANCE_OFFICER: role('Maintenance Officer', 'MO', 'maintenance-officer', 'organization'),
  RECEPTIONIST: role('Receptionist', 'RC', 'receptionist', 'branch'),
  TRANSPORTATION_COORDINATOR: role(
    'Transportation Coordinator',
    'TC',
    'transportation-coordinator',
    'organization',
  ),
};

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}
