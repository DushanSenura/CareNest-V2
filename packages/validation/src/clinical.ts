import { z } from 'zod';
import { PROGRESS_RATINGS } from './care.js';
import { paginationQuerySchema } from './pagination.js';

const id = z.uuid();
const version = z.number().int().min(1);
const required = (max: number) => z.string().trim().min(1, 'Required').max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullish();
const optionalId = z.union([z.literal('').transform(() => null), id]).nullish();
const date = z.iso.date('Enter a date');
const time = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time, for example 08:30');
const instant = z.iso.datetime({ offset: true, message: 'Enter a date and time' });
/** An optional number typed into a form: empty means not measured. */
const measure = (min: number, max: number, decimals = 0) =>
  z
    .union([
      z.literal('').transform(() => null),
      z.coerce
        .number('Enter a number')
        .min(min, `Between ${min} and ${max}`)
        .max(max, `Between ${min} and ${max}`)
        .refine(
          (value) => Number(value.toFixed(decimals)) === value,
          decimals ? 'Use one decimal place' : 'Use a whole number',
        ),
    ])
    .nullish();
const flag = z.enum(['true', 'false']).optional();

// Clinical records

export const CLINICAL_KINDS = [
  'MEDICAL_HISTORY',
  'DIAGNOSIS',
  'TREATMENT_PLAN',
  'CLINICAL_NOTE',
  'NURSING_NOTE',
  'CONSULTATION',
  'REFERRAL',
  'DAILY_HEALTH',
  'REHAB_ASSESSMENT',
  'REHAB_REFERRAL',
] as const;
export type ClinicalKind = (typeof CLINICAL_KINDS)[number];

export interface RecordField {
  name: string;
  label: string;
  type: 'text' | 'textarea' | 'date' | 'select' | 'number';
  required?: boolean;
  options?: readonly string[];
  max?: number;
}

export interface RecordKind {
  label: string;
  plural: string;
  /** What the record's heading means, such as the name of a condition. */
  titleLabel: string;
  dateLabel: string;
  bodyLabel: string;
  /** Who may correct a signed record: only its author, or anyone allowed to write this kind. */
  amendedBy: 'author' | 'writers';
  fields: readonly RecordField[];
}

const RATING = ['GOOD', 'FAIR', 'POOR'] as const;
const select = (name: string, label: string, options: readonly string[]): RecordField => ({
  name,
  label,
  type: 'select',
  options,
  required: true,
});
const referralFields: RecordField[] = [
  { name: 'referredTo', label: 'Referred to', type: 'text', required: true, max: 160 },
  select('urgency', 'Urgency', ['ROUTINE', 'URGENT']),
  select('state', 'Referral state', ['OPEN', 'COMPLETED']),
];
const note = (label: string, plural: string): RecordKind => ({
  label,
  plural,
  titleLabel: 'Subject',
  dateLabel: 'Date',
  bodyLabel: 'Note',
  amendedBy: 'author',
  fields: [],
});

