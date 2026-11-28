import { isRole, type Permission, type Role, ROLE_DETAILS } from '@carenest/permissions';
import {
  AlarmClock,
  ArrowDownUp,
  Boxes,
  ClipboardPen,
  FileSpreadsheet,
  FileText,
  PackageCheck,
  Pill,
  Accessibility,
  Dumbbell,
  FileHeart,
  FileWarning,
  FlaskConical,
  HeartPulse,
  NotebookPen,
  PersonStanding,
  Ruler,
  Siren,
  Stethoscope,
  TriangleAlert,
  Activity,
  ArrowRightLeft,
  ClipboardCheck,
  FileChartColumn,
  HeartHandshake,
  ListChecks,
  ListTodo,
  Building,
  Building2,
  BedDouble,
  CalendarClock,
  ChartColumn,
  Layers,
  ClipboardList,
  ConciergeBell,
  Contact,
  CreditCard,
  Gauge,
  MessageCircleQuestion,
  Network,
  House,
  type LucideIcon,
  MonitorSmartphone,
  Plug,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  Users,
} from 'lucide-react';

export interface NavItem {
  label: string;
  /** Used where space is tight, such as the phone's bottom bar. */
  shortLabel?: string;
  /** Path below the role's portal; empty for the home page. */
  segment: string;
  icon: LucideIcon;
  /** Any one of these shows the item. Omitted means every signed-in user. */
  anyOf?: Permission[];
  /** Every one of these is needed as well. */
  allOf?: Permission[];
}

export interface NavGroup {
  label: string;
  icon: LucideIcon;
  items: NavItem[];
}

export const HOME: NavItem = { label: 'Home', segment: '', icon: House };

/**
 * The single list of destinations and who may see them. Only pages that exist are listed; a module
 * adds its entries here in the phase that builds it (planned menus: docs/feature-matrix.md).
 * A group showing one page is drawn as a plain link.
 */
