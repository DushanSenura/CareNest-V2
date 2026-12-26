/** Shapes returned by platform administration endpoints. Dates are ISO strings. */

export interface MonthlyCount {
  /** `YYYY-MM`. */
  month: string;
  organizations: number;
  accounts: number;
}

export interface PlatformOverview {
  organizations: { total: number; active: number };
  facilities: { total: number; capacity: number };
  branches: number;
  accounts: { total: number; active: number; staff: number; locked: number };
  roles: { role: string; accounts: number }[];
  growth: MonthlyCount[];
  subscriptions: { plan: string; organizations: number }[];
  subscriptionSummary: SubscriptionOverviewCounts;
  security: { denied24h: number; critical24h: number; activeSessions: number };
  recentActivity: AuditEntry[];
}

/** `unknown` means the check itself could not be made. */
export type ServiceState = 'up' | 'down' | 'unknown';

/** Counts of current subscription records. `expiring` ends within 30 days or is already past. */
export interface SubscriptionOverviewCounts {
  activePlans: number;
  active: number;
  trial: number;
  expiring: number;
  organizationsWithoutPlan: number;
}

export interface QueueSummary {
  name: string;
  waiting: number;
  active: number;
  delayed: number;
  failed: number;
}

/** Deliberately without job data or error text, which can contain addresses and links. */
export interface FailedJob {
  queue: string;
  id: string;
  name: string;
  attempts: number;
  failedAt: string | null;
}

export interface PlatformHealth {
  checkedAt: string;
  version: string;
  uptimeSeconds: number;
  services: { name: string; state: ServiceState }[];
  databaseBytes: number | null;
  queues: QueueSummary[];
  failedJobs: FailedJob[];
}

export type IntegrationState = 'OPERATIONAL' | 'UNREACHABLE' | 'NOT_AVAILABLE';

export interface IntegrationStatus {
  key: string;
  name: string;
  category: string;
  state: IntegrationState;
  detail: string;
  testable: boolean;
}

export interface PlatformSetting {
  key: string;
  enabled: boolean;
  message: string;
  version: number;
  updatedAt: string | null;
}

export interface PlatformNotice {
  announcement: string | null;
  maintenance: string | null;
}

export interface AuditEntry {
  id: string;
  sequence: string;
  occurredAt: string;
  actor: { id: string; name: string; email: string } | null;
  actorRole: string | null;
  category: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  outcome: 'SUCCESS' | 'FAILURE' | 'DENIED';
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  requestId: string | null;
  ipAddress: string | null;
  metadata: Record<string, unknown>;
}

export interface AuditExport {
  filename: string;
  csv: string;
  rows: number;
  truncated: boolean;
}

export interface ChainVerification {
  checked: number;
  brokenAt: string | null;
}

export interface ActiveSession {
  id: string;
  current: boolean;
  user: { id: string; name: string; email: string };
  role: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  lastActivityAt: string;
}

export interface PlanSummary {
  id: string;
  code: string;
  name: string;
  description: string | null;
  maxFacilities: number | null;
  maxUsers: number | null;
  maxResidents: number | null;
  maxStorageGb: number | null;
  monthlyPrice: string;
  currency: string;
  active: boolean;
  version: number;
  subscribers: number;
}

export interface SubscriptionRecord {
  id: string;
  plan: { id: string; name: string };
  status: 'TRIAL' | 'ACTIVE' | 'CANCELLED';
  startsOn: string;
  endsOn: string | null;
  createdAt: string;
  supersededAt: string | null;
}

export interface OrganizationSubscriptionSummary {
  /** The organization's ID, so rows can be keyed. */
  id: string;
  name: string;
  current: SubscriptionRecord | null;
  /** Past its end date, with the grace period still running or over. */
  expiry: 'NONE' | 'GRACE' | 'LAPSED';
  usage: { facilities: number; users: number; residents: number };
  limits: { facilities: number | null; users: number | null; residents: number | null };
}

export interface OrganizationSubscriptionDetail extends OrganizationSubscriptionSummary {
  history: SubscriptionRecord[];
  invoices: PlatformInvoiceEntry[];
  graceDays: number;
}

export interface PlatformInvoiceEntry {
  id: string;
  number: string;
  plan: string;
  periodStart: string;
  periodEnd: string;
  amount: string;
  paid: string;
  currency: string;
  state: 'ISSUED' | 'OVERDUE' | 'PAID' | 'VOID';
  dueOn: string;
  payments: {
    id: string;
    amount: string;
    method: string;
    reference: string | null;
    receivedOn: string;
    reversedReason: string | null;
  }[];
}