/** One definition drives validation, the forms and how records are displayed. */
export const RECORD_KINDS: Record<ClinicalKind, RecordKind> = {
  MEDICAL_HISTORY: {
    label: 'Medical history entry',
    plural: 'Medical history',
    titleLabel: 'Condition or event',
    dateLabel: 'Date of onset or event',
    bodyLabel: 'Details',
    amendedBy: 'writers',
    fields: [],
  },
  DIAGNOSIS: {
    label: 'Diagnosis',
    plural: 'Diagnoses',
    titleLabel: 'Diagnosis',
    dateLabel: 'Date diagnosed',
    bodyLabel: 'Clinical basis and details',
    amendedBy: 'writers',
    fields: [
      select('state', 'Diagnosis state', ['ACTIVE', 'RESOLVED']),
      { name: 'code', label: 'Classification code', type: 'text', max: 40 },
    ],
  },
  TREATMENT_PLAN: {
    label: 'Treatment plan',
    plural: 'Treatment plans',
    titleLabel: 'Plan title',
    dateLabel: 'Start date',
    bodyLabel: 'Interventions',
    amendedBy: 'writers',
    fields: [
      { name: 'objectives', label: 'Objectives', type: 'textarea', required: true, max: 2000 },
      { name: 'followUpOn', label: 'Follow-up date', type: 'date' },
      select('state', 'Plan state', ['ACTIVE', 'COMPLETED']),
    ],
  },
  CLINICAL_NOTE: note('Clinical note', 'Clinical notes'),
  NURSING_NOTE: note('Nursing note', 'Nursing notes'),
  CONSULTATION: {
    label: 'Consultation',
    plural: 'Consultations',
    titleLabel: 'Reason for consultation',
    dateLabel: 'Consultation date',
    bodyLabel: 'Findings and advice',
    amendedBy: 'author',
    fields: [
      select('mode', 'How it was held', ['IN_PERSON', 'REMOTE']),
      { name: 'followUpOn', label: 'Follow-up date', type: 'date' },
    ],
  },
  REFERRAL: {
    label: 'Medical referral',
    plural: 'Medical referrals',
    titleLabel: 'Reason for referral',
    dateLabel: 'Referral date',
    bodyLabel: 'Clinical summary',
    amendedBy: 'writers',
    fields: referralFields,
  },
  DAILY_HEALTH: {
    label: 'Daily health report',
    plural: 'Daily health reports',
    titleLabel: 'Summary',
    dateLabel: 'Report date',
    bodyLabel: 'Nursing observations',
    amendedBy: 'author',
    fields: [
      select('generalHealth', 'General health', RATING),
      select('mood', 'Mood', RATING),
      select('mobility', 'Mobility', RATING),
      select('nutrition', 'Nutrition', RATING),
      select('hydration', 'Hydration', RATING),
      { name: 'concerns', label: 'Health concerns', type: 'textarea', max: 2000 },
      { name: 'interventions', label: 'Interventions', type: 'textarea', max: 2000 },
      { name: 'followUp', label: 'Follow-up needed', type: 'textarea', max: 1000 },
    ],
  },
  REHAB_ASSESSMENT: {
    label: 'Physical assessment',
    plural: 'Physical and mobility assessments',
    titleLabel: 'Assessment',
    dateLabel: 'Assessment date',
    bodyLabel: 'Findings and recommendations',
    amendedBy: 'author',
    fields: [
      select('mobilityLevel', 'Mobility level', [
        'INDEPENDENT',
        'WITH_AID',
        'ONE_PERSON',
        'TWO_PEOPLE',
        'IMMOBILE',
      ]),
      select('balance', 'Balance', RATING),
      { name: 'painScore', label: 'Pain score (0 to 10)', type: 'number', required: true },
    ],
  },
  REHAB_REFERRAL: {
    label: 'Rehabilitation referral',
    plural: 'Rehabilitation referrals',
    titleLabel: 'Reason for referral',
    dateLabel: 'Referral date',
    bodyLabel: 'Summary',
    amendedBy: 'writers',
    fields: referralFields,
  },
};

function fieldSchema(field: RecordField): z.ZodType {
  if (field.type === 'select') return z.enum(field.options as [string, ...string[]]);
  if (field.type === 'number') {
    return z.coerce.number('Enter a number').int('Use a whole number').min(0).max(10);
  }
  if (field.type === 'date') {
    return z.union([z.literal('').transform(() => null), date]).nullish();
  }
  const max = field.max ?? 160;
  return field.required ? required(max) : optionalText(max);
}

/** The structured part of a record, checked against its kind. */
export const recordDataSchema = (kind: ClinicalKind) =>
  z.strictObject(
    Object.fromEntries(RECORD_KINDS[kind].fields.map((field) => [field.name, fieldSchema(field)])),
  );

const recordContent = {
  title: required(160),
  occurredOn: date,
  body: required(8000),
  data: z.record(z.string(), z.unknown()).default({}),
};
export const createRecordSchema = z.strictObject({
  kind: z.enum(CLINICAL_KINDS),
  ...recordContent,
  /** Signing makes the content permanent; otherwise it stays a draft only its author sees. */
  sign: z.boolean(),
  reviewRequested: z.boolean().default(false),
});
export const updateRecordSchema = z.strictObject({
  ...recordContent,
  reviewRequested: z.boolean().default(false),
  version,
});
export const signRecordSchema = z.strictObject({ version });
export const amendRecordSchema = z.strictObject({
  ...recordContent,
  reason: required(1000),
  version,
});
export const reviewRecordSchema = z.strictObject({ note: required(1000), version });
export const recordQuerySchema = paginationQuerySchema.extend({
  kind: z.enum(CLINICAL_KINDS).optional(),
  residentId: id.optional(),
  pendingReview: flag,
});