const GROUPS: NavGroup[] = [
  {
    label: 'Residents',
    icon: Contact,
    items: [
      {
        label: 'Residents',
        segment: 'residents',
        icon: Contact,
        anyOf: ['residents.read', 'residents.read_directory'],
      },
      {
        label: 'Admissions',
        segment: 'admissions',
        icon: ClipboardList,
        anyOf: ['admissions.read'],
      },
      {
        label: 'Enquiries',
        segment: 'enquiries',
        icon: MessageCircleQuestion,
        anyOf: ['admissions.read', 'admission_enquiries.manage'],
      },
    ],
  },
  {
    label: 'Care',
    icon: HeartHandshake,
    items: [
      {
        label: 'Daily care',
        shortLabel: 'Care',
        segment: 'daily-care',
        icon: ClipboardCheck,
        anyOf: ['daily_care.read'],
      },
      {
        label: 'Care plans',
        shortLabel: 'Plans',
        segment: 'care-plans',
        icon: HeartHandshake,
        anyOf: ['care_plans.read'],
      },
      {
        label: 'Plan templates',
        shortLabel: 'Templates',
        segment: 'care-templates',
        icon: ListChecks,
        anyOf: ['care_plans.create'],
      },
      { label: 'Tasks', segment: 'tasks', icon: ListTodo, anyOf: ['tasks.read'] },
      {
        label: 'Shift handover',
        shortLabel: 'Handover',
        segment: 'handover',
        icon: ArrowRightLeft,
        anyOf: ['daily_care.read'],
      },
      {
        label: 'Care reports',
        shortLabel: 'Reports',
        segment: 'care-reports',
        icon: FileChartColumn,
        allOf: ['reports.read', 'care_plans.read'],
      },
    ],
  },
  {
    label: 'Clinical',
    icon: Stethoscope,
    items: [
      {
        label: 'Clinical records',
        shortLabel: 'Records',
        segment: 'records',
        icon: NotebookPen,
        anyOf: [
          'medical_history.read',
          'diagnoses.read',
          'treatment_plans.read',
          'clinical_notes.read',
          'health_reports.read',
          'rehabilitation.read',
        ],
      },
      {
        label: 'Vital signs',
        shortLabel: 'Vitals',
        segment: 'vitals',
        icon: HeartPulse,
        anyOf: ['vitals.read'],
      },
      {
        label: 'Alert limits',
        shortLabel: 'Limits',
        segment: 'alert-limits',
        icon: Ruler,
        anyOf: ['vitals.read'],
      },
      {
        label: 'Escalations',
        segment: 'escalations',
        icon: TriangleAlert,
        anyOf: ['clinical_escalations.create', 'clinical_escalations.respond'],
      },
      {
        label: 'Laboratory',
        segment: 'laboratory',
        icon: FlaskConical,
        anyOf: ['lab_requests.read'],
      },
      {
        label: 'Clinical reports',
        shortLabel: 'Reports',
        segment: 'clinical-reports',
        icon: FileHeart,
        allOf: ['reports.read', 'vitals.read'],
      },
    ],
  },
  {
    label: 'Medication',
    icon: Pill,
    items: [
      {
        label: 'Medication schedule',
        shortLabel: 'Meds',
        segment: 'medication-schedule',
        icon: AlarmClock,
        anyOf: ['medications.read'],
      },
      {
        label: 'Prescriptions',
        shortLabel: 'Scripts',
        segment: 'prescriptions',
        icon: FileText,
        anyOf: ['medications.read'],
      },
      {
        label: 'Administration records',
        shortLabel: 'Records',
        segment: 'administrations',
        icon: ClipboardPen,
        anyOf: ['medications.read'],
      },
      {
        label: 'Dispensing',
        segment: 'dispensing',
        icon: PackageCheck,
        anyOf: ['medications.read'],
      },
    ],
  },
  {
    label: 'Pharmacy',
    icon: Pill,
    items: [
      {
        label: 'Medication catalogue',
        shortLabel: 'Catalogue',
        segment: 'medicines',
        icon: Pill,
        anyOf: ['medication_stock.read', 'medications.dispense'],
      },
      {
        label: 'Medication stock',
        shortLabel: 'Stock',
        segment: 'medication-stock',
        icon: Boxes,
        anyOf: ['medication_stock.read'],
      },
      {
        label: 'Stock movements',
        shortLabel: 'Movements',
        segment: 'stock-movements',
        icon: ArrowDownUp,
        anyOf: ['medication_stock.read'],
      },
      {
        label: 'Medication reports',
        shortLabel: 'Reports',
        segment: 'medication-reports',
        icon: FileSpreadsheet,
        anyOf: ['medications.read', 'medication_stock.read'],
        allOf: ['reports.read'],
      },
    ],
  },
  {
    label: 'Rehabilitation',
    icon: PersonStanding,
    items: [
      {
        label: 'Rehabilitation plans',
        shortLabel: 'Rehab',
        segment: 'rehab-plans',
        icon: PersonStanding,
        anyOf: ['rehabilitation.read'],
      },
      {
        label: 'Therapy sessions',
        shortLabel: 'Sessions',
        segment: 'therapy-sessions',
        icon: Dumbbell,
        anyOf: ['rehabilitation.read'],
      },
      {
        label: 'Assistive equipment',
        shortLabel: 'Equipment',
        segment: 'equipment',
        icon: Accessibility,
        anyOf: ['rehabilitation.read'],
      },
    ],
  },
  {
    label: 'Safety',
    icon: Siren,
    items: [
      { label: 'Incidents', segment: 'incidents', icon: FileWarning, anyOf: ['incidents.read'] },
      {
        label: 'Emergency alerts',
        shortLabel: 'Alerts',
        segment: 'emergencies',
        icon: Siren,
        anyOf: ['emergencies.raise'],
      },
    ],
  },
  {
    label: 'Accommodation',
    icon: BedDouble,
    items: [
      {
        label: 'Rooms & beds',
        shortLabel: 'Rooms',
        segment: 'rooms',
        icon: BedDouble,
        anyOf: ['rooms.read'],
      },
      {
        label: 'Reservations',
        shortLabel: 'Reserved',
        segment: 'reservations',
        icon: CalendarClock,
        anyOf: ['rooms.read'],
      },
      { label: 'Occupancy', segment: 'occupancy', icon: ChartColumn, anyOf: ['rooms.read'] },
      {
        label: 'Buildings & categories',
        shortLabel: 'Buildings',
        segment: 'buildings',
        icon: Layers,
        anyOf: ['rooms.read'],
      },
    ],
  },
  {
    label: 'Organizations',
    icon: Building2,
    items: [
      {
        label: 'Organizations',
        segment: 'organizations',
        icon: Building2,
        anyOf: ['organizations.manage'],
      },
      {
        label: 'Organization profile',
        shortLabel: 'Organization',
        segment: 'organization',
        icon: Building2,
        anyOf: ['organization_profile.manage'],
      },
    ],
  },
  {
    label: 'Users & roles',
    icon: Users,
    items: [
      {
        label: 'Accounts',
        segment: 'users',
        icon: Users,
        anyOf: ['staff.manage', 'admin_accounts.manage'],
      },
      {
        label: 'Roles & permissions',
        shortLabel: 'Roles',
        segment: 'roles',
        icon: ShieldCheck,
        anyOf: ['staff.manage', 'admin_accounts.manage'],
      },
      {
        label: 'Active sessions',
        shortLabel: 'Sessions',
        segment: 'sessions',
        icon: MonitorSmartphone,
        anyOf: ['security.monitor'],
      },
    ],
  },
  {
    label: 'Facilities',
    icon: Building,
    items: [
      {
        label: 'Facilities & branches',
        shortLabel: 'Facilities',
        segment: 'facilities',
        icon: Building,
        anyOf: ['facilities.read', 'branches.read'],
      },
      {
        label: 'Departments',
        segment: 'departments',
        icon: Network,
        anyOf: ['facilities.read', 'branches.read'],
      },
      {
        label: 'Facility services',
        shortLabel: 'Services',
        segment: 'services',
        icon: ConciergeBell,
        anyOf: ['facilities.read', 'branches.read'],
      },
      {
        label: 'Capacity overview',
        shortLabel: 'Capacity',
        segment: 'capacity',
        icon: Gauge,
        anyOf: ['facilities.read', 'branches.read'],
      },
    ],
  },
  {
    label: 'System management',
    icon: Activity,
    items: [
      {
        label: 'System health',
        shortLabel: 'Health',
        segment: 'system-health',
        icon: Activity,
        anyOf: ['platform.monitor'],
      },
      {
        label: 'Platform settings',
        shortLabel: 'Settings',
        segment: 'platform-settings',
        icon: SlidersHorizontal,
        anyOf: ['platform_settings.manage'],
      },
    ],
  },
  {
    label: 'Subscriptions',
    icon: CreditCard,
    items: [
      {
        label: 'Plans & subscriptions',
        shortLabel: 'Plans',
        segment: 'subscriptions',
        icon: CreditCard,
        anyOf: ['subscriptions.manage'],
      },
    ],
  },
  {
    label: 'Integrations',
    icon: Plug,
    items: [
      { label: 'Integrations', segment: 'integrations', icon: Plug, anyOf: ['platform.monitor'] },
    ],
  },
  {
    label: 'Security & audit',
    icon: ShieldAlert,
    items: [
      {
        label: 'Audit logs',
        shortLabel: 'Audit',
        segment: 'audit-logs',
        icon: ScrollText,
        anyOf: ['audit_logs.read'],
      },
    ],
  },
  {
    label: 'Settings',
    icon: UserRound,
    items: [{ label: 'My account', segment: 'account', icon: UserRound }],
  },
];

