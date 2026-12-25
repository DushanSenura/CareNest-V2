import { z } from 'zod';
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
const optionalDate = z.union([z.literal('').transform(() => null), z.iso.date()]).nullish();
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const time = z.string().trim().regex(TIME, 'Use 24-hour time, for example 08:30');
const optionalTime = z.union([z.literal('').transform(() => null), time]).nullish();

export const SUPPORT_LEVELS = ['INDEPENDENT', 'SOME_HELP', 'FULL_HELP'] as const;
export const ASSESSMENT_KINDS = ['INITIAL', 'PERIODIC', 'CHANGE_IN_CONDITION'] as const;
export const PLAN_STATUSES = [
  'DRAFT',
  'PENDING_REVIEW',
  'ACTIVE',
  'SUPERSEDED',
  'COMPLETED',
] as const;
export const CARE_CATEGORIES = [
  'HYGIENE',
  'BATHING_GROOMING',
  'TOILETING',
  'MOBILITY',
  'MEALS',
  'HYDRATION',
  'SLEEP',
  'WELLBEING',
  'ACTIVITY',
  'OTHER',
] as const;
export const CARE_PRIORITIES = ['ROUTINE', 'IMPORTANT', 'CRITICAL'] as const;
export const CARE_OUTCOMES = ['DONE', 'PARTLY_DONE', 'REFUSED', 'NOT_DONE'] as const;
export const PROGRESS_RATINGS = ['ON_TRACK', 'AT_RISK', 'NOT_PROGRESSING', 'ACHIEVED'] as const;
export const REVIEW_OUTCOMES = ['CONTINUE', 'REVISE', 'COMPLETE'] as const;
export const OBSERVATION_CATEGORIES = [
  'GENERAL',
  'MOOD',
  'SKIN',
  'APPETITE',
  'SLEEP',
  'MOBILITY',
  'DISCOMFORT',
] as const;
export const TASK_STATUSES = ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'] as const;
export const TASK_RECURRENCES = ['NONE', 'DAILY', 'WEEKLY'] as const;
export const SHIFT_PERIODS = ['MORNING', 'AFTERNOON', 'NIGHT'] as const;

// Assessments

export const assessmentRecordSchema = z
  .strictObject({
    kind: z.enum(ASSESSMENT_KINDS),
    assessedOn: date,
    mobility: z.enum(SUPPORT_LEVELS),
    personalCare: z.enum(SUPPORT_LEVELS),
    continence: z.enum(SUPPORT_LEVELS),
    eating: z.enum(SUPPORT_LEVELS),
    summary: required(4000),
    recommendations: optionalText(4000),
    nextDueOn: optionalDate,
  })
  .refine((value) => !value.nextDueOn || value.nextDueOn > value.assessedOn, {
    path: ['nextDueOn'],
    message: 'This must be after the assessment date',
  });

// Plans and templates

export const careActivitySchema = z.strictObject({
  category: z.enum(CARE_CATEGORIES),
  title: required(160),
  instructions: optionalText(1000),
  priority: z.enum(CARE_PRIORITIES),
  times: z
    .array(time)
    .min(1, 'Give at least one time')
    .max(12)
    .transform((times) => [...new Set(times)].sort()),
  weekdays: z
    .array(z.number().int().min(1).max(7))
    .min(1, 'Choose at least one day')
    .max(7)
    .transform((days) => [...new Set(days)].sort()),
});

const goal = z.strictObject({
  description: required(500),
  targetOn: optionalDate,
});

const planFields = {
  title: required(160),
  startsOn: date,
  reviewOn: date,
  instructions: optionalText(4000),
  preferences: optionalText(2000),
  goals: z.array(goal).max(20),
  activities: z.array(careActivitySchema).max(60),
};
const reviewAfterStart = (value: { startsOn: string; reviewOn: string }) =>
  value.reviewOn > value.startsOn;
const REVIEW_AFTER_START = { path: ['reviewOn'], message: 'Review after the start date' };

export const createCarePlanSchema = z
  .strictObject({
    residentId: z.uuid('Choose a resident'),
    templateId: optionalId,
    title: planFields.title,
    startsOn: date,
    reviewOn: date,
  })
  .refine(reviewAfterStart, REVIEW_AFTER_START);
