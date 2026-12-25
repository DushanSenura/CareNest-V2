/** Care rounds: what each scheduled round of a resident's day holds, and where it stands. */
import type { AllergyWarning } from './clinical.js';

export interface RoundItem {
  /** The catalogue activity, or `plan:<activity id>:<time>` for a care plan activity. */
  key: string;
  kind: 'ACTIVITY' | 'CARE_PLAN';
  title: string;
  /** The calendar day a care plan activity belongs to; a night round spans two. */
  date?: string;
  /** A care plan activity's care category, which decides what its record asks for. */
  category?: string;
  icon: string;
  time: string;
  /** Counted towards the round's progress. */
  required: boolean;
  /** Why it is here: the facility's routine, the support plan, a schedule or the care plan. */
  source: string;
  state: string;
  /** The assistance the support plan asks for. */
  planned: string | null;
  /** The service the support plan asks for. */
  service: string | null;
  /** The instruction to read before doing it. */
  instruction: string | null;
  clinical: boolean;
  repeatable: boolean;
  /** How many records there are for it in this round. */
  records: number;
  lastRecordedAt: string | null;
  by: string | null;
  /** What was recorded, in words. */
  detail: string | null;
  /** Set for care plan activities, which are saved as care records. */
  activityId: string | null;
}

export interface RoundProgress {
  applicable: number;
  completed: number;
  pending: number;
  overdue: number;
  missed: number;
  declined: number;
  requiresReview: number;
  percent: number | null;
}

export interface RoundRecordEntry {
  id: string;
  activity: string;
  title: string;
  status: string;
  assistance: string | null;
  service: string | null;
  detail: string | null;
  note: string | null;
  time: string;
  by: string;
  recordedAt: string;
}

export interface RoundSummary {
  round: string;
  title: string;
  from: string;
  to: string;
  progress: RoundProgress;
}

export interface RoundView {
  residentId: string;
  /** The day the round began. */
  date: string;
  /** Today in the facility. */
  today: string;
  timezone: string;
  round: string;
  periods: { round: string; title: string; from: string; to: string }[];
  /** The round the facility's clock is in now. */
  current: { round: string; date: string };
  resident: {
    name: string;
    reference: string;
    room: string | null;
    allergies: AllergyWarning | null;
    dietaryRequirements: string | null;
    mobilityNeeds: string | null;
  };
  items: RoundItem[];
  progress: RoundProgress;
  /** Every round of the day, for the round switcher. */
  rounds: RoundSummary[];
  /** Activities of this round that are not scheduled but may always be recorded. */
  unscheduled: { key: string; title: string; icon: string; clinical: boolean }[];
  records: RoundRecordEntry[];
  warnings: string[];
  /** Whether the day can still be written to. */
  open: boolean;
  may: { write: boolean; clinical: boolean };
}

/** One thing done in a care round, as the daily report keeps it. */
export interface ReportRoundRecord {
  id: string;
  round: string;
  roundTitle: string;
  activity: string;
  title: string;
  status: string;
  assistance: string | null;
  service: string | null;
  /** What the support plan asked for when it was recorded. */
  planned: string | null;
  detail: string | null;
  note: string | null;
  /** The facility's clock on the report's day. */
  time: string;
  /** The moment it happened. */
  at: string;
  by: string;
  byId: string;
  role: string;
  /** Fluid it adds to the day's total. Absent in reports finalized before it was counted. */
  fluidMl?: number | null;
  /** Recorded by a nurse or doctor; shown only to those who may read clinical detail. */
  clinical: boolean;
}
