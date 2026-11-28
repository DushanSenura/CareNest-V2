/** Shapes returned by the accommodation endpoints. Dates are `YYYY-MM-DD` unless timestamps. */
import type { Named, ResidentStatus } from './residents.js';

export type BedStatus = 'AVAILABLE' | 'RESERVED' | 'OCCUPIED' | 'UNAVAILABLE' | 'MAINTENANCE';
export type BedCondition = 'IN_SERVICE' | 'UNAVAILABLE' | 'MAINTENANCE';
export type CleaningStatus = 'CLEAN' | 'NEEDS_CLEANING' | 'IN_PROGRESS';
export type RoomFeature =
  'WHEELCHAIR_ACCESS' | 'ENSUITE' | 'CEILING_HOIST' | 'NURSE_CALL' | 'OXYGEN_POINT' | 'WINDOW_VIEW';

export interface BedSummary {
  id: string;
  label: string;
  status: BedStatus;
  condition: BedCondition;
  conditionNote: string | null;
  version: number;
  /** `resident` is null when the caller may not know who it is. */
  occupant: {
    allocationId: string;
    resident: Named | null;
    since: string;
    temporary: boolean;
    expectedEndOn: string | null;
  } | null;
  /** The current or next active reservation. */
  reservation: {
    id: string;
    resident: Named | null;
    startsOn: string;
    endsOn: string;
  } | null;
}

export interface RoomSummary {
  id: string;
  number: string;
  type: Named | null;
  features: RoomFeature[];
  inService: boolean;
  cleaningStatus: CleaningStatus;
  note: string | null;
  version: number;
  beds: BedSummary[];
}

export interface FloorLayout {
  id: string;
  name: string;
  level: number;
  rooms: RoomSummary[];
}

export interface BuildingLayout {
  id: string;
  code: string;
  name: string;
  branch: Named | null;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  version: number;
  floors: FloorLayout[];
}

export interface FacilityLayout {
  facility: Named;
  /** Today in the facility's time zone. */
  today: string;
  buildings: BuildingLayout[];
}

export interface RoomTypeSummary {
  id: string;
  name: string;
  description: string | null;
  monthlyRate: string | null;
  currency: string | null;
  rooms: number;
  version: number;
}

export interface StayRecord {
  id: string;
  room: string;
  bed: string;
  facility: string;
  resident: Named | null;
  startsOn: string;
  endsOn: string | null;
  temporary: boolean;
  expectedEndOn: string | null;
  reason: string | null;
  endReason: string | null;
}

export interface ReservationSummary {
  id: string;
  bedId: string;
  room: string;
  bed: string;
  facility: Named;
  resident: Named | null;
  startsOn: string;
  endsOn: string;
  status: 'ACTIVE' | 'FULFILLED' | 'CANCELLED';
  /** Still marked active although its last day has passed. */
  lapsed: boolean;
  note: string | null;
  closedReason: string | null;
}

export interface RoomDetail extends RoomSummary {
  facility: Named;
  building: Named;
  floor: string;
  today: string;
  inspections: {
    id: string;
    inspectedOn: string;
    outcome: 'PASSED' | 'ISSUES_FOUND' | 'FAILED';
    notes: string | null;
    inspectedBy: string;
  }[];
  history: StayRecord[];
}

export interface ResidentAccommodation {
  current: StayRecord | null;
  history: StayRecord[];
  reservations: ReservationSummary[];
}

export interface BedCandidate {
  id: string;
  name: string;
  reference: string;
  status: ResidentStatus;
  /** Where they sleep now, if anywhere. */
  currentBed: string | null;
}

export interface BedTotals {
  beds: number;
  occupied: number;
  reserved: number;
  available: number;
  unavailable: number;
  maintenance: number;
}

export interface OccupancyReport {
  generatedAt: string;
  facilities: {
    id: string;
    name: string;
    totals: BedTotals;
    byType: { type: string; totals: BedTotals }[];
    roomsToClean: number;
    /** Beds occupied on the last day of each month, or today for the current month. */
    monthly: { month: string; occupied: number }[];
  }[];
}

export interface OccupancyCalendar {
  facility: Named;
  days: string[];
  beds: {
    id: string;
    room: string;
    bed: string;
    cells: { status: BedStatus; resident: string | null }[];
  }[];
}
