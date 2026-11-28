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
const code = z
  .string()
  .trim()
  .toUpperCase()
  .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9-]{0,23}$/, 'Use letters, digits and hyphens'));

export const BED_STATUSES = [
  'AVAILABLE',
  'RESERVED',
  'OCCUPIED',
  'UNAVAILABLE',
  'MAINTENANCE',
] as const;
export const BED_CONDITIONS = ['IN_SERVICE', 'UNAVAILABLE', 'MAINTENANCE'] as const;
export const CLEANING_STATUSES = ['CLEAN', 'NEEDS_CLEANING', 'IN_PROGRESS'] as const;
export const ROOM_FEATURES = [
  'WHEELCHAIR_ACCESS',
  'ENSUITE',
  'CEILING_HOIST',
  'NURSE_CALL',
  'OXYGEN_POINT',
  'WINDOW_VIEW',
] as const;
export const INSPECTION_OUTCOMES = ['PASSED', 'ISSUES_FOUND', 'FAILED'] as const;
export const RESERVATION_STATUSES = ['ACTIVE', 'FULFILLED', 'CANCELLED'] as const;

export const facilityParamSchema = z.strictObject({ facilityId: z.uuid('Choose a facility') });
export const occupancyQuerySchema = z.strictObject({ facilityId: id.optional() });
export const calendarQuerySchema = z.strictObject({
  facilityId: z.uuid('Choose a facility'),
  from: date,
  days: z.coerce.number().int().min(7).max(31).default(14),
});
export const reservationQuerySchema = paginationQuerySchema.extend({
  facilityId: id.optional(),
  status: z.enum(RESERVATION_STATUSES).optional(),
});

export const createBuildingSchema = z.strictObject({
  facilityId: z.uuid('Choose a facility'),
  branchId: optionalId,
  code,
  name: required(160),
});
export const updateBuildingSchema = z.strictObject({
  name: required(160),
  status: z.enum(['ACTIVE', 'INACTIVE']),
  version,
});
export const createFloorSchema = z.strictObject({
  buildingId: z.uuid('Choose a building'),
  name: required(80),
  level: z.number('Enter a floor number').int().min(-5).max(100),
});

const rate = z
  .union([
    z.literal('').transform(() => null),
    z
      .string()
      .trim()
      .regex(/^\d{1,10}(\.\d{1,2})?$/, 'Enter an amount such as 1200.00'),
  ])
  .nullish();
const currency = z
  .union([
    z.literal('').transform(() => null),
    z
      .string()
      .trim()
      .toUpperCase()
      .pipe(z.string().regex(/^[A-Z]{3}$/, 'Use a three-letter currency code')),
  ])
  .nullish();
const roomTypeFields = {
  name: required(80),
  description: optionalText(400),
  monthlyRate: rate,
  currency,
};
const priced = (value: { monthlyRate?: string | null; currency?: string | null }) =>
  !value.monthlyRate === !value.currency;
const PRICED = { path: ['currency'], message: 'Give both a rate and a currency, or neither' };
export const createRoomTypeSchema = z.strictObject(roomTypeFields).refine(priced, PRICED);
export const updateRoomTypeSchema = z
  .strictObject({ ...roomTypeFields, version })
  .refine(priced, PRICED);

const roomFields = {
  number: code,
  roomTypeId: optionalId,
  features: z.array(z.enum(ROOM_FEATURES)).max(ROOM_FEATURES.length),
  note: optionalText(400),
};
export const createRoomSchema = z.strictObject({
  floorId: z.uuid('Choose a floor'),
  ...roomFields,
  beds: z.number('Enter the number of beds').int().min(1).max(8),
});
export const updateRoomSchema = z.strictObject({
  ...roomFields,
  inService: z.boolean(),
  version,
});
export const cleaningSchema = z.strictObject({
  cleaningStatus: z.enum(CLEANING_STATUSES),
  version,
});
export const inspectionSchema = z.strictObject({
  inspectedOn: date,
  outcome: z.enum(INSPECTION_OUTCOMES),
  notes: optionalText(2000),
});
export const addBedSchema = z.strictObject({ label: code });
export const bedConditionSchema = z.strictObject({
  condition: z.enum(BED_CONDITIONS),
  note: optionalText(400),
  version,
});
export const removeBedSchema = z.strictObject({ version: z.coerce.number().int().min(1) });

export const allocateSchema = z
  .strictObject({
    bedId: z.uuid('Choose a bed'),
    residentId: z.uuid('Choose a resident'),
    startsOn: date,
    temporary: z.boolean(),
    expectedEndOn: optionalDate,
    /** Required when this moves the resident out of another bed. */
    reason: optionalText(400),
  })
  .refine((value) => !value.temporary || !!value.expectedEndOn, {
    path: ['expectedEndOn'],
    message: 'Say when the temporary stay should end',
  })
  .refine((value) => !value.expectedEndOn || value.expectedEndOn >= value.startsOn, {
    path: ['expectedEndOn'],
    message: 'This is before the start date',
  });
export const endAllocationSchema = z.strictObject({ endedOn: date, reason: required(400) });
export const reserveSchema = z
  .strictObject({
    bedId: z.uuid('Choose a bed'),
    residentId: z.uuid('Choose a resident'),
    startsOn: date,
    endsOn: date,
    note: optionalText(400),
  })
  .refine((value) => value.endsOn >= value.startsOn, {
    path: ['endsOn'],
    message: 'This is before the start date',
  });
export const cancelReservationSchema = z.strictObject({ reason: required(400) });

export type OccupancyQuery = z.infer<typeof occupancyQuerySchema>;
export type CalendarQuery = z.infer<typeof calendarQuerySchema>;
export type ReservationQuery = z.infer<typeof reservationQuerySchema>;
export type CreateBuildingInput = z.infer<typeof createBuildingSchema>;
export type UpdateBuildingInput = z.infer<typeof updateBuildingSchema>;
export type CreateFloorInput = z.infer<typeof createFloorSchema>;
export type CreateRoomTypeInput = z.infer<typeof createRoomTypeSchema>;
export type UpdateRoomTypeInput = z.infer<typeof updateRoomTypeSchema>;
export type CreateRoomInput = z.infer<typeof createRoomSchema>;
export type UpdateRoomInput = z.infer<typeof updateRoomSchema>;
export type CleaningInput = z.infer<typeof cleaningSchema>;
export type InspectionInput = z.infer<typeof inspectionSchema>;
export type AddBedInput = z.infer<typeof addBedSchema>;
export type BedConditionInput = z.infer<typeof bedConditionSchema>;
export type AllocateInput = z.infer<typeof allocateSchema>;
export type EndAllocationInput = z.infer<typeof endAllocationSchema>;
export type ReserveInput = z.infer<typeof reserveSchema>;
export type CancelReservationInput = z.infer<typeof cancelReservationSchema>;
