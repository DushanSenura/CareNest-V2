import type { CareTaskSummary } from './care.js';
import type { Named } from './residents.js';

export interface ScheduleOptions {
  facilities: (Named & { branches: Named[]; departments: Named[]; timezone: string })[];
  staff: (Named & { facilityId: string | null })[];
  residents: (Named & { facilityId: string })[];
  patterns: ShiftPatternEntry[];
}

/** What one person is carrying over a span of days. */
export interface WorkloadEntry {
  id: string;
  name: string;
  shifts: number;
  hours: number;
  nights: number;
  openTasks: number;
}

export interface BookingAvailability {
  id: string;
  name: string;
  state: 'BOOKED' | 'ON_LEAVE' | 'ON_SHIFT' | 'NOT_ROSTERED';
}

export interface ShiftPatternEntry {
  id: string;
  facility: Named;
  name: string;
  kind: 'MORNING' | 'AFTERNOON' | 'EVENING' | 'NIGHT' | 'CUSTOM';
  startTime: string;
  endTime: string;
  requiredStaff: number;
  active: boolean;
  version: number;
}

export interface ShiftEntry {
  id: string;
  facility: Named;
  branch: Named | null;
  pattern: Named | null;
  date: string;
  startTime: string;
  endTime: string;
  overnight: boolean;
  user: Named | null;
  status: 'SCHEDULED' | 'CANCELLED';
  note: string | null;
  mine: boolean;
  swap: { id: string; to: string; status: string } | null;
  version: number;
}

export interface CoverageWarning {
  facility: Named;
  date: string;
  pattern: string;
  assigned: number;
  required: number;
}

export interface Roster {
  from: string;
  to: string;
  shifts: ShiftEntry[];
  /** Days on which a pattern has fewer people than it needs. */
  coverage: CoverageWarning[];
}

export interface ShiftBatchResult {
  created: number;
  /** Dates and people that could not be rostered, and why. */
  skipped: { date: string; user: string | null; reason: string }[];
}

export interface AvailabilityEntry {
  id: string;
  user: Named;
  kind: 'UNAVAILABLE' | 'PREFERRED';
  startsOn: string;
  endsOn: string;
  note: string | null;
  mine: boolean;
}

export interface ShiftSwapEntry {
  id: string;
  shift: { id: string; date: string; startTime: string; endTime: string; facility: string };
  from: Named;
  to: Named;
  note: string | null;
  status: 'PENDING_COLLEAGUE' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  decisionNote: string | null;
  can: { answer: boolean; decide: boolean; cancel: boolean };
}

export interface AppointmentEntry {
  id: string;
  facility: Named;
  resident: Named | null;
  category: string;
  title: string;
  location: string | null;
  /** Withheld from roles that may not read resident records. */
  notes: string | null;
  startsAt: string;
  endsAt: string;
  /** Day and wall-clock times at the facility. */
  date: string;
  startTime: string;
  endTime: string;
  timezone: string;
  status: 'SCHEDULED' | 'COMPLETED' | 'MISSED' | 'CANCELLED';
  transportRequired: boolean;
  transportNote: string | null;
  remindMinutes: number | null;
  outcome: string | null;
  attendees: Named[];
  mayManage: boolean;
  version: number;
}

export interface AppointmentDetail extends AppointmentEntry {
  events: { id: string; kind: string; note: string | null; by: string; at: string }[];
}

export interface CalendarEvent {
  id: string;
  source:
    'APPOINTMENT' | 'SHIFT' | 'THERAPY' | 'TASK' | 'LEAVE' | 'ACTIVITY' | 'TRIP' | 'MAINTENANCE';
  /** Day at the facility on which it starts. */
  date: string;
  startTime: string | null;
  endTime: string | null;
  title: string;
  detail: string | null;
  facility: string;
  /** Path inside the portal that shows the item. */
  path: string;
  status: string;
}

export interface Reminder {
  id: string;
  kind: 'APPOINTMENT' | 'SHIFT' | 'TASK';
  title: string;
  /** ISO instant, or null for a dated task without a time. */
  at: string | null;
  detail: string;
  path: string;
  overdue: boolean;
}

export interface TaskDetail {
  task: CareTaskSummary;
  dependencies: { id: string; title: string; status: string; blocking: boolean }[];
  checklist: { id: string; label: string; done: { by: string; at: string } | null }[];
  comments: { id: string; body: string; by: string; at: string }[];
  attachments: { id: string; fileName: string; sizeBytes: number; by: string; at: string }[];
  history: { id: string; kind: string; detail: string | null; by: string; at: string }[];
}
