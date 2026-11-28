import type { Named } from './residents.js';

type Rating = 'ON_TRACK' | 'AT_RISK' | 'NOT_PROGRESSING' | 'ACHIEVED';
export type Urgency = 'ROUTINE' | 'URGENT' | 'EMERGENCY';

export interface ClinicalVersion {
  number: number;
  title: string;
  occurredOn: string;
  body: string;
  data: Record<string, string | number | null>;
  amendmentReason: string | null;
  authoredBy: string;
  createdAt: string;
  signedAt: string | null;
}

export interface ClinicalRecordSummary {
  id: string;
  resident: Named;
  kind: string;
  /** The latest version. */
  current: ClinicalVersion;
  signed: boolean;
  reviewRequested: boolean;
  review: { by: string; at: string; note: string } | null;
  version: number;
  /** What the caller may do with this record. */
  can: { edit: boolean; sign: boolean; amend: boolean; review: boolean };
}

export interface ClinicalRecordDetail extends ClinicalRecordSummary {
  versions: ClinicalVersion[];
}

export interface AllergyWarning {
  state: AllergyRecord['state'];
  items: Pick<AllergyEntry, 'substance' | 'severity' | 'category'>[];
}

export interface AllergyEntry {
  id: string;
  substance: string;
  category: 'MEDICATION' | 'FOOD' | 'ENVIRONMENT' | 'OTHER';
  severity: 'MILD' | 'MODERATE' | 'SEVERE' | 'LIFE_THREATENING';
  reaction: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  recordedBy: string;
  updatedAt: string;
  version: number;
}

export interface AllergyRecord {
  /**
   * RECORDED: at least one active allergy. NONE_KNOWN: someone confirmed there are none.
   * NOT_RECORDED: nobody has said either way.
   */
  state: 'RECORDED' | 'NONE_KNOWN' | 'NOT_RECORDED';
  noneKnown: { by: string; at: string } | null;
  allergies: AllergyEntry[];
  history: {
    id: string;
    kind: string;
    substance: string | null;
    note: string | null;
    by: string;
    at: string;
  }[];
}

export interface VitalFlag {
  measure: string;
  severity: 'ALERT' | 'URGENT';
  value: number;
  low: number | null;
  high: number | null;
}

export interface VitalEntry {
  id: string;
  resident: Named;
  takenAt: string;
  systolic: number | null;
  diastolic: number | null;
  heartRate: number | null;
  temperature: number | null;
  respiratoryRate: number | null;
  oxygenSaturation: number | null;
  bloodGlucose: number | null;
  weight: number | null;
  pain: number | null;
  note: string | null;
  flags: VitalFlag[];
  /** False when no approved limit applied to any value, so nothing was checked. */
  checked: boolean;
  recordedBy: string;
  recordedAt: string;
  correction: { reason: string } | null;
}

export interface ThresholdEntry {
  id: string;
  resident: Named | null;
  measure: string;
  severity: 'ALERT' | 'URGENT';
  low: number | null;
  high: number | null;
  basis: string;
  status: 'PROPOSED' | 'APPROVED' | 'RETIRED';
  proposedBy: string;
  approvedBy: string | null;
  approvedAt: string | null;
}

export interface EscalationEntry {
  id: string;
  resident: Named;
  urgency: Urgency;
  source: string;
  summary: string;
  status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
  raisedBy: string;
  raisedAt: string;
  acknowledged: { by: string; at: string; response: string } | null;
  resolved: { by: string; at: string; resolution: string } | null;
  version: number;
}

export interface LabEntry {
  id: string;
  resident: Named;
  tests: string;
  reason: string;
  priority: Urgency;
  status: 'REQUESTED' | 'SAMPLE_COLLECTED' | 'RESULTED' | 'REVIEWED' | 'CANCELLED';
  requestedBy: string;
  requestedAt: string;
  collected: { by: string; at: string } | null;
  results: {
    id: string;
    summary: string;
    abnormal: boolean;
    document: { id: string; title: string } | null;
    recordedBy: string;
    recordedAt: string;
  }[];
  reviewed: { by: string; at: string; note: string } | null;
  cancelReason: string | null;
  version: number;
}

export interface TimelineItem {
  id: string;
  kind: string;
  title: string;
  detail: string | null;
  at: string;
  by: string;
}

export interface ClinicalSummary {
  assignedResidents: number | null;
  vitals: { recordedToday: number; flaggedLastDay: number } | null;
  escalations: { open: number; acknowledged: number; items: EscalationEntry[] } | null;
  reviewsPending: number | null;
  drafts: number | null;
  labs: { awaitingResult: number; awaitingReview: number } | null;
  followUpsDue: number | null;
  concerns: number | null;
  incidentsOpen: number | null;
}