export const updateCarePlanSchema = z
  .strictObject({ ...planFields, version })
  .refine(reviewAfterStart, REVIEW_AFTER_START);

export const planActionSchema = z.strictObject({ version });
export const returnPlanSchema = z.strictObject({ version, note: required(1000) });
export const planReviewSchema = z
  .strictObject({
    version,
    outcome: z.enum(REVIEW_OUTCOMES),
    notes: required(4000),
    nextReviewOn: optionalDate,
  })
  .refine((value) => value.outcome !== 'CONTINUE' || !!value.nextReviewOn, {
    path: ['nextReviewOn'],
    message: 'Set the next review date',
  });

export const goalProgressSchema = z.strictObject({
  rating: z.enum(PROGRESS_RATINGS),
  note: required(1000),
});

export const carePlanQuerySchema = paginationQuerySchema.extend({
  status: z.enum(PLAN_STATUSES).optional(),
  residentId: id.optional(),
});

const templateFields = {
  name: required(160),
  description: optionalText(400),
  activities: z.array(careActivitySchema).min(1, 'Add at least one activity').max(60),
};
export const createTemplateSchema = z.strictObject(templateFields);
export const updateTemplateSchema = z.strictObject({
  ...templateFields,
  active: z.boolean(),
  version,
});

// Daily care

export const checklistQuerySchema = z.strictObject({
  date: z.iso.date().optional(),
  residentId: id.optional(),
  facilityId: id.optional(),
});

const outcomeFields = {
  outcome: z.enum(CARE_OUTCOMES),
  note: optionalText(2000),
  amount: z.number().int().min(0).max(10_000).nullish(),
  followUp: optionalText(1000),
};
const explained = (value: { outcome: string; note?: string | null }) =>
  value.outcome === 'DONE' || !!value.note;
const EXPLAINED = { path: ['note'], message: 'Say what happened' };

/** Either a scheduled slot (`activityId` and `dueTime`) or unscheduled care. */
export const recordCareSchema = z
  .strictObject({
    residentId: z.uuid('Choose a resident'),
    careDate: date,
    activityId: optionalId,
    dueTime: optionalTime,
    category: z.enum(CARE_CATEGORIES).nullish(),
    title: optionalText(160),
    ...outcomeFields,
  })
  .refine(explained, EXPLAINED)
  .refine((value) => !!value.activityId === !!value.dueTime, {
    path: ['dueTime'],
    message: 'A scheduled entry needs its time',
  })
  .refine((value) => !!value.activityId || (!!value.category && !!value.title), {
    path: ['title'],
    message: 'Describe the care given',
  });
export const correctCareSchema = z
  .strictObject({ ...outcomeFields, note: required(2000) })
  .refine(explained, EXPLAINED);

