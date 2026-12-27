import type { Named } from './residents.js';

export type EmploymentStatus = 'ONBOARDING' | 'ACTIVE' | 'SUSPENDED' | 'OFFBOARDING' | 'OFFBOARDED';

export interface HrOptions {
  facilities: (Named & { branches: Named[]; departments: Named[] })[];
  /** Accounts that can still be given an employee record. */
  accounts: (Named & { email: string })[];
}

export interface EmployeeSummary {
  id: string;
  number: string;
  user: Named;
  email: string;
  jobTitle: string;
  category: string;
  status: EmploymentStatus;
  facility: Named;
  branch: Named | null;
  department: Named | null;
}

/** Fields below the summary are present only for people who manage employment records. */
export interface EmployeeDetail extends EmployeeSummary {
  hasPhoto: boolean;
  /** Changes only when the stored picture does, so it can address it. */
  photoVersion: string | null;
  startedOn: string;
  endedOn: string | null;
  roles: string[];
  private: {
    probationEndsOn: string | null;
    probationConfirmedOn: string | null;
    history: {
      id: string;
      kind: string;
      effectiveOn: string;
      detail: string;
      recordedBy: string;
    }[];
    nationalId: string | null;
    phone: string | null;
    address: string | null;
    separationType: string | null;
    emergencyContactName: string | null;
    emergencyContactPhone: string | null;
    endReason: string | null;
    contracts: {
      id: string;
      category: string;
      startsOn: string;
      endsOn: string | null;
      hoursPerWeek: number | null;
      reference: string | null;
      notes: string | null;
      recordedBy: string;
    }[];
    checklist: {
      id: string;
      phase: 'ONBOARDING' | 'OFFBOARDING';
      label: string;
      done: { by: string; at: string } | null;
    }[];
  } | null;
  version: number;
}

export interface CredentialEntry {
  id: string;
  employee: Named;
  kind: 'QUALIFICATION' | 'CERTIFICATION' | 'TRAINING' | 'COMPETENCY' | 'REGISTRATION';
  name: string;
  issuer: string | null;
  reference: string | null;
  status: 'PLANNED' | 'COMPLETED' | 'REVOKED';
  completedOn: string | null;
  expiresOn: string | null;
  expiry: 'NONE' | 'OK' | 'EXPIRING' | 'EXPIRED';
  documentId: string | null;
  note: string | null;
  /** Who checked the record against its evidence, and when. */
  verified: { by: string; at: string } | null;
  version: number;
}

export interface EmployeeDocumentEntry {
  id: string;
  category: string;
  title: string;
  fileName: string;
  sizeBytes: number;
  uploadedBy: string;
  createdAt: string;
  archivedReason: string | null;
}

export interface PerformanceReviewEntry {
  id: string;
  employee: Named;
  periodFrom: string;
  periodTo: string;
  rating: number;
  strengths: string;
  goals: string;
  status: 'DRAFT' | 'SHARED' | 'ACKNOWLEDGED';
  reviewer: string;
  sharedAt: string | null;
  employeeComment: string | null;
  acknowledgedAt: string | null;
  version: number;
}

export interface AttendanceRecord {
  id: string;
  employee: Named;
  workDate: string;
  clockIn: string;
  clockOut: string | null;
  hours: number | null;
  source: 'SELF' | 'MANUAL';
  note: string | null;
  voided: boolean;
  corrected: boolean;
  approved: { by: string; at: string } | null;
}

/** One person's month, compared with the shifts they were rostered for. */
export interface AttendanceMonth {
  id: string;
  employee: Named;
  daysWorked: number;
  hours: number;
  unapproved: number;
  rosteredShifts: number;
  lateArrivals: number;
  lateMinutes: number;
  earlyDepartures: number;
  earlyMinutes: number;
  absences: number;
  /** Time worked before or after a rostered shift it overlaps. */
  overtimeMinutes: number;
}

export interface TrainingRequirementEntry {
  id: string;
  kind: CredentialEntry['kind'];
  name: string;
  jobTitle: string | null;
}

export interface ComplianceEntry {
  id: string;
  employee: Named;
  jobTitle: string;
  gaps: { requirementId: string; name: string; state: 'MISSING' | 'EXPIRED' | 'UNVERIFIED' }[];
}

