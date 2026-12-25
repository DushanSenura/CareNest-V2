/** The care timeline: everything recorded about a resident on one day, in the order it happened. */

export type TimelineSource = 'ENTRY' | 'RECORD' | 'ROUND';

export interface TimelineEvent {
  id: string;
  /** Where it was recorded: the daily report, another module's record, or a care round. */
  source: TimelineSource;
  /** The report section or round it belongs to, as a heading. */
  group: string;
  /** The category key, to filter and to choose a picture. */
  category: string;
  title: string;
  detail: string | null;
  note: string | null;
  /** The facility's clock. */
  time: string;
  /** For ordering; the moment it happened. */
  at: string;
  by: string | null;
  /** Who recorded it, so that two people of one name are not confused. */
  byId: string | null;
  role: string | null;
  /** A state worth showing as a badge, such as declined or requires review. */
  status: string | null;
  /** Why it deserves attention. */
  alert: string | null;
  /** A later entry replaced it. */
  replaced: boolean;
  amendment: boolean;
}

export interface TimelineView {
  residentId: string;
  date: string;
  timezone: string;
  /** Today in the facility, the latest day that can have records. */
  today: string;
  resident: { name: string; reference: string; room: string | null };
  events: TimelineEvent[];
  /** The people who recorded something, to filter by. */
  staff: { id: string; name: string }[];
  /** Whether the report for the day is locked. Null when there is none. */
  locked: boolean | null;
}