export interface ClinicalReport {
  from: string;
  to: string;
  records: { kind: string; signed: number }[];
  vitals: { recorded: number; flagged: number };
  escalations: { raised: number; resolved: number; stillOpen: number };
  labs: { requested: number; reviewed: number };
}

export interface RehabGoalDetail {
  id: string;
  description: string;
  target: string | null;
  progress: { id: string; rating: Rating; note: string; by: string; at: string }[];
}

export interface RehabPlanSummary {
  id: string;
  resident: Named;
  title: string;
  status: 'DRAFT' | 'ACTIVE' | 'COMPLETED' | 'DISCONTINUED';
  startsOn: string;
  reviewOn: string;
  reviewOverdue: boolean;
  createdBy: string;
}

export interface RehabPlanDetail extends RehabPlanSummary {
  precautions: string | null;
  approved: { by: string; at: string } | null;
  closingNote: string | null;
  goals: RehabGoalDetail[];
  exercises: { id: string; name: string; instructions: string; frequency: string }[];
  version: number;
}

export interface TherapySessionEntry {
  id: string;
  resident: Named;
  plan: { id: string; title: string } | null;
  sessionDate: string;
  startTime: string;
  durationMinutes: number;
  therapist: string;
  purpose: string;
  status: 'SCHEDULED' | 'ATTENDED' | 'DECLINED' | 'MISSED' | 'CANCELLED';
  notes: string | null;
  painBefore: number | null;
  painAfter: number | null;
  version: number;
}

export interface EquipmentEntry {
  id: string;
  resident: Named;
  item: string;
  identifier: string | null;
  instructions: string | null;
  assignedOn: string;
  assignedBy: string;
  returned: { on: string; note: string; by: string } | null;
  version: number;
}

export interface RehabSummary {
  activePlans: number;
  plansDueReview: number;
  sessionsToday: TherapySessionEntry[];
  sessionsAwaitingOutcome: number;
  openReferrals: number;
  equipmentOut: number;
  /** Latest ratings recorded on goals of active plans. */
  progress: Record<Rating, number>;
}

export interface IncidentSummary {
  id: string;
  reference: string;
  category: string;
  severity: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
  status: 'REPORTED' | 'UNDER_REVIEW' | 'RESOLVED';
  occurredAt: string;
  location: string;
  resident: Named | null;
  facility: Named;
  reportedBy: string;
  openActions: number;
}

export interface IncidentDetail extends IncidentSummary {
  description: string;
  immediateAction: string | null;
  resolution: string | null;
  resolvedAt: string | null;
  reportedAt: string;
  events: {
    id: string;
    kind: string;
    note: string | null;
    document: { id: string; title: string } | null;
    by: string;
    at: string;
  }[];
  actions: {
    id: string;
    description: string;
    assignee: Named | null;
    dueOn: string | null;
    completed: { by: string; at: string; outcome: string } | null;
  }[];
  version: number;
}

export interface IncidentReport {
  from: string;
  to: string;
  total: number;
  open: number;
  byCategory: { category: string; count: number }[];
  bySeverity: { severity: string; count: number }[];
}

export interface EmergencySummary {
  id: string;
  category: string;
  status: 'ACTIVE' | 'ACKNOWLEDGED' | 'RESPONDING' | 'RESOLVED' | 'FALSE_ALARM';
  level: number;
  location: string;
  resident: Named | null;
  facility: Named;
  branch: Named | null;
  raisedBy: string;
  raisedAt: string;
  acknowledgedAt: string | null;
  /** Whether the caller has acknowledged this alert. */
  acknowledgedByMe: boolean;
  raisedByMe: boolean;
}

export interface EmergencyDetail extends EmergencySummary {
  details: string | null;
  incident: { id: string; reference: string } | null;
  outcome: string | null;
  review: { by: string; at: string; text: string } | null;
  responders: { user: Named; assignedAt: string; acknowledgedAt: string | null }[];
  events: { id: string; kind: string; note: string | null; by: string; at: string }[];
  contacts: { name: string; relationship: string; phone: string | null }[];
  instructions: string | null;
  version: number;
}

export interface EmergencyOptions {
  facilities: (Named & { branches: Named[] })[];
  residents: (Named & { facilityId: string; branchId: string | null })[];
  staff: (Named & { facilityId: string | null })[];
}

export interface EmergencyInstructionEntry {
  facility: Named;
  category: string;
  instructions: string;
  updatedBy: string;
  updatedAt: string;
}
