import { isRole, type Permission, type Role, ROLE_DETAILS } from '@carenest/permissions';
import {
  Banknote,
  Bell,
  UserRoundCog,
  Sparkles,
  Video,
  Watch,
  DatabaseBackup,
  FileSearch,
  Inbox,
  Megaphone,
  MessageSquare,
  Newspaper,
  ShieldQuestion,
  UserRoundCheck,
  UserPlus,
  UsersRound,
  Briefcase,
  CalendarCheck,
  CalendarDays,
  Clock,
  FileUser,
  GraduationCap,
  IdCard,
  Plane,
  Timer,
  AlarmClock,
  ArrowDownUp,
  Boxes,
  ClipboardPen,
  FileSpreadsheet,
  FileCheck2,
  KeyRound,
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
  MapPin,
  CalendarCog,
  ChartPie,
  Coins,
  Hammer,
  HandCoins,
  Landmark,
  PackageSearch,
  Receipt,
  ReceiptText,
  ScanLine,
  Settings2,
  ShoppingCart,
  Tags,
  Truck,
  Undo2,
  Wallet,
  Warehouse,
  Wrench,
  BookOpen,
  Bus,
  Car,
  ChefHat,
  DoorOpen,
  FileChartLine,
  FileChartPie,
  Package,
  PartyPopper,
  Phone,
  Refrigerator,
  Route,
  Salad,
  Thermometer,
  UserCheck,
  Utensils,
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
  CircleHelp,
  LifeBuoy,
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
  /** Roles that reach this from another page, so no menu entry is drawn for them. */
  notFor?: Role[];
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
    label: 'Family',
    icon: UsersRound,
    items: [
      {
        label: 'My residents',
        shortLabel: 'Family',
        segment: 'family',
        icon: UsersRound,
        anyOf: ['linked_resident.read'],
      },
      {
        label: 'Feedback and requests',
        shortLabel: 'Requests',
        segment: 'requests',
        icon: Inbox,
        anyOf: ['linked_resident.read'],
      },
    ],
  },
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
        label: 'Register resident',
        shortLabel: 'Register',
        segment: 'residents/register',
        icon: UserPlus,
        anyOf: ['residents.register'],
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
        label: 'Daily reports',
        shortLabel: 'Daily',
        segment: 'daily-reports',
        icon: NotebookPen,
        anyOf: ['daily_reports.read'],
      },
      {
        label: 'Saved reports',
        shortLabel: 'Saved',
        segment: 'saved-reports',
        icon: FileCheck2,
        anyOf: ['daily_reports.read'],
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
    label: 'Meals',
    icon: Utensils,
    items: [
      {
        label: 'Diet requirements',
        shortLabel: 'Diets',
        segment: 'diets',
        icon: Salad,
        anyOf: ['diet_requirements.read', 'nutrition.read'],
      },
      {
        label: 'Meal orders',
        shortLabel: 'Meals',
        segment: 'meals',
        icon: Utensils,
        anyOf: ['meals.read'],
      },
      {
        label: 'Menus',
        segment: 'menus',
        icon: BookOpen,
        anyOf: ['meals.read', 'kitchen.manage', 'menus.approve'],
      },
      {
        label: 'Recipes',
        segment: 'recipes',
        icon: ChefHat,
        anyOf: ['kitchen.manage', 'menus.approve'],
      },
      {
        label: 'Kitchen stock',
        shortLabel: 'Kitchen',
        segment: 'kitchen-stock',
        icon: Refrigerator,
        anyOf: ['kitchen.manage', 'inventory.read'],
      },
      {
        label: 'Food safety',
        shortLabel: 'Safety',
        segment: 'food-safety',
        icon: Thermometer,
        anyOf: ['kitchen.manage'],
      },
      {
        label: 'Meal reports',
        shortLabel: 'Reports',
        segment: 'meal-reports',
        icon: FileChartPie,
        anyOf: ['nutrition.read', 'kitchen.manage'],
        allOf: ['reports.read'],
      },
    ],
  },
  {
    label: 'Activities',
    icon: PartyPopper,
    items: [
      {
        label: 'Activities',
        segment: 'activities',
        icon: PartyPopper,
        anyOf: ['activities.read', 'activities.manage'],
      },
      {
        label: 'Activity reports',
        shortLabel: 'Reports',
        segment: 'activity-reports',
        icon: FileChartLine,
        anyOf: ['activities.read', 'activities.manage'],
        allOf: ['reports.read'],
      },
    ],
  },
  {
    label: 'Reception',
    icon: DoorOpen,
    items: [
      {
        label: 'Visits',
        segment: 'visits',
        icon: DoorOpen,
        anyOf: ['visitors.read', 'visitors.manage'],
      },
      {
        label: 'Visitors',
        segment: 'visitors',
        icon: UserCheck,
        anyOf: ['visitors.read', 'visitors.manage'],
      },
      { label: 'Calls', segment: 'calls', icon: Phone, anyOf: ['visitors.manage'] },
      { label: 'Deliveries', segment: 'deliveries', icon: Package, anyOf: ['visitors.manage'] },
    ],
  },
  {
    label: 'Transport',
    icon: Bus,
    items: [
      {
        label: 'Trips',
        segment: 'trips',
        icon: Bus,
        anyOf: ['transportation.read', 'transportation.request', 'transportation.manage'],
      },
      {
        label: 'Fleet',
        segment: 'fleet',
        icon: Car,
        anyOf: ['transportation.read', 'transportation.manage'],
      },
      {
        label: 'Transport reports',
        shortLabel: 'Reports',
        segment: 'transport-reports',
        icon: Route,
        anyOf: ['transportation.read', 'transportation.manage'],
        allOf: ['reports.read'],
      },
    ],
  },
  {
    label: 'Schedule',
    icon: CalendarDays,
    items: [
      {
        label: 'Calendar',
        segment: 'calendar',
        icon: CalendarDays,
        anyOf: ['shifts.read_own', 'schedule.read'],
      },
      {
        label: 'Shifts',
        segment: 'shifts',
        icon: Clock,
        anyOf: ['shifts.read_own', 'shifts.read'],
      },
      {
        label: 'Appointments',
        segment: 'appointments',
        icon: CalendarCheck,
        anyOf: ['schedule.read', 'schedule.manage', 'appointments.manage'],
      },
      {
        label: 'My work',
        segment: 'my-work',
        icon: Briefcase,
        anyOf: ['shifts.read_own'],
      },
    ],
  },
  {
    label: 'Workforce',
    icon: IdCard,
    items: [
      { label: 'Employees', segment: 'staff', icon: IdCard, anyOf: ['staff.read'] },
      {
        label: 'Attendance',
        segment: 'attendance',
        icon: Timer,
        anyOf: ['attendance.read', 'attendance.manage'],
      },
      {
        label: 'Leave requests',
        shortLabel: 'Leave',
        segment: 'leave',
        icon: Plane,
        anyOf: ['leave.approve'],
      },
      {
        label: 'Training & certifications',
        shortLabel: 'Training',
        segment: 'credentials',
        icon: GraduationCap,
        anyOf: ['training.manage', 'certifications.manage'],
      },
      {
        label: 'Payroll',
        segment: 'payroll',
        icon: Banknote,
        anyOf: ['payroll.read'],
      },
      {
        label: 'Workforce reports',
        shortLabel: 'Reports',
        segment: 'hr-reports',
        icon: FileUser,
        allOf: ['reports.read', 'staff.read'],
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
    label: 'Inventory',
    icon: Warehouse,
    items: [
      { label: 'Stock', segment: 'inventory-stock', icon: Warehouse, anyOf: ['inventory.read'] },
      {
        label: 'Item catalogue',
        shortLabel: 'Items',
        segment: 'inventory-items',
        icon: PackageSearch,
        anyOf: ['inventory.read'],
      },
      {
        label: 'Stock locations',
        shortLabel: 'Places',
        segment: 'inventory-locations',
        icon: MapPin,
        anyOf: ['inventory.read'],
      },
      {
        label: 'Stock counts',
        shortLabel: 'Counts',
        segment: 'inventory-counts',
        icon: ListChecks,
        anyOf: ['inventory.read'],
      },
      {
        label: 'Purchase requests',
        shortLabel: 'Requests',
        segment: 'purchase-requests',
        icon: ShoppingCart,
        anyOf: ['procurement.request', 'procurement.approve', 'procurement.manage'],
      },
      {
        label: 'Purchase orders',
        shortLabel: 'Orders',
        segment: 'purchase-orders',
        icon: ClipboardList,
        anyOf: ['procurement.manage', 'procurement.approve', 'inventory.manage', 'expenses.manage'],
      },
      {
        label: 'Suppliers',
        segment: 'suppliers',
        icon: Truck,
        anyOf: ['suppliers.manage', 'procurement.manage', 'procurement.approve', 'expenses.manage'],
      },
      {
        label: 'Inventory reports',
        shortLabel: 'Reports',
        segment: 'inventory-reports',
        icon: ChartColumn,
        anyOf: ['inventory.read'],
        allOf: ['reports.read'],
      },
    ],
  },
  {
    label: 'Maintenance',
    icon: Wrench,
    items: [
      {
        label: 'Maintenance requests',
        shortLabel: 'Faults',
        segment: 'maintenance-requests',
        icon: Wrench,
        anyOf: ['maintenance.request', 'maintenance.read', 'maintenance.manage'],
      },
      {
        label: 'Work orders',
        shortLabel: 'Work',
        segment: 'work-orders',
        icon: Hammer,
        anyOf: ['maintenance.read', 'maintenance.manage'],
      },
      {
        label: 'Asset register',
        shortLabel: 'Assets',
        segment: 'assets',
        icon: ScanLine,
        anyOf: ['assets.read', 'assets.manage'],
      },
      {
        label: 'Maintenance planning',
        shortLabel: 'Planning',
        segment: 'maintenance-planning',
        icon: CalendarCog,
        anyOf: ['maintenance.read', 'maintenance.manage'],
      },
      {
        label: 'Maintenance reports',
        shortLabel: 'Reports',
        segment: 'maintenance-reports',
        icon: FileChartColumn,
        anyOf: ['maintenance.read', 'maintenance.manage'],
        allOf: ['reports.read'],
      },
    ],
  },
  {
    label: 'Finance',
    icon: Wallet,
    items: [
      {
        label: 'Resident billing',
        shortLabel: 'Billing',
        segment: 'billing',
        icon: Wallet,
        anyOf: ['billing.read'],
      },
      {
        label: 'Billing plans',
        shortLabel: 'Plans',
        segment: 'billing-plans',
        icon: Tags,
        anyOf: ['billing.read'],
      },
      { label: 'Invoices', segment: 'invoices', icon: ReceiptText, anyOf: ['billing.read'] },
      {
        label: 'Payments',
        segment: 'payments',
        icon: HandCoins,
        anyOf: ['billing.read', 'payments.record'],
      },
      {
        label: 'Refunds',
        segment: 'refunds',
        icon: Undo2,
        anyOf: ['billing.read', 'payments.refund'],
      },
      {
        label: 'Accounts payable',
        shortLabel: 'Payables',
        segment: 'payables',
        icon: Receipt,
        anyOf: ['expenses.manage', 'billing.manage'],
      },
      {
        label: 'Expenses',
        segment: 'expenses',
        icon: Coins,
        anyOf: ['expenses.manage', 'billing.manage'],
      },
      {
        label: 'Ledger',
        segment: 'ledger',
        icon: Landmark,
        anyOf: ['expenses.manage', 'billing.manage'],
      },
      {
        label: 'Financial reports',
        shortLabel: 'Reports',
        segment: 'finance-reports',
        icon: ChartPie,
        anyOf: ['billing.read'],
        allOf: ['reports.read'],
      },
      {
        label: 'Payment settings',
        shortLabel: 'Settings',
        segment: 'payment-settings',
        icon: Settings2,
        anyOf: ['billing.manage', 'payments.record'],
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
      {
        label: 'Features',
        segment: 'features',
        icon: SlidersHorizontal,
        anyOf: ['facilities.manage', 'platform_settings.manage'],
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
        label: 'Role approvals',
        shortLabel: 'Approvals',
        segment: 'role-approvals',
        icon: UserCheck,
        anyOf: ['roles.assign'],
        // Privileged roles are granted and agreed by administrators only.
        notFor: ['HR_MANAGER'],
      },
      {
        label: 'Access control',
        shortLabel: 'Access',
        segment: 'access-control',
        icon: KeyRound,
        anyOf: ['access_overrides.manage'],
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
        anyOf: ['security.monitor', 'sessions.manage'],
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
      {
        label: 'Security events',
        shortLabel: 'Events',
        segment: 'security-events',
        icon: ShieldAlert,
        anyOf: ['security.monitor', 'access_reviews.manage'],
      },
      {
        label: 'Access reviews',
        shortLabel: 'Reviews',
        segment: 'access-reviews',
        icon: ShieldQuestion,
        anyOf: ['access_reviews.manage'],
      },
      {
        label: 'Backups',
        segment: 'backups',
        icon: DatabaseBackup,
        anyOf: ['backups.manage'],
      },
    ],
  },
  {
    label: 'Remote care',
    icon: Video,
    items: [
      {
        label: 'Consultations',
        shortLabel: 'Consults',
        segment: 'consultations',
        icon: Video,
        anyOf: ['telemedicine.read'],
      },
      {
        label: 'Health devices',
        shortLabel: 'Devices',
        segment: 'devices',
        icon: Watch,
        anyOf: ['devices.read'],
      },
      {
        label: 'AI drafts',
        shortLabel: 'AI',
        segment: 'ai-drafts',
        icon: Sparkles,
        anyOf: ['ai.use'],
      },
    ],
  },
  {
    label: 'Communication',
    icon: MessageSquare,
    items: [
      {
        label: 'Messages',
        segment: 'messages',
        icon: MessageSquare,
        anyOf: ['messages.use'],
      },
      {
        label: 'Announcements',
        shortLabel: 'News',
        segment: 'announcements',
        icon: Megaphone,
        anyOf: ['announcements.read', 'announcements.manage'],
      },
      {
        label: 'Work alerts',
        segment: 'alerts',
        notFor: ['SUPER_ADMIN'],
        icon: TriangleAlert,
        anyOf: [
          'daily_care.read',
          'daily_reports.read_clinical',
          'medications.administer',
          'vitals.read',
          'clinical_escalations.respond',
          'incidents.review',
          'emergencies.respond',
          'appointments.manage',
          'staff.manage',
          'inventory.manage',
          'medication_stock.manage',
          'maintenance.manage',
          'billing.manage',
          'clinical_thresholds.approve',
          'facilities.manage',
        ],
      },
      {
        label: 'Notifications',
        shortLabel: 'Alerts',
        segment: 'notifications',
        icon: Bell,
        anyOf: ['notifications.read'],
      },
    ],
  },
  {
    label: 'Family liaison',
    icon: UserRoundCheck,
    items: [
      {
        label: 'Family access',
        shortLabel: 'Access',
        segment: 'family-access',
        icon: UserRoundCheck,
        anyOf: ['family_access.manage'],
      },
      {
        label: 'Family updates',
        shortLabel: 'Updates',
        segment: 'family-updates',
        icon: Newspaper,
        anyOf: ['family_updates.write', 'family_updates.publish', 'family_access.manage'],
      },
      {
        label: 'Family requests',
        shortLabel: 'Requests',
        segment: 'family-requests',
        icon: Inbox,
        anyOf: ['family_requests.handle'],
      },
    ],
  },
  {
    label: 'Reports',
    icon: FileSearch,
    items: [
      {
        label: 'Report centre',
        shortLabel: 'Reports',
        segment: 'reports',
        icon: FileSearch,
        anyOf: ['reports.read'],
      },
    ],
  },
  {
    label: 'Settings',
    icon: UserRound,
    items: [
      {
        label: 'Support',
        segment: 'support',
        icon: LifeBuoy,
        anyOf: ['support.use', 'support.manage'],
      },
      { label: 'Help', segment: 'help', icon: CircleHelp },
      { label: 'My account', segment: 'account', icon: UserRound },
    ],
  },
];

/** Reached from the Role and location selector, not from the menu. */
export const TEST_ROLES: NavItem = {
  label: 'Roles and locations',
  segment: 'test-roles',
  icon: UserRoundCog,
  anyOf: ['platform.monitor'],
};

const allowed = (item: NavItem, permissions: readonly string[]) =>
  (!item.anyOf || item.anyOf.some((permission) => permissions.includes(permission))) &&
  (item.allOf ?? []).every((permission) => permissions.includes(permission));

export function navigationFor(permissions: readonly string[], role?: string): NavGroup[] {
  return GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) => allowed(item, permissions) && !item.notFor?.some((hidden) => hidden === role),
    ),
  })).filter((group) => group.items.length > 0);
}