export interface LeaveEntry {
  id: string;
  employee: Named;
  type: string;
  startsOn: string;
  endsOn: string;
  days: number;
  reason: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  decision: { by: string; at: string; note: string | null } | null;
  /** Scheduled shifts of this person that fall inside the dates. */
  rosteredShifts: number;
  documentId: string | null;
  mine: boolean;
  version: number;
}

export interface LeaveTypeEntry {
  code: string;
  builtIn: boolean;
  defaultDays: number | null;
  categories: string[];
  paid: boolean;
  active: boolean;
}

export interface LeaveBalanceEntry {
  type: string;
  year: number;
  entitled: number | null;
  approved: number;
  pending: number;
  remaining: number | null;
}

export interface MyWork {
  /** Null when no employee record exists for the signed-in account. */
  employee: { id: string; number: string; jobTitle: string; status: EmploymentStatus } | null;
  openEntry: { id: string; clockIn: string } | null;
  recentAttendance: AttendanceRecord[];
  balances: LeaveBalanceEntry[];
  leave: LeaveEntry[];
  reviews: PerformanceReviewEntry[];
  credentials: CredentialEntry[];
}

export interface HrSummary {
  employees: {
    total: number;
    active: number;
    onboarding: number;
    offboarding: number;
    probationDue: number;
  } | null;
  today: { clockedIn: number; onLeave: number; rostered: number } | null;
  pendingLeave: number | null;
  credentials: { expiring: number; expired: number } | null;
  payroll: { draft: number; awaitingApproval: number; awaitingPayment: number } | null;
}

export interface HrReport {
  from: string;
  to: string;
  headcount: { category: string; count: number }[];
  departments: { name: string; count: number }[];
  attendance: { entries: number; hours: number; open: number };
  leave: { type: string; days: number }[];
}

export interface SalaryEntry {
  id: string;
  effectiveFrom: string;
  payType: 'MONTHLY' | 'HOURLY';
  currency: string;
  basicAmount: string;
  overtimeRate: string;
  components: { label: string; kind: 'ALLOWANCE' | 'DEDUCTION'; amount: string }[];
  note: string | null;
  recordedBy: string;
}

export interface PayrollRuleEntry {
  id: string;
  name: string;
  kind: string;
  method: 'PERCENT' | 'BRACKETS' | 'FIXED';
  base: 'BASIC' | 'GROSS';
  rate: string | null;
  amount: string | null;
  brackets: { upTo: string | null; rate: string }[] | null;
  effectiveFrom: string;
  basis: string;
  status: 'PROPOSED' | 'APPROVED' | 'RETIRED';
  proposedBy: string;
  approvedBy: string | null;
  mine: boolean;
}

/** Amounts are decimal strings, never binary floating point. */
export interface PayStep {
  label: string;
  kind: 'EARNING' | 'DEDUCTION' | 'EMPLOYER';
  amount: string;
  detail: string;
}

export interface PayrollLineEntry {
  id: string;
  employee: Named;
  number: string;
  hours: string;
  overtimeHours: string;
  adjustments: { label: string; kind: 'EARNING' | 'DEDUCTION'; amount: string; reason: string }[];
  gross: string;
  deductions: string;
  employerContributions: string;
  net: string;
  steps: PayStep[];
  warnings: string[];
}

export interface PayrollRunSummary {
  id: string;
  label: string;
  periodFrom: string;
  periodTo: string;
  currency: string;
  status: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'PAID' | 'CANCELLED';
  employees: number;
  gross: string;
  net: string;
  preparedBy: string;
}

export interface PayrollRunDetail extends PayrollRunSummary {
  deductions: string;
  employerContributions: string;
  note: string | null;
  submittedAt: string | null;
  approved: { by: string; at: string } | null;
  paid: { by: string; at: string; reference: string } | null;
  lines: PayrollLineEntry[];
  /** Active employees without pay details for this currency, who are therefore left out. */
  missing: Named[];
  can: {
    edit: boolean;
    submit: boolean;
    approve: boolean;
    pay: boolean;
    cancel: boolean;
  };
  version: number;
}

export interface Payslip {
  id: string;
  organization: string;
  employee: Named;
  number: string;
  jobTitle: string;
  run: { label: string; periodFrom: string; periodTo: string; currency: string };
  status: 'APPROVED' | 'PAID';
  paidAt: string | null;
  gross: string;
  deductions: string;
  employerContributions: string;
  net: string;
  steps: PayStep[];
}

export type PayslipSummary = Pick<Payslip, 'id' | 'run' | 'status' | 'net'>;
