/** Shapes returned by the operations, resident and admission endpoints. Dates are ISO strings. */

export type ResidentStatus =
  | 'PENDING_ADMISSION'
  | 'ACTIVE'
  | 'TEMPORARILY_ABSENT'
  | 'HOSPITALIZED'
  | 'TRANSFERRED'
  | 'DISCHARGED'
  | 'DECEASED'
  | 'ARCHIVED';
export type Gender = 'FEMALE' | 'MALE' | 'OTHER' | 'UNDISCLOSED';
export type ConsentType =
  | 'CARE'
  | 'MEDICAL_TREATMENT'
  | 'INFORMATION_SHARING'
  | 'PHOTOGRAPHY'
  | 'DATA_PROCESSING'
  | 'HEALTH_DEVICES'
  | 'TELEMEDICINE';
export type ConsentDecision = 'GRANTED' | 'REFUSED' | 'WITHDRAWN';
export type CareRole =
  'PRIMARY_CAREGIVER' | 'CAREGIVER' | 'NURSE' | 'DOCTOR' | 'CARE_MANAGER' | 'THERAPIST';
export type DocumentCategory =
  | 'ADMISSION'
  | 'IDENTIFICATION'
  | 'CONSENT'
  | 'MEDICAL_REPORT'
  | 'PHOTOGRAPH'
  | 'FINANCIAL'
  | 'OTHER';
export type EnquiryStatus = 'OPEN' | 'FOLLOW_UP' | 'CONVERTED' | 'CLOSED';
export type ApplicationStatus =
  'DRAFT' | 'SUBMITTED' | 'ASSESSED' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'ADMITTED';

export interface Named {
  id: string;
  name: string;
}

// Facility operations

export interface DepartmentSummary {
  id: string;
  facility: Named;
  branch: Named | null;
  code: string;
  name: string;
  description: string | null;
  head: Named | null;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  version: number;
}

export interface FacilityServiceSummary {
  id: string;
  facility: Named;
  name: string;
  category: string;
  description: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  version: number;
}

export interface FacilitySettingsDetail {
  facilityId: string;
  admissionsOpen: boolean;
  visitingFrom: string | null;
  visitingTo: string | null;
  emergencyPhone: string | null;
  operatingNotes: string | null;
  version: number;
  /** The Morning Session's own times; null keeps 06:00 to 11:59. */
  morningFrom: string | null;
  morningTo: string | null;
  /** The other care rounds; null keeps the default. The night round ends after midnight. */
  afternoonFrom: string | null;
  afternoonTo: string | null;
  eveningFrom: string | null;
  eveningTo: string | null;
  nightFrom: string | null;
  nightTo: string | null;
}

export interface FacilityCapacity {
  id: string;
  name: string;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  admissionsOpen: boolean;
  /** Null when no capacity has been recorded. */
  capacity: number | null;
  /** Residents holding a place: active, temporarily absent or in hospital. Null if not permitted. */
  occupied: number | null;
  awaitingAdmission: number | null;
  branches: number;
  departments: number;
  services: number;
}

/** Counts for the caller's own scope. A section is null when the caller may not see it. */
export interface OperationsSummary {
  facilities: number;
  branches: number;
  departments: number;
  services: number;
  capacity: FacilityCapacity[];
  staff: { role: string; accounts: number }[] | null;
  residents: { status: ResidentStatus; count: number }[] | null;
  admissions: {
    openEnquiries: number | null;
    applications: { status: ApplicationStatus; count: number }[];
  } | null;
}

// Residents

/** What a directory-only role may see. */
export interface ResidentSummary {
  id: string;
  reference: string;
  firstName: string;
  lastName: string;
  preferredName: string | null;
  status: ResidentStatus;
  facility: Named;
  branch: Named | null;
  /** Given to those who open full records: when it was deactivated, if it is now. */
  deactivatedAt?: string | null;
  version?: number;
  /** In a caregiver’s list: whether this resident is assigned to them. */
  assigned?: boolean;
  /** In a caregiver’s list: the room and bed occupied today. */
  room?: string | null;
}

