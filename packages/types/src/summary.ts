/** The daily summary: a resident's day at a glance, for handover. */
import type { RoundProgress } from './rounds.js';

export interface SummaryRound {
  round: string;
  title: string;
  from: string;
  to: string;
  progress: RoundProgress;
  /** Required and not done yet, or not done in time. */
  outstanding: string[];
  declined: string[];
  review: string[];
}

export interface SummaryAttention {
  /** What to look at. */
  text: string;
  /** Where it comes from, as a heading. */
  source: string;
  time: string | null;
  /** Higher is more urgent. */
  level: 'REVIEW' | 'MISSED' | 'OVERDUE' | 'DECLINED' | 'ALERT';
}

export interface SummaryMeal {
  meal: string;
  time: string | null;
  state: string;
  detail: string | null;
}

export interface SummaryHandover {
  time: string;
  by: string | null;
  text: string;
  source: string;
}

export interface SummaryView {
  residentId: string;
  date: string;
  timezone: string;
  today: string;
  resident: { name: string; reference: string; room: string | null; age: number };
  /** Whether the report for the day is locked. Null when there is none. */
  locked: boolean | null;
  /** Required care across the rounds. */
  overall: { applicable: number; completed: number; percent: number | null };
  rounds: SummaryRound[];
  attention: SummaryAttention[];
  intake: {
    fluidMl: number;
    targetMl: number | null;
    percent: number | null;
    meals: SummaryMeal[];
  };
  handover: SummaryHandover[];
  contributors: { name: string; role: string; count: number }[];
  /** The same facts as plain sentences, to copy into a handover. */
  lines: string[];
}