export const pagesFor = (permissions: readonly string[], role?: string): NavItem[] => [
  HOME,
  ...navigationFor(permissions, role).flatMap((group) => group.items),
];

/** True on the page itself and on the detail pages below it. */
export const isWithin = (pathname: string, target: string, segment: string) =>
  pathname === target ||
  (!!segment &&
    pathname.startsWith(`${target}/`) &&
    // Registration has its own entry, so it does not also light up the directory.
    !(segment === 'residents' && pathname === `${target}/register`));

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

/** What each role reaches for most on a phone, after Home. */
const PRIMARY: Record<Role, readonly string[]> = {
  SUPER_ADMIN: ['organizations', 'users', 'reports'],
  ADMIN: ['residents', 'users', 'reports'],
  CARE_MANAGER: ['residents', 'care-plans', 'tasks'],
  CAREGIVER: ['daily-care', 'residents', 'tasks'],
  NURSE: ['residents', 'medication-schedule', 'vitals'],
  DOCTOR: ['residents', 'records', 'appointments'],
  HR_MANAGER: ['staff', 'attendance', 'leave'],
  GUEST: ['family', 'messages', 'requests'],
  FACILITY_MANAGER: ['residents', 'rooms', 'work-orders'],
  BRANCH_MANAGER: ['residents', 'visits', 'reports'],
  FINANCE_OFFICER: ['billing', 'invoices', 'payments'],
  PHARMACIST: ['prescriptions', 'dispensing', 'medication-stock'],
  PHYSIOTHERAPIST: ['residents', 'therapy-sessions', 'calendar'],
  NUTRITIONIST: ['residents', 'diets', 'menus'],
  KITCHEN_MANAGER: ['meals', 'menus', 'kitchen-stock'],
  ACTIVITIES_COORDINATOR: ['residents', 'activities', 'calendar'],
  INVENTORY_OFFICER: ['inventory-stock', 'purchase-requests', 'purchase-orders'],
  MAINTENANCE_OFFICER: ['work-orders', 'maintenance-requests', 'assets'],
  RECEPTIONIST: ['visits', 'residents', 'calls'],
  TRANSPORTATION_COORDINATOR: ['trips', 'fleet', 'calendar'],
};

/**
 * Up to four destinations for the phone's bottom bar, home first; the rest sit under “More”.
 * A destination the permissions do not allow is replaced by the next page that they do.
 */
export function bottomNavigation(role: string, permissions: readonly string[]): NavItem[] {
  const pages = pagesFor(permissions, role);
  const preferred = (isRole(role) ? PRIMARY[role] : []).flatMap(
    (segment) => pages.find((page) => page.segment === segment) ?? [],
  );
  return [...new Set([HOME, ...preferred, ...pages])].slice(0, 4);
}