// Allergies

export const ALLERGY_CATEGORIES = ['MEDICATION', 'FOOD', 'ENVIRONMENT', 'OTHER'] as const;
export const ALLERGY_SEVERITIES = ['MILD', 'MODERATE', 'SEVERE', 'LIFE_THREATENING'] as const;
const allergyFields = {
  category: z.enum(ALLERGY_CATEGORIES),
  severity: z.enum(ALLERGY_SEVERITIES),
  reaction: optionalText(1000),
};
export const createAllergySchema = z.strictObject({ substance: required(160), ...allergyFields });
export const updateAllergySchema = z.strictObject({
  ...allergyFields,
  status: z.enum(['ACTIVE', 'INACTIVE']),
  note: required(1000),
  version,
});
export const noKnownAllergiesSchema = z.strictObject({ note: required(1000) });

// Vital signs and thresholds

export const VITAL_MEASURES = [
  'SYSTOLIC',
  'DIASTOLIC',
  'HEART_RATE',
  'TEMPERATURE',
  'RESPIRATORY_RATE',
  'OXYGEN_SATURATION',
  'BLOOD_GLUCOSE',
  'WEIGHT',
  'PAIN',
] as const;
export const THRESHOLD_SEVERITIES = ['ALERT', 'URGENT'] as const;

const vitalValues = {
  systolic: measure(40, 300),
  diastolic: measure(20, 200),
  heartRate: measure(20, 300),
  temperature: measure(25, 45, 1),
  respiratoryRate: measure(4, 80),
  oxygenSaturation: measure(40, 100),
  bloodGlucose: measure(0.5, 60, 1),
  weight: measure(1, 400, 1),
  pain: measure(0, 10),
};
export const VITAL_KEYS = Object.keys(vitalValues) as (keyof typeof vitalValues)[];

const vitalShape = {
  takenAt: instant,
  ...vitalValues,
  note: optionalText(1000),
};
const someVital = (value: Partial<Record<keyof typeof vitalValues, number | null>>) =>
  VITAL_KEYS.some((key) => value[key] !== null && value[key] !== undefined);
const pressurePair = (value: { systolic?: number | null; diastolic?: number | null }) =>
  (value.systolic ?? null) === null
    ? (value.diastolic ?? null) === null
    : (value.diastolic ?? null) !== null && value.diastolic! < value.systolic!;
const PRESSURE = {
  path: ['diastolic'],
  message: 'Enter both pressures, with diastolic below systolic',
};
const ONE_VITAL = { path: ['systolic'], message: 'Record at least one measurement' };

export const createVitalsSchema = z
  .strictObject(vitalShape)
  .refine(someVital, ONE_VITAL)
  .refine(pressurePair, PRESSURE);
export const correctVitalsSchema = z
  .strictObject({ ...vitalShape, reason: required(1000) })
  .refine(someVital, ONE_VITAL)
  .refine(pressurePair, PRESSURE);
export const vitalQuerySchema = paginationQuerySchema.extend({
  residentId: id.optional(),
  flagged: flag,
});

export const createThresholdSchema = z
  .strictObject({
    residentId: optionalId,
    measure: z.enum(VITAL_MEASURES),
    severity: z.enum(THRESHOLD_SEVERITIES),
    low: measure(0, 400, 1),
    high: measure(0, 400, 1),
    basis: required(1000),
  })
  .refine((value) => (value.low ?? null) !== null || (value.high ?? null) !== null, {
    path: ['low'],
    message: 'Enter a lower limit, an upper limit or both',
  })
  .refine(
    (value) =>
      typeof value.low !== 'number' || typeof value.high !== 'number' || value.low < value.high,
    {
      path: ['high'],
      message: 'This must be above the lower limit',
    },
  );

// Escalations