const allowed = (item: NavItem, permissions: readonly string[]) =>
  (!item.anyOf || item.anyOf.some((permission) => permissions.includes(permission))) &&
  (item.allOf ?? []).every((permission) => permissions.includes(permission));

export function navigationFor(permissions: readonly string[]): NavGroup[] {
  return GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => allowed(item, permissions)),
  })).filter((group) => group.items.length > 0);
}

export const pagesFor = (permissions: readonly string[]): NavItem[] => [
  HOME,
  ...navigationFor(permissions).flatMap((group) => group.items),
];

/** True on the page itself and on the detail pages below it. */
export const isWithin = (pathname: string, target: string, segment: string) =>
  pathname === target || (!!segment && pathname.startsWith(`${target}/`));

export function portalPath(role: string, segment = ''): string {
  const base = isRole(role) ? ROLE_DETAILS[role].portalPath : '';
  return segment ? `${base}/${segment}` : base || '/';
}

export const roleLabel = (role: string): string => (isRole(role) ? ROLE_DETAILS[role].label : role);

export function roleOfPortal(slug: string): Role | undefined {
  return (Object.keys(ROLE_DETAILS) as Role[]).find(
    (role) => ROLE_DETAILS[role].portalPath === `/${slug}`,
  );
}

/** Up to four destinations for the phone's bottom bar, home first; the rest sit under “More”. */
export function bottomNavigation(permissions: readonly string[]): NavItem[] {
  return pagesFor(permissions).slice(0, 4);
}
