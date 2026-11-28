import type { AllergyWarning } from './clinical.js';
import type { Named } from './residents.js';

export interface MedicationEntry {
  id: string;
  name: string;
  strength: string;
  form: string;
  unit: string;
  ingredients: string[];
  manufacturer: string | null;
  supplier: string | null;
  storage: string | null;
  active: boolean;
  version: number;
}

export interface BatchEntry {
  id: string;
  facility: Named;
  medication: { id: string; label: string; unit: string };
  batchNumber: string;
  expiresOn: string;
  expiry: 'OK' | 'EXPIRING' | 'EXPIRED';
  quantity: number;
  supplier: string | null;
}

export interface StockMovementEntry {
  id: string;
  kind: string;
  medication: string;
  unit: string;
  batchNumber: string;
  facility: Named;
  /** Positive into stock, negative out of it. */
  quantity: number;
  balanceAfter: number;
  reason: string | null;
  by: string;
  at: string;
}

export interface StockLevelEntry {
  id: string;
  facility: Named;
  medication: { id: string; label: string; unit: string };
  /** Unexpired stock. */
  available: number;
  expired: number;
  reorderLevel: number | null;
  low: boolean;
}

export interface PrescriptionEntry {
  id: string;
  resident: Named;
  allergies: AllergyWarning | null;
  /** Recorded allergies whose name matches this medicine or its ingredients. */
  allergyConflicts: string[];
  medication: { id: string; label: string; unit: string };
  dose: number;
  route: string;
  asNeeded: boolean;
  times: string[];
  weekdays: number[];
  indication: string | null;
  maxPerDay: number | null;
  minHoursBetween: number | null;
  instructions: string | null;
  startsOn: string;
  endsOn: string | null;
  reviewOn: string;
  reviewDue: boolean;
  status: 'ACTIVE' | 'ON_HOLD' | 'DISCONTINUED' | 'SUPERSEDED';
  statusReason: string | null;
  prescriber: string;
  allergyOverride: string | null;
  verified: { by: string; at: string } | null;
  openQuery: { by: string; text: string } | null;
  /** Dispensed, less returned and recorded as given. */
  supply: number;
  version: number;
}

export interface PrescriptionDetail extends PrescriptionEntry {
  events: { id: string; kind: string; note: string | null; by: string; at: string }[];
  replaces: string | null;
  replacedBy: string | null;
}

export interface DispenseRequestEntry {
  id: string;
  prescriptionId: string;
  resident: Named;
  medication: { id: string; label: string; unit: string };
  quantity: number;
  note: string | null;
  status: 'OPEN' | 'FULFILLED' | 'CANCELLED';
  requestedBy: string;
  requestedAt: string;
  closeReason: string | null;
}

export interface DispensingEntry {
  id: string;
  prescriptionId: string;
  resident: Named;
  medication: { id: string; label: string; unit: string };
  batchNumber: string;
  expiresOn: string;
  quantity: number;
  returned: number;
  returns: {
    id: string;
    quantity: number;
    restocked: boolean;
    reason: string;
    by: string;
    at: string;
  }[];
  note: string | null;
  dispensedBy: string;
  dispensedAt: string;
}

export type DoseState =
  'UPCOMING' | 'DUE' | 'OVERDUE' | 'ADMINISTERED' | 'REFUSED' | 'MISSED' | 'WITHHELD';

export interface AdministrationEntry {
  id: string;
  prescriptionId: string;
  resident: Named;
  medication: { id: string; label: string; unit: string };
  scheduledDate: string;
  scheduledTime: string | null;
  outcome: 'ADMINISTERED' | 'REFUSED' | 'MISSED' | 'WITHHELD';
  occurredAt: string;
  dose: number | null;
  reason: string | null;
  recordedBy: string;
  recordedAt: string;
  escalated: boolean;
  correction: { reason: string } | null;
}

export interface MedicationSchedule {
  date: string;
  today: string;
  /** Whether the caller may record doses for this date. */
  open: boolean;
  residents: {
    resident: Named;
    away: boolean;
    allergies: AllergyWarning;
    doses: {
      prescription: PrescriptionEntry;
      scheduledTime: string;
      state: DoseState;
      record: AdministrationEntry | null;
    }[];
    asNeeded: { prescription: PrescriptionEntry; given: AdministrationEntry[] }[];
  }[];
}

export interface MedicationSummary {
  doses: { due: number; overdue: number; exceptions: number } | null;
  prescriptions: { unverified: number; queried: number; reviewDue: number } | null;
  pharmacy: { openRequests: number; dispensedToday: number } | null;
  stock: { low: number; expiring: number; expired: number } | null;
}

export interface MedicationReport {
  from: string;
  to: string;
  administrations: { outcome: string; count: number }[] | null;
  movements: { kind: string; count: number; quantity: number }[] | null;
}