export const URGENCIES = ['ROUTINE', 'URGENT', 'EMERGENCY'] as const;
export const ESCALATION_SOURCES = ['VITALS', 'OBSERVATION', 'MEDICATION', 'OTHER'] as const;
export const ESCALATION_STATUSES = ['OPEN', 'ACKNOWLEDGED', 'RESOLVED'] as const;
export const createEscalationSchema = z.strictObject({
  residentId: id,
  urgency: z.enum(URGENCIES),
  source: z.enum(ESCALATION_SOURCES),
  summary: required(2000),
});
export const acknowledgeEscalationSchema = z.strictObject({ response: required(2000), version });
export const resolveEscalationSchema = z.strictObject({ resolution: required(2000), version });
export const escalationQuerySchema = paginationQuerySchema.extend({
  status: z.enum(ESCALATION_STATUSES).optional(),
  residentId: id.optional(),
});

// Laboratory

export const LAB_STATUSES = [
  'REQUESTED',
  'SAMPLE_COLLECTED',
  'RESULTED',
  'REVIEWED',
  'CANCELLED',
] as const;
export const createLabSchema = z.strictObject({
  residentId: id,
  tests: required(500),
  reason: required(1000),
  priority: z.enum(URGENCIES),
});
export const labResultSchema = z.strictObject({
  summary: required(4000),
  abnormal: z.boolean(),
  documentId: optionalId,
  version,
});
export const labReviewSchema = z.strictObject({ note: required(2000), version });
export const labCancelSchema = z.strictObject({ reason: required(1000), version });
export const labCollectSchema = z.strictObject({ version });
export const labQuerySchema = paginationQuerySchema.extend({
  status: z.enum(LAB_STATUSES).optional(),
  residentId: id.optional(),
});

export const clinicalReportQuerySchema = z
  .strictObject({ from: date, to: date })
  .refine((value) => value.from <= value.to, { path: ['to'], message: 'End after the start' })
  .refine((value) => (Date.parse(value.to) - Date.parse(value.from)) / 86_400_000 <= 92, {
    path: ['to'],
    message: 'Choose at most 93 days',
  });

// Rehabilitation

export const REHAB_PLAN_STATUSES = ['DRAFT', 'ACTIVE', 'COMPLETED', 'DISCONTINUED'] as const;
export const SESSION_STATUSES = [
  'SCHEDULED',
  'ATTENDED',
  'DECLINED',
  'MISSED',
  'CANCELLED',
] as const;

export const rehabGoalSchema = z.strictObject({
  description: required(500),
  target: optionalText(300),
});
export const rehabExerciseSchema = z.strictObject({
  name: required(160),
  instructions: required(2000),
  frequency: required(160),
});
const rehabHeader = {
  title: required(160),
  startsOn: date,
  reviewOn: date,
  precautions: optionalText(2000),
};
const reviewAfterStart = (value: { startsOn: string; reviewOn: string }) =>
  value.reviewOn > value.startsOn;
const REVIEW_AFTER_START = {
  path: ['reviewOn'],
  message: 'This must be after the start date',
};
export const createRehabPlanSchema = z
  .strictObject({ residentId: id, ...rehabHeader, copyFromId: optionalId })
  .refine(reviewAfterStart, REVIEW_AFTER_START);
export const updateRehabPlanSchema = z
  .strictObject({
    ...rehabHeader,
    goals: z.array(rehabGoalSchema).max(20),
    exercises: z.array(rehabExerciseSchema).max(40),
    version,
  })
  .refine(reviewAfterStart, REVIEW_AFTER_START);
export const activateRehabPlanSchema = z.strictObject({ version });
export const closeRehabPlanSchema = z.strictObject({
  outcome: z.enum(['COMPLETED', 'DISCONTINUED']),
  note: required(2000),
  version,
});
export const rehabProgressSchema = z.strictObject({
  rating: z.enum(PROGRESS_RATINGS),
  note: required(2000),
});
export const rehabPlanQuerySchema = paginationQuerySchema.extend({
  status: z.enum(REHAB_PLAN_STATUSES).optional(),
  residentId: id.optional(),
});

export const createSessionSchema = z.strictObject({
  residentId: id,
  planId: optionalId,
  sessionDate: date,
  startTime: time,
  durationMinutes: z.coerce.number().int().min(5, 'At least 5 minutes').max(240),
  purpose: required(300),
});
export const sessionOutcomeSchema = z
  .strictObject({
    status: z.enum(['ATTENDED', 'DECLINED', 'MISSED', 'CANCELLED']),
    notes: optionalText(4000),
    painBefore: measure(0, 10),
    painAfter: measure(0, 10),
    version,
  })
  .refine((value) => !!value.notes, { path: ['notes'], message: 'Say what happened' });
