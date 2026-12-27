/**
 * Optional modules that can be switched off. Care records, medication, incidents and emergency
 * alerts are deliberately not listed: safety functions are never switchable.
 */
import type { Permission } from './permissions.js';

interface FeatureDefinition {
  label: string;
  description: string;
  /** Switched off with the feature, so the API, menus and screens all follow. */
  permissions: readonly Permission[];
  dependsOn?: readonly string[];
}

const define = <K extends string>(features: Record<K, FeatureDefinition>) => features;

export const FEATURES = define({
  meals: {
    label: 'Meals and nutrition',
    description: 'Menus, diet requirements, kitchen and meal service.',
    permissions: [
      'nutrition.read',
      'nutrition.manage',
      'diet_requirements.read',
      'meals.read',
      'meals.serve',
      'kitchen.manage',
      'menus.approve',
    ],
  },
  activities: {
    label: 'Activities',
    description: 'Activity programme and attendance.',
    permissions: ['activities.read', 'activities.manage'],
  },
  visitors: {
    label: 'Visitors',
    description: 'Visit booking and the visitor desk.',
    permissions: ['visitors.read', 'visitors.manage'],
  },
  transport: {
    label: 'Transportation',
    description: 'Vehicles, drivers and resident trips.',
    permissions: ['transportation.read', 'transportation.request', 'transportation.manage'],
  },
  inventory: {
    label: 'Inventory',
    description: 'Stock items, locations, movements and counts.',
    permissions: ['inventory.read', 'inventory.manage', 'inventory.adjust'],
  },
  procurement: {
    label: 'Procurement',
    description: 'Suppliers, purchase requests, orders and deliveries.',
    permissions: [
      'suppliers.manage',
      'procurement.request',
      'procurement.approve',
      'procurement.manage',
    ],
    dependsOn: ['inventory'],
  },
  maintenance: {
    label: 'Assets and maintenance',
    description: 'Equipment, maintenance requests and work orders.',
    permissions: [
      'assets.read',
      'assets.manage',
      'maintenance.read',
      'maintenance.request',
      'maintenance.manage',
    ],
  },
  billing: {
    label: 'Resident billing and expenses',
    description: 'Invoices, payments, refunds and expenses.',
    permissions: [
      'billing.read',
      'billing.manage',
      'payments.record',
      'payments.refund',
      'expenses.manage',
    ],
  },
  payroll: {
    label: 'Payroll',
    description: 'Pay runs and payslips.',
    permissions: ['payroll.read', 'payroll.prepare', 'payroll.approve', 'payroll.pay'],
  },
  family_portal: {
    label: 'Family portal',
    description: 'Family access, updates and requests.',
    permissions: [
      'linked_resident.read',
      'family_access.manage',
      'family_updates.write',
      'family_updates.publish',
      'family_requests.handle',
    ],
  },
  messaging: {
    label: 'Messaging',
    description: 'Direct and group messages.',
    permissions: ['messages.use'],
  },
  telemedicine: {
    label: 'Telemedicine',
    description: 'Remote consultations.',
    permissions: ['telemedicine.read', 'telemedicine.manage', 'telemedicine.consult'],
  },
  devices: {
    label: 'Health devices',
    description: 'Device registration and readings.',
    permissions: ['devices.read', 'devices.manage'],
  },
  rehabilitation: {
    label: 'Rehabilitation',
    description: 'Therapy plans and sessions.',
    permissions: ['rehabilitation.read', 'rehabilitation.manage'],
  },
  ai: {
    label: 'AI drafts',
    description: 'Drafting help that a person must review.',
    permissions: ['ai.use'],
  },
});

export type FeatureKey = keyof typeof FEATURES;
export const FEATURE_KEYS = Object.keys(FEATURES) as FeatureKey[];
export const isFeature = (value: string): value is FeatureKey => Object.hasOwn(FEATURES, value);

/** `OPT_IN` is off until an organization or facility turns it on. */
export type FeatureState = 'ON' | 'OPT_IN' | 'OFF';

export interface FeatureSettings {
  platform: Partial<Record<FeatureKey, FeatureState>>;
  planExcludes: readonly string[];
  organization: Partial<Record<FeatureKey, FeatureState>>;
  facility: Partial<Record<FeatureKey, FeatureState>>;
}

export type FeatureReason =
  'default' | 'platform' | 'plan' | 'organization' | 'facility' | 'dependency';

export interface FeatureDecision {
  enabled: boolean;
  reason: FeatureReason;
}

/**
 * The platform and the subscription plan are ceilings. Below them the facility's choice wins over
 * the organization's, and a feature is never on while one it depends on is off.
 */
export function resolveFeature(key: FeatureKey, settings: FeatureSettings): FeatureDecision {
  const platform = settings.platform[key] ?? 'ON';
  if (platform === 'OFF') return { enabled: false, reason: 'platform' };
  if (settings.planExcludes.includes(key)) return { enabled: false, reason: 'plan' };

  let decision: FeatureDecision =
    platform === 'OPT_IN'
      ? { enabled: false, reason: 'platform' }
      : { enabled: true, reason: 'default' };
  const organization = settings.organization[key];
  if (organization) decision = { enabled: organization === 'ON', reason: 'organization' };
  const facility = settings.facility[key];
  if (facility) decision = { enabled: facility === 'ON', reason: 'facility' };

  const definition: FeatureDefinition = FEATURES[key];
  const blocked = definition.dependsOn?.some(
    (needed) => !resolveFeature(needed as FeatureKey, settings).enabled,
  );
  return decision.enabled && blocked ? { enabled: false, reason: 'dependency' } : decision;
}

export function disabledPermissions(settings: FeatureSettings): Set<Permission> {
  return new Set(
    FEATURE_KEYS.filter((key) => !resolveFeature(key, settings).enabled).flatMap(
      (key) => FEATURES[key].permissions,
    ),
  );
}
