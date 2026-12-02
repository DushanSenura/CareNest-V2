import type { MorningSnapshot } from './morning.js';
import type { AllergyWarning } from './clinical.js';
import type { Named } from './residents.js';
import type { ReportRoundRecord } from './rounds.js';

export type DailyCheckState =
  | 'PENDING'
  | 'OVERDUE'
  | 'COMPLETED'
  | 'MISSED'
  | 'DECLINED'
  | 'NOT_APPLICABLE'
  | 'REQUIRES_REVIEW';

export interface DailyEntryView {
  id: string;
  category: string;
  shift: string;
  time: string;
  data: Record<string, unknown>;
  note: string | null;
  followUp: string | null;
  reviewReason: string | null;
  by: string;
  byId: string;
  role: string;
  recordedAt: string;
  correctsId: string | null;
  /** True once a later entry has replaced it. */
  replaced: boolean;
  amendment: boolean;
  /** What the plan asked for when a morning activity was recorded. */
  scheduledTime?: string | null;
  requiredAssistance?: string | null;
  supportPlanNumber?: number | null;
}

/** A fact held by another module and shown in the report. */
export interface DailySourceItem {
  id: string;
  kind: string;
  category: string;
  time: string | null;
  shift: string | null;
  title: string;
  detail: string | null;
  by: string | null;
  byId: string | null;
  /** A further permission needed to read it, if any. */
  requires: string | null;
  /** Shows that care of this category was given. */
  evidence: boolean;
  fluidMl: number | null;
  /** Why it deserves attention. */
  alert: string | null;
}

export interface DailyAlert {
  category: string;
  text: string;
}

export interface DailyCheckView {
  key: string;
  category: string;
  title: string;
  time: string;
  shift: string;
  state: DailyCheckState;
  reason: string | null;
}

export interface DailyProgress {
  applicable: number;
  completed: number;
  pending: number;
  overdue: number;
  missed: number;
  declined: number;
  requiresReview: number;
  notApplicable: number;
  /** Completed applicable checks. Null when nothing was expected. */
  percent: number | null;
}

export interface DailyHydration {
  totalMl: number;
  targetMl: number | null;
  percent: number | null;
  byShift: Record<string, number>;
}

/** What a report holds. A finalized revision keeps exactly this. */
export interface DailyContent {
  resident: { name: string; reference: string; age: number; room: string | null };
  careTeam: string[];
  entries: DailyEntryView[];
  sources: DailySourceItem[];
  checks: DailyCheckView[];
  progress: DailyProgress;
  hydration: DailyHydration;
  contributors: { name: string; role: string; count: number }[];
  alerts: DailyAlert[];
  /** The Morning Session. Absent from revisions saved before it existed. */
  morning?: MorningSnapshot;
  /** What was done in the care rounds on the day. Absent from revisions saved before they existed. */
  rounds?: ReportRoundRecord[];
}

export interface DailyReportDetail {
  id: string;
  reference: string;
  residentId: string;
  date: string;
  timezone: string;
  status: 'DRAFT' | 'FINALIZED' | 'AMENDED';
  /** True once the day has ended, whether or not finalization has run yet. */
  locked: boolean;
  editableUntil: string;
  lastSavedAt: string;
  finalizedAt: string | null;
  revision: number;
  version: number;
  review: { status: string; by: string | null; note: string | null };
  organization: string;
  facility: string;
  branch: string | null;
  content: DailyContent;
  /** The caller's own unrecorded forms. */
  drafts: { category: string; value: Record<string, unknown>; savedAt: string }[];
  /** The resident’s current care details, as far as the caller may read them. */
  profile: {
    careRequirements: string | null;
    mobilityNeeds: string | null;
    dietaryRequirements: string | null;
    /** Null when the caller may not read allergies. */
    allergies: AllergyWarning | null;
  };
  /** Categories the caller may see. */
  visible: string[];
  may: {
    add: string[];
    mark: boolean;
    review: boolean;
    amend: boolean;
    requestCorrection: boolean;
    export: boolean;
    schedule: boolean;
  };
  revisions: { number: number; type: string; at: string; by: string }[];
  amendments: {
    id: string;
    revision: number;
    reason: string;
    by: string;
    role: string;
    at: string;
    changes: { category: string; before: string[]; after: string[] }[];
  }[];
  requests: CorrectionRequestEntry[];
}

