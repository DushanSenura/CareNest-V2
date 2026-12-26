/** Activities, visitors, reception and transportation. */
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
const time = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time, for example 08:30');
const flag = z.enum(['true', 'false']).optional();
const optionalWhole = (max: number) =>
  z
    .union([
      z.literal('').transform(() => null),
      z.coerce.number('Enter a number').int('Use a whole number').min(0).max(max),
    ])
    .nullish();
const optionalAmount = z
  .union([
    z.literal('').transform(() => null),
    z.coerce
      .number('Enter a number')
      .min(0)
      .max(100_000_000)
      .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, 'Two decimal places'),
  ])
  .nullish();
type Times = { startTime: string; endTime: string };
const endsLater = (value: Times) => value.endTime > value.startTime;
const LATER = { path: ['endTime'], message: 'End after the start' };

// Activities

export const ACTIVITY_CATEGORIES = [
  'GROUP_EXERCISE',
  'RECREATION',
  'SOCIAL',
  'CELEBRATION',
  'OUTING',
  'INDIVIDUAL',
  'OTHER',
] as const;
export const ACTIVITY_STATUSES = ['PLANNED', 'COMPLETED', 'CANCELLED'] as const;
export const PARTICIPATION_STATUSES = [
  'ENROLLED',
  'ATTENDED',
  'DECLINED',
  'ABSENT',
  'WITHDRAWN',
] as const;
export const ENGAGEMENT_LEVELS = ['LOW', 'MEDIUM', 'HIGH'] as const;

const activityShape = {
  title: required(160),
  category: z.enum(ACTIVITY_CATEGORIES),
  description: optionalText(2000),
  activityDate: date,
  startTime: time,
  endTime: time,
  location: optionalText(160),
  capacity: z
    .union([
      z.literal('').transform(() => null),
      z.coerce.number('Enter a number').int().min(1).max(500),
    ])
    .nullish(),
  resources: optionalText(1000),
  leaderId: optionalId,
  /** Other staff helping. */
  assistantIds: z.array(id).max(10).default([]),
};
export const createActivitySchema = z
  .strictObject({ facilityId: id, branchId: optionalId, ...activityShape })
  .refine(endsLater, LATER);
export const updateActivitySchema = z
  .strictObject({ ...activityShape, version })
  .refine(endsLater, LATER);
export const closeActivitySchema = z.strictObject({
  status: z.enum(['COMPLETED', 'CANCELLED']),
  outcome: required(2000),
  version,
});
export const activityQuerySchema = paginationQuerySchema.extend({
  status: z.enum(ACTIVITY_STATUSES).optional(),
  category: z.enum(ACTIVITY_CATEGORIES).optional(),
  when: z.enum(['upcoming', 'past']).optional(),
  residentId: id.optional(),
});
export const enrolSchema = z.strictObject({
  residentId: id,
  /** Why someone who prefers not to join this kind of activity is enrolled anyway. */
  preferenceOverride: optionalText(1000),
});
export const participationSchema = z.strictObject({
  status: z.enum(PARTICIPATION_STATUSES),
  engagement: z.union([z.literal('').transform(() => null), z.enum(ENGAGEMENT_LEVELS)]).nullish(),
  enjoyment: z
    .union([
      z.literal('').transform(() => null),
      z.coerce.number('Choose 1 to 5').int().min(1).max(5),
    ])
    .nullish(),
  feedback: optionalText(1000),
});
export const activityProfileSchema = z.strictObject({
  interests: optionalText(2000),
  declines: z.array(z.enum(ACTIVITY_CATEGORIES)),
  consentNote: optionalText(1000),
});
export const activityRestrictionSchema = z.strictObject({
  categories: z.array(z.enum(ACTIVITY_CATEGORIES)).min(1, 'Choose at least one'),
  reason: required(1000),
});
export const liftRestrictionSchema = z.strictObject({ note: required(1000) });
export const dateRangeSchema = z
  .strictObject({ from: date, to: date })
  .refine((v) => v.from <= v.to, { path: ['to'], message: 'End after the start' })
  .refine((v) => Date.parse(v.to) - Date.parse(v.from) <= 92 * 86_400_000, {
    path: ['to'],
    message: 'Choose at most 93 days',
  });

// Visitors and reception

export const VISIT_STATUSES = [
  'REQUESTED',
  'APPROVED',
  'REJECTED',
  'CHECKED_IN',
  'CHECKED_OUT',
  'CANCELLED',
  'NO_SHOW',
] as const;

