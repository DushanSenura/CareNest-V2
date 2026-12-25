/**
 * Access levels: how the single permissions of an area are grouped into View only, Edit, Remove
 * and Full, for the page where an administrator widens or narrows what a role or a person may do.
 * The levels are cumulative, so Edit includes View. Nothing here grants anything by itself.
 */
import { PERMISSIONS, type Permission } from './permissions.js';

export const ACCESS_TIERS = ['VIEW', 'EDIT', 'REMOVE', 'FULL'] as const;
export type AccessTier = (typeof ACCESS_TIERS)[number];

export const TIER_LABELS: Record<AccessTier, string> = {
  VIEW: 'View only',
  EDIT: 'Edit',
  REMOVE: 'Remove',
  FULL: 'Full',
};

const VIEW_ACTIONS = new Set([
  'read',
  'read_clinical',
  'read_own',
  'read_directory',
  'monitor',
  'export',
]);
const EDIT_ACTIONS = new Set([
  'create',
  'update',
  'update_assigned',
  'write',
  'write_clinical',
  'record',
  'upload',
  'register',
  'schedule',
  'request',
  'request_amendment',
  'raise',
  'respond',
  'handle',
  'use',
  'consult',
  'prepare',
  'assign_staff',
  'assign',
  'allocate',
  'adjust',
  'serve',
  'dispense',
  'administer',
  'prescribe',
  'add_care_entry',
  'add_nursing_entry',
  'add_medical_entry',
  'change_status',
  'review',
]);
const REMOVE_ACTIONS = new Set(['deactivate']);

export const resourceOf = (permission: string) => permission.split('.')[0]!;
export const actionOf = (permission: string) => permission.split('.')[1]!;

/**
 * The level a permission belongs to. What is not listed above (managing, approving, publishing,
 * paying, granting) is Full, so a lower level never carries it by accident.
 */
export function tierOf(permission: string): AccessTier {
  const action = actionOf(permission);
  if (VIEW_ACTIONS.has(action)) return 'VIEW';
  if (EDIT_ACTIONS.has(action)) return 'EDIT';
  if (REMOVE_ACTIONS.has(action)) return 'REMOVE';
  return 'FULL';
}

const rank = (tier: AccessTier) => ACCESS_TIERS.indexOf(tier);

/**
 * Permissions that no override may grant or take away, because they hold the platform together
 * or protect patients: platform administration, the page that sets access, and the clinical
 * acts that belong to one profession.
 */
export const FIXED_PERMISSIONS: readonly Permission[] = [
  'platform.monitor',
  'organizations.manage',
  'subscriptions.manage',
  'backups.manage',
  'security.monitor',
  'sessions.manage',
  'access_reviews.manage',
  'platform_settings.manage',
  'admin_accounts.manage',
  'access_overrides.manage',
  'roles.assign',
  'medications.prescribe',
  'medications.administer',
  'diagnoses.manage',
];

export const isFixed = (permission: string) =>
  (FIXED_PERMISSIONS as readonly string[]).includes(permission);

/** Pairs that must never be held together, so no one prepares and approves the same money. */
export const INCOMPATIBLE_PERMISSIONS: readonly (readonly [Permission, Permission])[] = [
  ['payroll.prepare', 'payroll.approve'],
];

/** The first pair of a set that breaks the rule, or null. */
export function permissionConflict(held: ReadonlySet<string>): [string, string] | null {
  const pair = INCOMPATIBLE_PERMISSIONS.find(([a, b]) => held.has(a) && held.has(b));
  return pair ? [pair[0], pair[1]] : null;
}

export interface AccessArea {
  /** The part of a permission before the dot, such as `care_plans`. */
  resource: string;
  permissions: { key: Permission; action: string; tier: AccessTier; fixed: boolean }[];
  /** The levels this area has anything at. A level with nothing in it is not offered. */
  tiers: AccessTier[];
}

/** Every permission grouped by area, in the order they are declared. */
export const ACCESS_AREAS: readonly AccessArea[] = (() => {
  const areas = new Map<string, AccessArea>();
  for (const key of PERMISSIONS) {
    const resource = resourceOf(key);
    const area = areas.get(resource) ?? { resource, permissions: [], tiers: [] };
    const tier = tierOf(key);
    area.permissions.push({ key, action: actionOf(key), tier, fixed: isFixed(key) });
    areas.set(resource, area);
  }
  return [...areas.values()].map((area) => ({
    ...area,
    tiers: ACCESS_TIERS.filter((tier) =>
      area.permissions.some((item) => !item.fixed && item.tier === tier),
    ),
  }));
})();

/**
 * The level an area stands at for a set of granted permissions: the highest level whose
 * permissions, and all below it, are granted. Null when nothing of it is granted, and `CUSTOM`
 * when what is granted does not follow the levels.
 */
export function levelOf(
  area: AccessArea,
  granted: ReadonlySet<string>,
): AccessTier | 'CUSTOM' | null {
  const open = area.permissions.filter((item) => !item.fixed);
  const held = open.filter((item) => granted.has(item.key));
  if (held.length === 0) return null;
  let found: AccessTier | null = null;
  for (const tier of area.tiers) {
    const upTo = open.filter((item) => rank(item.tier) <= rank(tier));
    if (upTo.length > 0 && upTo.every((item) => granted.has(item.key))) found = tier;
  }
  if (!found) return 'CUSTOM';
  const exact = open.filter((item) => rank(item.tier) <= rank(found!));
  return held.length === exact.length ? found : 'CUSTOM';
}

/** The permissions of an area that a level grants, and so the rest that it takes away. */
export function permissionsAtLevel(area: AccessArea, level: AccessTier | null): Permission[] {
  if (level === null) return [];
  return area.permissions
    .filter((item) => !item.fixed && rank(item.tier) <= rank(level))
    .map((item) => item.key);
}