export interface ResidentContactDetail {
  id: string;
  name: string;
  relationship: string;
  phone: string | null;
  email: string | null;
  isEmergency: boolean;
  isGuardian: boolean;
  legalAuthority: string | null;
  version: number;
}

export interface ConsentRecord {
  id: string;
  type: ConsentType;
  decision: ConsentDecision;
  givenBy: string;
  relationship: string | null;
  effectiveOn: string;
  notes: string | null;
  recordedBy: string;
  createdAt: string;
  /** The newest record of its type. */
  current: boolean;
}

export interface CareAssignment {
  id: string;
  user: Named;
  careRole: CareRole;
  startedAt: string;
  endedAt: string | null;
}

export interface TimelineEntry {
  id: string;
  at: string;
  kind: 'STATUS' | 'TRANSFER' | 'CONSENT' | 'ASSIGNMENT' | 'DOCUMENT' | 'ADMISSION';
  title: string;
  detail: string | null;
  actor: string | null;
}

export interface ResidentDetail extends ResidentSummary {
  hasPhoto: boolean;
  /** Changes only when the stored picture does, so it can address it. */
  photoVersion: string | null;
  dateOfBirth: string;
  gender: Gender;
  /** Present only for people who may edit resident records. */
  nationalId: string | null | undefined;
  preferredLanguage: string | null;
  phone: string | null;
  careRequirements: string | null;
  mobilityNeeds: string | null;
  dietaryRequirements: string | null;
  admittedOn: string | null;
  endedOn: string | null;
  version: number;
  contacts: ResidentContactDetail[];
  consents: ConsentRecord[];
  assignments: CareAssignment[];
  discharge: {
    dischargedOn: string;
    destination: string;
    reason: string;
    summary: string | null;
  } | null;
  applications: { id: string; reference: string; status: ApplicationStatus }[];
}

/** Staff who can be given a care assignment for one resident. */
export interface CarerOption {
  id: string;
  name: string;
  role: string;
}

export interface DocumentSummary {
  id: string;
  category: DocumentCategory;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string;
  createdAt: string;
  archivedAt: string | null;
  archivedReason: string | null;
  replacesId: string | null;
  replaced: boolean;
}

// Admissions

export interface EnquirySummary {
  id: string;
  reference: string;
  facility: Named;
  branch: Named | null;
  prospectiveName: string;
  contactName: string;
  contactPhone: string | null;
  contactEmail: string | null;
  relationship: string | null;
  notes: string | null;
  status: EnquiryStatus;
  applicationId: string | null;
  version: number;
  createdAt: string;
}

export interface ApplicationSummary {
  id: string;
  reference: string;
  facility: Named;
  branch: Named | null;
  firstName: string;
  lastName: string;
  status: ApplicationStatus;
  requestedStartOn: string | null;
  createdAt: string;
}

export interface AssessmentRecord {
  id: string;
  careLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'SPECIALIST';
  recommendation: 'ACCEPT' | 'ACCEPT_WITH_CONDITIONS' | 'DECLINE';
  notes: string;
  assessedOn: string;
  assessedBy: string;
}

export interface Confirmation {
  admittedOn: string;
  by: string;
  role: string | null;
  at: string;
}

export interface ApplicationDetail extends ApplicationSummary {
  preferredName: string | null;
  dateOfBirth: string | null;
  gender: Gender;
  nationalId: string | null;
  preferredLanguage: string | null;
  /** The three care fields and assessments are absent for roles without access to them. */
  careRequirements?: string | null;
  mobilityNeeds?: string | null;
  dietaryRequirements?: string | null;
  assessments?: AssessmentRecord[];
  contactName: string | null;
  contactRelationship: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  financialArrangement: string | null;
  decisionReason: string | null;
  resident: { id: string; reference: string; status: ResidentStatus } | null;
  enquiry: { id: string; reference: string } | null;
  events: {
    id: string;
    status: ApplicationStatus;
    note: string | null;
    actor: string;
    role: string | null;
    at: string;
  }[];
  /** Who confirmed the admission, and the date it took effect. */
  confirmation: Confirmation | null;
  version: number;
}
