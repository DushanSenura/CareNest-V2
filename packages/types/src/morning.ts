/** The Morning Session of the daily report. */
import type { AllergyWarning } from './clinical.js';
import type { DailyEntryView } from './daily-reports.js';

export type MorningItemKind =
  'ACTIVITY' | 'BREAKFAST' | 'SNACK' | 'BOWEL' | 'CARE_PLAN' | 'HEALTH' | 'MEDICATION' | 'THERAPY';

export interface MorningItem {
  key: string;
  section: string;
  kind: MorningItemKind;
  title: string;
  /** Counted towards completion. */
  required: boolean;
  /** The scheduled time, where there is one. */
  time: string | null;
  state: string;
  /** The assistance the support plan asks for. */
  planned: string | null;
  /** The instruction to read before doing it. */
  instruction: string | null;
  /** What the record behind the item says. */
  detail: string | null;
  by: string | null;
  recordedAt: string | null;
  /** Set for care plan activities, which are saved as care records. */
  activityId: string | null;
}

export interface MorningProgress {
  applicable: number;
  completed: number;
  pending: number;
  overdue: number;
  declined: number;
  missed: number;
  requiresReview: number;
  /** Null when nothing is required. */
  percent: number | null;
}

export interface MorningSnapshot {
  window: { from: string; to: string };
  items: MorningItem[];
  progress: MorningProgress;
}

export interface MorningResidentRow {
  id: string;
  name: string;
  reference: string;
  room: string | null;
}

export interface MorningScheduleEntry {
  id: string;
  itemKey: string;
  title: string;
  scope: 'RESIDENT' | 'FACILITY';
  enabled: boolean;
  required: boolean;
  time: string;
  weekdays: number[];
  reason: string;
  from: string;
  by: string;
}

export interface MorningMedication {
  id: string;
  name: string;
  dose: string;
  time: string;
  route: string;
  instructions: string | null;
  group: 'BEFORE_BREAKFAST' | 'WITH_BREAKFAST' | 'AFTER_BREAKFAST' | 'OTHER';
  /** A treatment is a medicine applied or inhaled rather than taken. */
  treatment: boolean;
  /** `ADMINISTERED`, `REFUSED`, `MISSED`, `WITHHELD`, or null while nothing is recorded. */
  outcome: string | null;
  administeredAt: string | null;
  by: string | null;
}

export interface MorningHealthCheck {
  key: string;
  measure: string;
  title: string;
  unit: string;
  time: string;
  required: boolean;
  state: string;
  /** Null when nothing is recorded or the caller may not read it. */
  value: string | null;
  observedAt: string | null;
  by: string | null;
}

export interface MorningView {
  residentId: string;
  date: string;
  timezone: string;
  window: { from: string; to: string };
  resident: {
    name: string;
    reference: string;
    age: number;
    facility: string;
    branch: string | null;
    room: string | null;
    careTeam: string[];
    careRequirements: string | null;
    mobilityNeeds: string | null;
    dietaryRequirements: string | null;
    allergies: AllergyWarning | null;
  };
  report: {
    id: string;
    status: string;
    locked: boolean;
    lastSavedAt: string;
    editableUntil: string;
  } | null;
  /** The caller's own typed answers that are not yet part of the report. */
  draft: { forms: Record<string, unknown>; savedAt: string } | null;
  items: MorningItem[];
  progress: MorningProgress;
  /** Missing plans and settings that staff should know about. */
  warnings: string[];
  support: {
    number: number;
    effectiveFrom: string;
    sections: {
      key: string;
      title: string;
      level: string | null;
      choices: string[];
      detail: string | null;
      service: string | null;
    }[];
  } | null;
  diet: {
    texture: string;
    fluids: string;
    dietTypes: string[];
    avoid: string[];
    preferences: string | null;
    instructions: string | null;
    fluidTargetMl: number | null;
  } | null;
  /** Dishes of the day's published breakfast menu or the resident's order. */
  menu: string[];
  /** What was recorded about the night, from today's and yesterday's reports. */
  overnight: string[];
  /** Today's report entries that belong to the morning. */
  entries: DailyEntryView[];
  fluids: {
    totalMl: number;
    targetMl: number | null;
    records: { time: string; text: string; by: string | null }[];
  };
  medications: MorningMedication[];
  therapy: { time: string; purpose: string; minutes: number; status: string }[];
  health: MorningHealthCheck[];
  /** Facts drawn from the morning's records, for the handover. */
  summary: string[];
  contributors: { name: string; count: number; lastAt: string }[];
  schedules: MorningScheduleEntry[];
  may: {
    write: boolean;
    schedule: boolean;
    scheduleHealth: boolean;
    scheduleFacility: boolean;
    measure: boolean;
    care: boolean;
    medications: boolean;
  };
}

export interface MorningBowelMonth {
  month: string;
  days: {
    date: string;
    /** Null when nothing was recorded: it is never read as "not opened". */
    status: string | null;
    detail: string | null;
  }[];
}

export type MorningEntry = DailyEntryView;