const visitShape = {
  facilityId: id,
  residentId: id,
  /** A returning visitor, or null with a name for a new one. */
  visitorId: optionalId,
  visitorName: optionalText(160),
  visitorPhone: optionalText(32),
  relationship: optionalText(60),
  purpose: required(300),
  visitDate: date,
  startTime: time,
  endTime: time,
  partySize: z.coerce.number('Enter a number').int().min(1).max(20),
  /** Why a visit outside visiting hours is allowed. */
  hoursOverride: optionalText(500),
};
export const createVisitSchema = z
  .strictObject({ ...visitShape, walkIn: z.boolean().default(false) })
  .refine(endsLater, LATER)
  .refine((value) => !!value.visitorId || !!value.visitorName, {
    path: ['visitorName'],
    message: 'Enter the visitor’s name',
  });
export const decideVisitSchema = z
  .strictObject({
    decision: z.enum(['APPROVED', 'REJECTED']),
    note: optionalText(500),
    version,
  })
  .refine((value) => value.decision === 'APPROVED' || !!value.note, {
    path: ['note'],
    message: 'Say why it is refused',
  });
export const visitActionSchema = z.strictObject({ version });
export const closeVisitSchema = z.strictObject({
  status: z.enum(['CANCELLED', 'NO_SHOW']),
  note: required(500),
  version,
});
export const visitQuerySchema = paginationQuerySchema.extend({
  status: z.enum(VISIT_STATUSES).optional(),
  residentId: id.optional(),
  when: z.enum(['today', 'upcoming', 'past']).optional(),
});
export const visitorRestrictionSchema = z.strictObject({
  /** Null restricts visits to every resident. */
  residentId: optionalId,
  reason: required(1000),
});
export const callSchema = z.strictObject({
  facilityId: id,
  callerName: required(160),
  callerPhone: optionalText(32),
  subject: required(300),
  forName: optionalText(160),
  note: optionalText(1000),
  followUpNeeded: z.boolean(),
});
export const deliverySchema = z.strictObject({
  facilityId: id,
  recipient: required(160),
  residentId: optionalId,
  description: required(300),
  carrier: optionalText(160),
});
export const handOverSchema = z.strictObject({ handedTo: required(160) });
export const receptionQuerySchema = paginationQuerySchema.extend({ open: flag });

export const updateVisitorSchema = z.strictObject({
  name: required(160),
  phone: optionalText(32),
  /** Whether the visitor agrees to their contact details being kept. */
  contactConsent: z.boolean(),
  consentNote: optionalText(500),
});

// Transportation

export const boardingSchema = z.strictObject({
  stage: z.enum(['PICKED_UP', 'DROPPED_OFF']),
  version,
});
export const availabilityQuerySchema = z
  .strictObject({ date, from: time, to: time })
  .refine((v) => v.to > v.from, { path: ['to'], message: 'End after the start' });
export const vehicleFaultSchema = z.strictObject({
  title: required(160),
  description: required(2000),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']),
  takeOutOfService: z.boolean(),
});

export const TRIP_STATUSES = [
  'REQUESTED',
  'APPROVED',
  'SCHEDULED',
  'ASSIGNED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
] as const;
export const VEHICLE_STATUSES = ['AVAILABLE', 'OUT_OF_SERVICE', 'RETIRED'] as const;
export const VEHICLE_LOG_KINDS = ['FUEL', 'SERVICE', 'EXPENSE'] as const;

const tripShape = {
  purpose: required(300),
  pickup: required(200),
  destination: required(200),
  tripDate: date,
  departTime: time,
  returnTime: time,
  passengers: z.coerce.number('Enter a number').int().min(1).max(60),
  wheelchairRequired: z.boolean(),
  notes: optionalText(1000),
};
const tripTimes = (v: { departTime: string; returnTime: string }) => v.returnTime > v.departTime;
const BACK = { path: ['returnTime'], message: 'Return after departing' };
export const requestTripSchema = z
  .strictObject({
    facilityId: id,
    residentId: optionalId,
    appointmentId: optionalId,
    ...tripShape,
  })
  .refine(tripTimes, BACK);
export const approveTripSchema = z.strictObject({ version });
export const scheduleTripSchema = z.strictObject({ ...tripShape, version }).refine(tripTimes, BACK);
export const assignTripSchema = z.strictObject({ vehicleId: id, driverId: id, version });
export const startTripSchema = z.strictObject({ odometerStart: optionalWhole(5_000_000), version });
export const completeTripSchema = z.strictObject({
  odometerEnd: optionalWhole(5_000_000),
  outcome: required(1000),
  version,
});
export const cancelTripSchema = z.strictObject({ reason: required(1000), version });
export const tripQuerySchema = paginationQuerySchema.extend({
  status: z.enum(TRIP_STATUSES).optional(),
  when: z.enum(['today', 'upcoming', 'past']).optional(),
  residentId: id.optional(),
});

