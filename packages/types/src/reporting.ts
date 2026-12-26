import type { Named } from './residents.js';

export interface ReportDefinition {
  key: string;
  title: string;
  group: string;
  description: string;
  /** Whether it can be narrowed to one branch. */
  byBranch: boolean;
}

export interface ReportCatalogue {
  reports: ReportDefinition[];
  facilities: Named[];
  branches: (Named & { facilityId: string })[];
  mayExport: boolean;
}

export interface ReportColumn {
  key: string;
  label: string;
  /** Numeric columns can be charted. */
  numeric?: boolean;
}

export interface ReportResult {
  key: string;
  title: string;
  from: string;
  to: string;
  columns: ReportColumn[];
  rows: Record<string, string | number>[];
  /** What the figures leave out or assume. */
  note: string | null;
}

export interface ReportFile {
  fileName: string;
  mimeType: string;
  /** Base64. */
  content: string;
  rows: number;
}

export interface SavedReportEntry {
  id: string;
  name: string;
  reportKey: string;
  title: string;
  days: number;
  format: string;
  schedule: string;
  active: boolean;
  nextRunAt: string | null;
  /** False when the role it was saved with can no longer run it. */
  runnable: boolean;
  runs: {
    id: string;
    status: string;
    ranAt: string;
    rows: number | null;
    fileName: string | null;
    error: string | null;
  }[];
  version: number;
}

export interface AccessReviewEntry {
  id: string;
  title: string;
  dueOn: string;
  status: 'OPEN' | 'COMPLETED';
  createdBy: string;
  createdAt: string;
  total: number;
  pending: number;
  revoked: number;
}

export interface AccessReviewDetail extends AccessReviewEntry {
  items: {
    id: string;
    userId: string;
    name: string;
    email: string;
    role: string;
    place: string;
    lastLoginAt: string | null;
    decision: 'PENDING' | 'KEEP' | 'REVOKE';
    note: string | null;
    decidedBy: string | null;
    own: boolean;
  }[];
}

export interface SecurityOverview {
  last24Hours: {
    failedSignIns: number;
    lockouts: number;
    deniedRequests: number;
    exports: number;
  };
  /** Events nobody has reviewed yet, of any age. */
  open: number;
}

export interface SecurityEventEntry {
  id: string;
  occurredAt: string;
  actor: string | null;
  category: string;
  action: string;
  outcome: string;
  severity: string;
  ipAddress: string | null;
  acknowledged: { by: string; at: string; note: string } | null;
}

export interface BackupOverview {
  /** Hours since the last successful backup, or null when there is none. */
  ageHours: number | null;
  verifiedAgeDays: number | null;
  jobs: {
    id: string;
    status: string;
    fileName: string;
    sizeBytes: number | null;
    sha256: string | null;
    startedAt: string;
    finishedAt: string | null;
    verifiedAt: string | null;
    verifyResult: string | null;
    error: string | null;
  }[];
}

export interface TrendSeries {
  key: string;
  title: string;
  /** The report that breaks the figures down, when the reader may run reports. */
  report: string | null;
  points: { month: string; value: number }[];
}