export const therapySessionQuerySchema = paginationQuerySchema.extend({
  status: z.enum(SESSION_STATUSES).optional(),
  residentId: id.optional(),
  when: z.enum(['today', 'upcoming', 'past']).optional(),
});

export const assignEquipmentSchema = z.strictObject({
  residentId: id,
  item: required(160),
  identifier: optionalText(80),
  instructions: optionalText(1000),
  assignedOn: date,
});
export const returnEquipmentSchema = z.strictObject({
  returnedOn: date,
  note: required(1000),
  version,
});
export const equipmentQuerySchema = paginationQuerySchema.extend({
  residentId: id.optional(),
  returned: flag,
});

// Incidents

export const INCIDENT_CATEGORIES = [
  'FALL',
  'INJURY',
  'MEDICATION',
  'DETERIORATION',
  'SAFETY',
  'BEHAVIOURAL',
  'OPERATIONAL',
] as const;
export const INCIDENT_SEVERITIES = ['LOW', 'MODERATE', 'HIGH', 'CRITICAL'] as const;
export const INCIDENT_STATUSES = ['REPORTED', 'UNDER_REVIEW', 'RESOLVED'] as const;

export const createIncidentSchema = z.strictObject({
  facilityId: id,
  branchId: optionalId,
  residentId: optionalId,
  category: z.enum(INCIDENT_CATEGORIES),
  severity: z.enum(INCIDENT_SEVERITIES),
  occurredAt: instant,
  location: required(160),
  description: required(4000),
  immediateAction: optionalText(2000),
});
export const incidentNoteSchema = z.strictObject({
  note: required(2000),
  documentId: optionalId,
});
export const incidentReviewSchema = z.strictObject({
  severity: z.enum(INCIDENT_SEVERITIES),
  note: required(2000),
  version,
});
export const incidentActionSchema = z.strictObject({
  description: required(1000),
  assigneeId: optionalId,
  dueOn: z.union([z.literal('').transform(() => null), date]).nullish(),
});
export const completeActionSchema = z.strictObject({ outcome: required(1000) });
export const resolveIncidentSchema = z.strictObject({ resolution: required(4000), version });
export const reopenIncidentSchema = z.strictObject({ reason: required(2000), version });
export const incidentQuerySchema = paginationQuerySchema.extend({
  status: z.enum(INCIDENT_STATUSES).optional(),
  category: z.enum(INCIDENT_CATEGORIES).optional(),
  severity: z.enum(INCIDENT_SEVERITIES).optional(),
  residentId: id.optional(),
});

// Emergencies

export const EMERGENCY_CATEGORIES = [
  'MEDICAL',
  'FALL',
  'FIRE',
  'MISSING_PERSON',
  'SECURITY',
  'OTHER',
] as const;
export const EMERGENCY_STATUSES = [
  'ACTIVE',
  'ACKNOWLEDGED',
  'RESPONDING',
  'RESOLVED',
  'FALSE_ALARM',
] as const;

export const raiseEmergencySchema = z.strictObject({
  facilityId: id,
  branchId: optionalId,
  residentId: optionalId,
  incidentId: optionalId,
  category: z.enum(EMERGENCY_CATEGORIES),
  location: required(160),
  details: optionalText(2000),
});
export const emergencyNoteSchema = z.strictObject({ note: required(2000) });
export const emergencyStatusSchema = z
  .strictObject({
    status: z.enum(['RESPONDING', 'RESOLVED', 'FALSE_ALARM']),
    note: optionalText(2000),
    version,
  })
  .refine((value) => value.status === 'RESPONDING' || !!value.note, {
    path: ['note'],
    message: 'Describe the outcome',
  });
export const assignResponderSchema = z.strictObject({ userId: id });
export const escalateEmergencySchema = z.strictObject({ note: required(2000), version });
export const emergencyReviewSchema = z.strictObject({ review: required(4000), version });
export const emergencyQuerySchema = paginationQuerySchema.extend({
  status: z.enum(EMERGENCY_STATUSES).optional(),
  open: flag,
});
export const emergencyInstructionSchema = z.strictObject({
  facilityId: id,
  category: z.enum(EMERGENCY_CATEGORIES),
  instructions: required(4000),
});