export interface DailyBoardRow {
  /** The resident's ID, so that rows without a report can be listed. */
  id: string;
  resident: Named;
  reference: string;
  facility: string;
  branch: string | null;
  room: string | null;
  building: string | null;
  floor: string | null;
  /** The latest entry recorded for the day, and by whom. */
  lastActivity: { at: string; by: string } | null;
  age: number;
  report: {
    id: string;
    status: string;
    locked: boolean;
    reviewStatus: string;
    percent: number | null;
    missed: number | null;
    contributors: number;
    lastSavedAt: string;
    amendments: number;
    /** Checks of a draft still waiting for someone. Null once the day has ended. */
    outstanding: { pending: number; overdue: number; requiresReview: number } | null;
  } | null;
}

export interface DailyBoard {
  date: string;
  /** Whether a report can still be started for this date. */
  mayCreate: boolean;
  /** The whole day within the caller’s reach, whatever the list is filtered to. */
  counts: { residents: number; created: number; drafts: number; notStarted: number };
  /** Buildings and floors of the caller's reach, to filter the directory by. */
  buildings: { id: string; name: string; floors: { id: string; name: string }[] }[];
  rows: DailyBoardRow[];
  total: number;
  page: number;
  pageSize: number;
}

export interface DailyStatistics {
  days: {
    date: string;
    residents: number;
    created: number;
    missing: number;
    draft: number;
    finalized: number;
    amended: number;
    incomplete: number;
    needingReview: number;
  }[];
  byFacility: { facility: string; residents: number; created: number }[];
  contributors: { name: string; entries: number }[];
}

export interface DailyScheduleEntry {
  id: string;
  category: string;
  title: string;
  time: string;
  weekdays: number[];
  from: string;
  until: string | null;
}

export interface CorrectionRequestEntry {
  id: string;
  reportId: string;
  resident: string;
  date: string;
  category: string;
  reason: string;
  correction: string;
  status: 'OPEN' | 'APPROVED' | 'REJECTED';
  by: string;
  at: string;
  resolution: string | null;
}

export interface AccessGrantEntry {
  id: string;
  organization: string;
  resident: string;
  requestedBy: string;
  reason: string;
  status: string;
  requestedAt: string;
  decidedBy: string | null;
  expiresAt: string | null;
  active: boolean;
  /** Whether the caller may approve or deny it. */
  mayDecide: boolean;
}

export interface DailyJobs {
  waiting: number;
  failed: number;
  /** Drafts past their deadline that are not yet finalized. */
  overdueDrafts: number;
  lastFinalizedAt: string | null;
  failures: { id: string; reason: string }[];
}

/** One report in a list across days: a saved report, or a draft still being written. */
export interface ReportListRow {
  id: string;
  reference: string;
  date: string;
  resident: Named;
  residentReference: string;
  facility: string;
  status: 'DRAFT' | 'FINALIZED' | 'AMENDED';
  /** True once the day has ended, whether or not it has been saved yet. */
  locked: boolean;
  /** A draft whose day has ended and which waits to be saved. */
  awaitingSave: boolean;
  reviewStatus: string;
  percent: number | null;
  missed: number | null;
  /** Checks of a draft still waiting for someone. Null for a saved report. */
  outstanding: { pending: number; overdue: number; requiresReview: number } | null;
  entries: number;
  contributors: number;
  amendments: number;
  revision: number;
  startedBy: string;
  reviewedBy: string | null;
  lastSavedAt: string;
  savedAt: string | null;
  editableUntil: string;
}
