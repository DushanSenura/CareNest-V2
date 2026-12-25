/** Shapes returned by the care endpoints. Dates are `YYYY-MM-DD` unless timestamps. */
import type { AllergyWarning } from './clinical.js';
import type { Named, ResidentStatus } from './residents.js';

export type SupportLevel = 'INDEPENDENT' | 'SOME_HELP' | 'FULL_HELP';
export type CarePlanStatus = 'DRAFT' | 'PENDING_REVIEW' | 'ACTIVE' | 'SUPERSEDED' | 'COMPLETED';
export type CareCategory =
  | 'HYGIENE'
  | 'BATHING_GROOMING'
  | 'TOILETING'
  | 'MOBILITY'
  | 'MEALS'
  | 'HYDRATION'
  | 'SLEEP'
  | 'WELLBEING'
  | 'ACTIVITY'
  | 'OTHER';
export type CarePriority = 'ROUTINE' | 'IMPORTANT' | 'CRITICAL';
export type CareOutcome = 'DONE' | 'PARTLY_DONE' | 'REFUSED' | 'NOT_DONE';
export type ProgressRating = 'ON_TRACK' | 'AT_RISK' | 'NOT_PROGRESSING' | 'ACHIEVED';
export type TaskStatus = 'OPEN' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';
export type ShiftPeriod = 'MORNING' | 'AFTERNOON' | 'NIGHT';

export interface CareResident {
  id: string;
  name: string;
  reference: string;
  status: ResidentStatus;
  facilityId: string;
  hasOpenPlan: boolean;
}

export interface AssessmentEntry {
  id: string;
  kind: 'INITIAL' | 'PERIODIC' | 'CHANGE_IN_CONDITION';
  assessedOn: string;
  mobility: SupportLevel;
  personalCare: SupportLevel;
  continence: SupportLevel;
  eating: SupportLevel;
  summary: string;
  recommendations: string | null;
  nextDueOn: string | null;
  assessedBy: string;
}

export interface CareActivityDetail {
  id: string;
  category: CareCategory;
  title: string;
  instructions: string | null;
  priority: CarePriority;
  times: string[];
  weekdays: number[];
}

export interface CarePlanSummary {
  id: string;
  resident: Named;
  title: string;
  status: CarePlanStatus;
  revision: number;
  startsOn: string;
  reviewOn: string;
  /** The plan is in force and its review date has passed. */
  reviewOverdue: boolean;
}

export interface CarePlanDetail extends CarePlanSummary {
  instructions: string | null;
  preferences: string | null;
  activatedOn: string | null;
  endedOn: string | null;
  returnNote: string | null;
  createdBy: string;
  approvedBy: string | null;
  approvedAt: string | null;
  version: number;
  today: string;
  goals: {
    id: string;
    description: string;
    targetOn: string | null;
    progress: { id: string; rating: ProgressRating; note: string; by: string; at: string }[];
  }[];
  activities: CareActivityDetail[];
  reviews: {
    id: string;
    outcome: 'CONTINUE' | 'REVISE' | 'COMPLETE';
    notes: string;
    nextReviewOn: string | null;
    by: string;
    at: string;
  }[];
  /** Every plan of this resident, newest first. */
  history: { id: string; revision: number; title: string; status: CarePlanStatus }[];
}

export interface CareTemplateDetail {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
  version: number;
  activities: CareActivityDetail[];
}

export interface CareRecordEntry {
  id: string;
  resident: Named;
  careDate: string;
  dueTime: string | null;
  category: CareCategory;
  title: string;
  outcome: CareOutcome;
  note: string | null;
  amount: number | null;
  followUp: string | null;
  recordedBy: string;
  recordedAt: string;
  /** True when this entry replaces an earlier one. */
  correction: boolean;
  /** Earlier versions, newest first. */
  earlier: { outcome: CareOutcome; note: string | null; recordedBy: string; recordedAt: string }[];
}

export type SlotState = 'DUE' | 'OVERDUE' | 'UPCOMING' | CareOutcome;

export interface ChecklistSlot {
  activityId: string;
  dueTime: string;
  category: CareCategory;
  title: string;
  instructions: string | null;
  priority: CarePriority;
  state: SlotState;
  record: CareRecordEntry | null;
}

export interface Checklist {
  date: string;
  today: string;
  /** Whether entries may be made for this date by the caller. */
  open: boolean;
  residents: {
    resident: Named;
    /** Null when the caller's role may not read allergies. */
    allergies: AllergyWarning | null;
    /** Away from the facility on this date, so nothing is expected. */
    away: boolean;
    instructions: string | null;
    preferences: string | null;
    slots: ChecklistSlot[];
    unscheduled: CareRecordEntry[];
  }[];
}

export interface ObservationEntry {
  id: string;
  category: string;
  note: string;
  concern: boolean;
  recordedBy: string;
  createdAt: string;
}

export interface CareTaskSummary {
  id: string;
  facility: Named;
  resident: Named | null;
  title: string;
  description: string | null;
  priority: CarePriority;
  dueOn: string;
  dueTime: string | null;
  recurrence: 'NONE' | 'DAILY' | 'WEEKLY';
  assignee: Named | null;
  department: Named | null;
  status: TaskStatus;
  overdue: boolean;
  outcomeNote: string | null;
  completedBy: string | null;
  category: string;
  requiresVerification: boolean;
  /** Finished, and waiting for someone else to check it. */
  awaitingVerification: boolean;
  verifiedBy: string | null;
  escalated: boolean;
  /** Tasks that have to be finished first and are not. */
  blockedBy: number;
  version: number;
}

export interface HandoverEntry {
  id: string;
  facility: Named;
  shiftDate: string;
  period: ShiftPeriod;
  summary: string;
  createdBy: string;
  createdAt: string;
  items: { id: string; resident: Named; note: string; attention: boolean }[];
  acknowledgedBy: string[];
  acknowledged: boolean;
}

/** Counts for the home page. A figure is null when the role may not see it. */
export interface CareSummary {
  plans: {
    active: number;
    awaitingApproval: number;
    reviewsDue: number;
    residentsWithoutPlan: number;
    assessmentsDue: number | null;
  } | null;
  today: {
    scheduled: number;
    recorded: number;
    overdue: number;
    concerns: number;
  } | null;
  tasks: { open: number; overdue: number; mine: number } | null;
  handoversToRead: number | null;
}

export interface CareReport {
  from: string;
  to: string;
  totals: CareReportRow;
  byCategory: (CareReportRow & { category: CareCategory })[];
  byResident: (CareReportRow & { resident: Named })[];
  /** Scheduled care that was not completed, with the reason given. */
  exceptions: {
    resident: Named;
    careDate: string;
    title: string;
    outcome: CareOutcome;
    note: string | null;
  }[];
}

/** `scheduled` counts past slots; `unrecorded` are those with no entry at all. */
export interface CareReportRow {
  scheduled: number;
  done: number;
  partly: number;
  refused: number;
  notDone: number;
  unrecorded: number;
}