export type CreateRecordInput = z.output<typeof createRecordSchema>;
export type UpdateRecordInput = z.output<typeof updateRecordSchema>;
export type SignRecordInput = z.output<typeof signRecordSchema>;
export type AmendRecordInput = z.output<typeof amendRecordSchema>;
export type ReviewRecordInput = z.output<typeof reviewRecordSchema>;
export type RecordQuery = z.output<typeof recordQuerySchema>;
export type CreateAllergyInput = z.output<typeof createAllergySchema>;
export type UpdateAllergyInput = z.output<typeof updateAllergySchema>;
export type NoKnownAllergiesInput = z.output<typeof noKnownAllergiesSchema>;
export type CreateVitalsInput = z.output<typeof createVitalsSchema>;
export type CorrectVitalsInput = z.output<typeof correctVitalsSchema>;
export type VitalQuery = z.output<typeof vitalQuerySchema>;
export type CreateThresholdInput = z.output<typeof createThresholdSchema>;
export type CreateEscalationInput = z.output<typeof createEscalationSchema>;
export type AcknowledgeEscalationInput = z.output<typeof acknowledgeEscalationSchema>;
export type ResolveEscalationInput = z.output<typeof resolveEscalationSchema>;
export type EscalationQuery = z.output<typeof escalationQuerySchema>;
export type CreateLabInput = z.output<typeof createLabSchema>;
export type LabResultInput = z.output<typeof labResultSchema>;
export type LabReviewInput = z.output<typeof labReviewSchema>;
export type LabCancelInput = z.output<typeof labCancelSchema>;
export type LabCollectInput = z.output<typeof labCollectSchema>;
export type LabQuery = z.output<typeof labQuerySchema>;
export type ClinicalReportQuery = z.output<typeof clinicalReportQuerySchema>;
export type CreateRehabPlanInput = z.output<typeof createRehabPlanSchema>;
export type UpdateRehabPlanInput = z.output<typeof updateRehabPlanSchema>;
export type ActivateRehabPlanInput = z.output<typeof activateRehabPlanSchema>;
export type CloseRehabPlanInput = z.output<typeof closeRehabPlanSchema>;
export type RehabProgressInput = z.output<typeof rehabProgressSchema>;
export type RehabPlanQuery = z.output<typeof rehabPlanQuerySchema>;
export type CreateSessionInput = z.output<typeof createSessionSchema>;
export type SessionOutcomeInput = z.output<typeof sessionOutcomeSchema>;
export type TherapySessionQuery = z.output<typeof therapySessionQuerySchema>;
export type AssignEquipmentInput = z.output<typeof assignEquipmentSchema>;
export type ReturnEquipmentInput = z.output<typeof returnEquipmentSchema>;
export type EquipmentQuery = z.output<typeof equipmentQuerySchema>;
export type CreateIncidentInput = z.output<typeof createIncidentSchema>;
export type IncidentNoteInput = z.output<typeof incidentNoteSchema>;
export type IncidentReviewInput = z.output<typeof incidentReviewSchema>;
export type IncidentActionInput = z.output<typeof incidentActionSchema>;
export type CompleteActionInput = z.output<typeof completeActionSchema>;
export type ResolveIncidentInput = z.output<typeof resolveIncidentSchema>;
export type ReopenIncidentInput = z.output<typeof reopenIncidentSchema>;
export type IncidentQuery = z.output<typeof incidentQuerySchema>;
export type RaiseEmergencyInput = z.output<typeof raiseEmergencySchema>;
export type EmergencyNoteInput = z.output<typeof emergencyNoteSchema>;
export type EmergencyStatusInput = z.output<typeof emergencyStatusSchema>;
export type AssignResponderInput = z.output<typeof assignResponderSchema>;
export type EscalateEmergencyInput = z.output<typeof escalateEmergencySchema>;
export type EmergencyReviewInput = z.output<typeof emergencyReviewSchema>;
export type EmergencyQuery = z.output<typeof emergencyQuerySchema>;
export type EmergencyInstructionInput = z.output<typeof emergencyInstructionSchema>;
