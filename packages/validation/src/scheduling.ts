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
const time = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time, for example 08:30');
const days = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;

// Shifts

export const SHIFT_KINDS = ['MORNING', 'AFTERNOON', 'EVENING', 'NIGHT', 'CUSTOM'] as const;
export const AVAILABILITY_KINDS = ['UNAVAILABLE', 'PREFERRED'] as const;
export const SWAP_STATUSES = [
  'PENDING_COLLEAGUE',
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
] as const;

const patternShape = {
  name: required(80),
  kind: z.enum(SHIFT_KINDS),
  startTime: time,
  /** Earlier than or equal to the start means the shift ends the next day. */
  endTime: time,
  requiredStaff: z.coerce.number('Enter a number').int().min(0).max(100),
};
export const createShiftPatternSchema = z.strictObject({ facilityId: id, ...patternShape });
export const updateShiftPatternSchema = z.strictObject({
  ...patternShape,
  active: z.boolean(),
  version,
});

export const createShiftsSchema = z
  .strictObject({
    facilityId: id,
    branchId: optionalId,
    patternId: optionalId,
    startTime: time,
    endTime: time,
    from: date,
    /** Repeats until this day on the chosen weekdays; equal to the start for a single shift. */
    until: date,
    /** 1 for Monday to 7 for Sunday. */
    weekdays: z.array(z.number().int().min(1).max(7)).min(1, 'Choose at least one day').max(7),
    /** An empty list creates an open shift. */
    userIds: z.array(id).max(30),
    note: optionalText(500),
    /** Roster someone although they said they are unavailable. */
    overrideAvailability: z.boolean().default(false),
  })
  .refine((value) => value.until >= value.from, {
    path: ['until'],
    message: 'End on or after the start',
  })
  .refine((value) => days(value.from, value.until) <= 62, {
    path: ['until'],
    message: 'Repeat for at most 62 days',
  });
export const updateShiftSchema = z.strictObject({
  userId: optionalId,
  startTime: time,
  endTime: time,
  note: optionalText(500),
  overrideAvailability: z.boolean().default(false),
  version,
});
export const cancelShiftSchema = z.strictObject({ reason: required(500), version });
export const rosterQuerySchema = z
  .strictObject({
    from: date,
    to: date,
    facilityId: id.optional(),
    mine: z.enum(['true', 'false']).optional(),
  })
  .refine((value) => value.to >= value.from && days(value.from, value.to) <= 62, {
    path: ['to'],
    message: 'Choose at most 62 days',
  });

export const availabilitySchema = z
  .strictObject({
    kind: z.enum(AVAILABILITY_KINDS),
    startsOn: date,
    endsOn: date,
    note: optionalText(500),
  })
  .refine((value) => value.endsOn >= value.startsOn, {
    path: ['endsOn'],
    message: 'End on or after the start',
  });

export const requestSwapSchema = z.strictObject({
  shiftId: id,
  toUserId: id,
  note: optionalText(500),
});
export const answerSwapSchema = z.strictObject({ accept: z.boolean() });
export const decideSwapSchema = z
  .strictObject({ approve: z.boolean(), note: optionalText(500) })
  .refine((value) => value.approve || !!value.note, {
    path: ['note'],
    message: 'Say why it is refused',
  });

// Appointments

export const APPOINTMENT_CATEGORIES = [
  'MEDICAL',
  'THERAPY',
  'CONSULTATION',
  'EXTERNAL',
  'FAMILY_VISIT',
  'STAFF_MEETING',
  'NURSING',
  'NUTRITION',
] as const;
export const APPOINTMENT_STATUSES = ['SCHEDULED', 'COMPLETED', 'MISSED', 'CANCELLED'] as const;
export const REMINDER_MINUTES = [30, 60, 120, 1440] as const;