export const historyQuerySchema = paginationQuerySchema.extend({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

export const observationSchema = z.strictObject({
  category: z.enum(OBSERVATION_CATEGORIES),
  note: required(2000),
  concern: z.boolean(),
});

// Tasks

export const TASK_CATEGORIES = [
  'CARE',
  'HOUSEKEEPING',
  'MAINTENANCE',
  'KITCHEN',
  'ADMINISTRATION',
  'SAFETY',
  'OTHER',
] as const;

export const taskQuerySchema = paginationQuerySchema.extend({
  category: z.enum(TASK_CATEGORIES).optional(),
  facilityId: z.uuid().optional(),
  /** Finished tasks that still need a second person to check them. */
  awaiting: z.enum(['true']).optional(),
  status: z.enum(TASK_STATUSES).optional(),
  mine: z.enum(['true', 'false']).optional(),
  overdue: z.enum(['true', 'false']).optional(),
});

const taskFields = {
  title: required(160),
  description: optionalText(2000),
  priority: z.enum(CARE_PRIORITIES),
  dueOn: date,
  dueTime: optionalTime,
  recurrence: z.enum(TASK_RECURRENCES),
  assigneeId: optionalId,
  /** A team task, shared by the members of a department. */
  departmentId: optionalId,
  category: z.enum(TASK_CATEGORIES).optional(),
  requiresVerification: z
    .union([z.enum(['true', 'false']).transform((value) => value === 'true'), z.boolean()])
    .optional(),
};
export const createTaskSchema = z.strictObject({
  facilityId: z.uuid('Choose a facility'),
  branchId: optionalId,
  residentId: optionalId,
  ...taskFields,
});
export const updateTaskSchema = z.strictObject({ ...taskFields, version });
export const taskStatusSchema = z
  .strictObject({
    status: z.enum(TASK_STATUSES),
    note: optionalText(1000),
    version,
  })
  .refine((value) => value.status !== 'CANCELLED' || !!value.note, {
    path: ['note'],
    message: 'Say why it is cancelled',
  });
export const verifyTaskSchema = z
  .strictObject({ accepted: z.boolean(), note: optionalText(300), version })
  .refine((value) => value.accepted || !!value.note, {
    path: ['note'],
    message: 'Say what still needs doing',
  });
export const escalateTaskSchema = z.strictObject({ reason: required(300) });
export const taskDependencySchema = z.strictObject({ dependsOnId: z.uuid('Choose a task') });

export const assigneeQuerySchema = z.strictObject({
  facilityId: z.uuid(),
  residentId: id.optional(),
});

// Handover

export const handoverQuerySchema = paginationQuerySchema.extend({ facilityId: id.optional() });
export const createHandoverSchema = z.strictObject({
  facilityId: z.uuid('Choose a facility'),
  branchId: optionalId,
  shiftDate: date,
  period: z.enum(SHIFT_PERIODS),
  summary: required(4000),
  items: z
    .array(
      z.strictObject({
        residentId: z.uuid('Choose a resident'),
        note: required(1000),
        attention: z.boolean(),
      }),
    )
    .max(40),
});

// Reports

export const careReportQuerySchema = z
  .strictObject({
    from: date,
    to: date,
    facilityId: id.optional(),
  })
  .refine((value) => value.to >= value.from, { path: ['to'], message: 'This is before the start' })
  .refine((value) => Date.parse(value.to) - Date.parse(value.from) <= 92 * 86_400_000, {
    path: ['to'],
    message: 'Choose at most three months',
  });

export type AssessmentRecordInput = z.infer<typeof assessmentRecordSchema>;
export type CareActivityInput = z.infer<typeof careActivitySchema>;
export type CreateCarePlanInput = z.infer<typeof createCarePlanSchema>;
export type UpdateCarePlanInput = z.infer<typeof updateCarePlanSchema>;
export type PlanActionInput = z.infer<typeof planActionSchema>;
export type ReturnPlanInput = z.infer<typeof returnPlanSchema>;
export type PlanReviewInput = z.infer<typeof planReviewSchema>;
export type GoalProgressInput = z.infer<typeof goalProgressSchema>;
export type CarePlanQuery = z.infer<typeof carePlanQuerySchema>;
export type CreateTemplateInput = z.infer<typeof createTemplateSchema>;
export type UpdateTemplateInput = z.infer<typeof updateTemplateSchema>;
export type ChecklistQuery = z.infer<typeof checklistQuerySchema>;
export type RecordCareInput = z.infer<typeof recordCareSchema>;
export type CorrectCareInput = z.infer<typeof correctCareSchema>;
export type HistoryQuery = z.infer<typeof historyQuerySchema>;
export type ObservationInput = z.infer<typeof observationSchema>;
export type TaskQuery = z.infer<typeof taskQuerySchema>;
export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type TaskStatusInput = z.infer<typeof taskStatusSchema>;
export type HandoverQuery = z.infer<typeof handoverQuerySchema>;
export type CreateHandoverInput = z.infer<typeof createHandoverSchema>;
export type CareReportQuery = z.infer<typeof careReportQuerySchema>;

export type VerifyTaskInput = z.output<typeof verifyTaskSchema>;
export type EscalateTaskInput = z.output<typeof escalateTaskSchema>;
export type TaskDependencyInput = z.output<typeof taskDependencySchema>;