const vehicleShape = {
  registration: required(32),
  name: required(120),
  seats: z.coerce.number('Enter a number').int().min(1).max(80),
  wheelchairSpaces: z.coerce.number('Enter a number').int().min(0).max(20),
  status: z.enum(VEHICLE_STATUSES),
  serviceDueOn: optionalDate,
  insuranceExpiresOn: optionalDate,
  permitExpiresOn: optionalDate,
  note: optionalText(1000),
};
export const createVehicleSchema = z.strictObject({ facilityId: id, ...vehicleShape });
export const updateVehicleSchema = z.strictObject({ ...vehicleShape, version });
export const vehicleLogSchema = z
  .strictObject({
    kind: z.enum(VEHICLE_LOG_KINDS),
    loggedOn: date,
    litres: optionalAmount,
    cost: optionalAmount,
    odometer: optionalWhole(5_000_000),
    note: required(500),
    tripId: optionalId,
  })
  .refine((value) => value.kind !== 'FUEL' || typeof value.litres === 'number', {
    path: ['litres'],
    message: 'Enter the litres',
  });
const driverShape = {
  name: required(160),
  userId: optionalId,
  phone: optionalText(32),
  licenceClass: optionalText(40),
  licenceExpiresOn: date,
  qualifications: optionalText(500),
  active: z.boolean(),
};
export const createDriverSchema = z.strictObject({ facilityId: id, ...driverShape });
export const updateDriverSchema = z.strictObject({ ...driverShape, version });

export type CreateActivityInput = z.output<typeof createActivitySchema>;
export type UpdateActivityInput = z.output<typeof updateActivitySchema>;
export type CloseActivityInput = z.output<typeof closeActivitySchema>;
export type ActivityQuery = z.output<typeof activityQuerySchema>;
export type EnrolInput = z.output<typeof enrolSchema>;
export type ParticipationInput = z.output<typeof participationSchema>;
export type ActivityProfileInput = z.output<typeof activityProfileSchema>;
export type ActivityRestrictionInput = z.output<typeof activityRestrictionSchema>;
export type LiftRestrictionInput = z.output<typeof liftRestrictionSchema>;
export type DateRange = z.output<typeof dateRangeSchema>;
export type CreateVisitInput = z.output<typeof createVisitSchema>;
export type DecideVisitInput = z.output<typeof decideVisitSchema>;
export type VisitActionInput = z.output<typeof visitActionSchema>;
export type CloseVisitInput = z.output<typeof closeVisitSchema>;
export type VisitQuery = z.output<typeof visitQuerySchema>;
export type VisitorRestrictionInput = z.output<typeof visitorRestrictionSchema>;
export type CallInput = z.output<typeof callSchema>;
export type DeliveryInput = z.output<typeof deliverySchema>;
export type HandOverInput = z.output<typeof handOverSchema>;
export type ReceptionQuery = z.output<typeof receptionQuerySchema>;
export type UpdateVisitorInput = z.output<typeof updateVisitorSchema>;
export type BoardingInput = z.output<typeof boardingSchema>;
export type AvailabilityQuery = z.output<typeof availabilityQuerySchema>;
export type VehicleFaultInput = z.output<typeof vehicleFaultSchema>;
export type RequestTripInput = z.output<typeof requestTripSchema>;
export type ApproveTripInput = z.output<typeof approveTripSchema>;
export type ScheduleTripInput = z.output<typeof scheduleTripSchema>;
export type AssignTripInput = z.output<typeof assignTripSchema>;
export type StartTripInput = z.output<typeof startTripSchema>;
export type CompleteTripInput = z.output<typeof completeTripSchema>;
export type CancelTripInput = z.output<typeof cancelTripSchema>;
export type TripQuery = z.output<typeof tripQuerySchema>;
export type CreateVehicleInput = z.output<typeof createVehicleSchema>;
export type UpdateVehicleInput = z.output<typeof updateVehicleSchema>;
export type VehicleLogInput = z.output<typeof vehicleLogSchema>;
export type CreateDriverInput = z.output<typeof createDriverSchema>;
export type UpdateDriverInput = z.output<typeof updateDriverSchema>;