const appointmentShape = {
  category: z.enum(APPOINTMENT_CATEGORIES),
  title: required(160),
  location: optionalText(200),
  notes: optionalText(2000),
  /** Calendar day and wall-clock times at the facility. */
  date,
  startTime: time,
  endTime: time,
  attendeeIds: z.array(id).max(40),
  transportRequired: z.boolean(),
  transportNote: optionalText(500),
  /** How long before the start it appears in reminders; null for none. */
  remindMinutes: z
    .union([z.literal('').transform(() => null), z.coerce.number().int().min(5).max(10_080)])
    .nullish(),
};
type Times = { startTime: string; endTime: string; category: string; residentId?: string | null };
const endsLater = (value: Times) => value.endTime > value.startTime;
const LATER = { path: ['endTime'], message: 'End after the start' };
export const createAppointmentSchema = z
  .strictObject({
    facilityId: id,
    branchId: optionalId,
    residentId: optionalId,
    ...appointmentShape,
  })
  .refine(endsLater, LATER)
  .refine((value) => value.category === 'STAFF_MEETING' || !!value.residentId, {
    path: ['residentId'],
    message: 'Choose the resident',
  });
export const updateAppointmentSchema = z
  .strictObject({ ...appointmentShape, reason: optionalText(500), version })
  .refine((value) => value.endTime > value.startTime, LATER);
export const closeAppointmentSchema = z.strictObject({
  status: z.enum(['COMPLETED', 'MISSED', 'CANCELLED']),
  note: required(2000),
  version,
});
export const appointmentQuerySchema = paginationQuerySchema.extend({
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  category: z.enum(APPOINTMENT_CATEGORIES).optional(),
  residentId: id.optional(),
  mine: z.enum(['true', 'false']).optional(),
  when: z.enum(['upcoming', 'past']).optional(),
  transport: z.enum(['true']).optional(),
});

// Calendar

export const CALENDAR_SOURCES = [
  'APPOINTMENT',
  'SHIFT',
  'THERAPY',
  'TASK',
  'LEAVE',
  'ACTIVITY',
  'TRIP',
  'MAINTENANCE',
] as const;
export const scheduleCalendarQuerySchema = z
  .strictObject({
    from: date,
    to: date,
    facilityId: id.optional(),
    branchId: id.optional(),
    source: z.enum(CALENDAR_SOURCES).optional(),
    mine: z.enum(['true', 'false']).optional(),
  })
  .refine((value) => value.to >= value.from && days(value.from, value.to) <= 62, {
    path: ['to'],
    message: 'Choose at most 62 days',
  });

export const bookingAvailabilitySchema = z
  .strictObject({ facilityId: id, date, startTime: time, endTime: time })
  .refine((value) => value.endTime > value.startTime, {
    path: ['endTime'],
    message: 'End after the start',
  });

// Task collaboration

export const taskChecklistSchema = z.strictObject({ label: required(200) });
export const taskCommentSchema = z.strictObject({ body: required(2000) });
export const taskCheckSchema = z.strictObject({ done: z.boolean() });

export type CreateShiftPatternInput = z.output<typeof createShiftPatternSchema>;
export type UpdateShiftPatternInput = z.output<typeof updateShiftPatternSchema>;
export type CreateShiftsInput = z.output<typeof createShiftsSchema>;
export type UpdateShiftInput = z.output<typeof updateShiftSchema>;
export type CancelShiftInput = z.output<typeof cancelShiftSchema>;
export type RosterQuery = z.output<typeof rosterQuerySchema>;
export type AvailabilityInput = z.output<typeof availabilitySchema>;
export type RequestSwapInput = z.output<typeof requestSwapSchema>;
export type AnswerSwapInput = z.output<typeof answerSwapSchema>;
export type DecideSwapInput = z.output<typeof decideSwapSchema>;
export type CreateAppointmentInput = z.output<typeof createAppointmentSchema>;
export type UpdateAppointmentInput = z.output<typeof updateAppointmentSchema>;
export type CloseAppointmentInput = z.output<typeof closeAppointmentSchema>;
export type AppointmentQuery = z.output<typeof appointmentQuerySchema>;
export type ScheduleCalendarQuery = z.output<typeof scheduleCalendarQuerySchema>;
export type TaskChecklistInput = z.output<typeof taskChecklistSchema>;
export type TaskCommentInput = z.output<typeof taskCommentSchema>;
export type TaskCheckInput = z.output<typeof taskCheckSchema>;
export type BookingAvailabilityQuery = z.output<typeof bookingAvailabilitySchema>;
