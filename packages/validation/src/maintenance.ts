/** Assets and maintenance. */
import { z } from 'zod';
import { paginationQuerySchema } from './pagination.js';

const id = z.uuid('Choose one');
const version = z.number().int().min(1);
const required = (max: number) => z.string().trim().min(1, 'Required').max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullish();
const optionalId = z.union([z.literal('').transform(() => null), z.uuid()]).nullish();
const date = z.iso.date('Enter a date');
const optionalDate = z.union([z.literal('').transform(() => null), z.iso.date()]).nullish();
const money = z.coerce
  .number('Enter a number')
  .positive('Enter more than zero')
  .max(100_000_000)
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, 'Use two decimal places');
const optionalMoney = z.union([z.literal('').transform(() => null), money]).nullish();
const optionalCurrency = z
  .union([
    z.literal('').transform(() => null),
    z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/, 'Use a three-letter currency code'),
  ])
  .nullish();
const email = z.union([z.literal('').transform(() => null), z.email('Enter an email')]).nullish();

export const ASSET_CATEGORIES = [
  'MEDICAL_EQUIPMENT',
  'MOBILITY',
  'FURNITURE',
  'APPLIANCE',
  'IT',
  'BUILDING_SYSTEM',
  'SAFETY',
  'OTHER',
] as const;
export const ASSET_CONDITIONS = ['GOOD', 'FAIR', 'POOR', 'OUT_OF_ORDER'] as const;
export const MAINTENANCE_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export const MAINTENANCE_REQUEST_STATUSES = [
  'OPEN',
  'ACCEPTED',
  'DECLINED',
  'DONE',
  'CANCELLED',
] as const;
export const WORK_ORDER_KINDS = ['REPAIR', 'PREVENTIVE', 'INSPECTION', 'SERVICE'] as const;
export const WORK_ORDER_STATUSES = [
  'OPEN',
  'IN_PROGRESS',
  'ON_HOLD',
  'COMPLETED',
  'VERIFIED',
  'CANCELLED',
] as const;
export const CHECK_RESULTS = ['PASS', 'FAIL', 'NOT_APPLICABLE'] as const;

const assetShape = {
  tag: required(40),
  name: required(160),
  category: z.enum(ASSET_CATEGORIES),
  serialNumber: optionalText(80),
  roomId: optionalId,
  location: optionalText(160),
  supplierId: optionalId,
  purchasedOn: optionalDate,
  purchaseCost: optionalMoney,
  currency: optionalCurrency,
  warrantyExpiresOn: optionalDate,
  condition: z.enum(ASSET_CONDITIONS),
  note: optionalText(1000),
  /** The person or department it is assigned to. */
  assignedTo: optionalText(160),
};
const priced = (value: { purchaseCost?: number | null; currency?: string | null }) =>
  !value.purchaseCost || !!value.currency;
const PRICED = { path: ['currency'], message: 'Say which currency the cost is in' };
export const createAssetSchema = z
  .strictObject({ facilityId: id, ...assetShape })
  .refine(priced, PRICED);
export const updateAssetSchema = z.strictObject({ ...assetShape, version }).refine(priced, PRICED);
export const transferAssetSchema = z.strictObject({
  facilityId: id,
  roomId: optionalId,
  location: optionalText(160),
  reason: required(500),
  version,
});
export const DISPOSAL_METHODS = [
  'SCRAPPED',
  'SOLD',
  'DONATED',
  'RETURNED_TO_SUPPLIER',
  'LOST',
  'OTHER',
] as const;
export const retireAssetSchema = z.strictObject({
  reason: required(500),
  disposalMethod: z.enum(DISPOSAL_METHODS).default('OTHER'),
  version,
});
export const assetQuerySchema = paginationQuerySchema.extend({
  facilityId: z.uuid().optional(),
  category: z.enum(ASSET_CATEGORIES).optional(),
  state: z.enum(['current', 'retired', 'attention']).optional(),
});

export const maintenanceRequestSchema = z.strictObject({
  facilityId: id,
  title: required(160),
  description: required(2000),
  priority: z.enum(MAINTENANCE_PRIORITIES),
  roomId: optionalId,
  assetId: optionalId,
  bedId: optionalId,
  /** A part of the building that is not a room. */
  area: optionalText(160),
});
export const answerRequestSchema = z.strictObject({
  decision: z.enum(['DECLINED', 'CANCELLED']),
  note: required(500),
  version,
});
export const maintenanceQuerySchema = paginationQuerySchema.extend({
  status: z.string().max(24).optional(),
  priority: z.enum(MAINTENANCE_PRIORITIES).optional(),
});

const checklist = z.array(required(200)).max(40);
const orderShape = {
  title: required(160),
  priority: z.enum(MAINTENANCE_PRIORITIES),
  assigneeId: optionalId,
  contractorId: optionalId,
  dueOn: date,
  takesRoomOut: z.boolean(),
};
export const createWorkOrderSchema = z
  .strictObject({
    facilityId: id,
    requestId: optionalId,
    kind: z.enum(WORK_ORDER_KINDS),
    roomId: optionalId,
    assetId: optionalId,
    bedId: optionalId,
    vehicleId: optionalId,
    area: optionalText(160),
    checklist: checklist.default([]),
    ...orderShape,
  })
  .refine((v) => !v.takesRoomOut || !!v.roomId, {
    path: ['roomId'],
    message: 'Choose the room to take out of use',
  });
export const updateWorkOrderSchema = z.strictObject({ ...orderShape, version });
export const workOrderStepSchema = z
  .strictObject({
    status: z.enum(['IN_PROGRESS', 'ON_HOLD', 'CANCELLED']),
    note: optionalText(2000),
    version,
  })
  .refine((v) => v.status === 'IN_PROGRESS' || !!v.note, {
    path: ['note'],
    message: 'Give a reason',
  });
export const completeWorkOrderSchema = z.strictObject({
  outcome: required(2000),
  checks: z
    .array(
      z.strictObject({
        position: z.number().int().min(0),
        result: z.enum(CHECK_RESULTS),
        note: optionalText(500),
      }),
    )
    .max(40),
  /** The condition the asset was left in. */
  condition: z.union([z.literal('').transform(() => null), z.enum(ASSET_CONDITIONS)]).nullish(),
  version,
});
export const verifyWorkOrderSchema = z
  .strictObject({
    accepted: z.boolean(),
    note: optionalText(2000),
    version,
  })
  .refine((v) => v.accepted || !!v.note, { path: ['note'], message: 'Say what is wrong' });
export const workOrderCostSchema = z.strictObject({
  description: required(200),
  amount: money,
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Use a three-letter currency code'),
});
export const workOrderQuerySchema = paginationQuerySchema.extend({
  status: z.enum(WORK_ORDER_STATUSES).optional(),
  kind: z.enum(WORK_ORDER_KINDS).optional(),
  state: z.enum(['open', 'overdue', 'mine']).optional(),
  assetId: z.uuid().optional(),
  roomId: z.uuid().optional(),
});

const scheduleShape = {
  title: required(160),
  kind: z.enum(WORK_ORDER_KINDS),
  roomId: optionalId,
  assetId: optionalId,
  everyDays: z.coerce.number('Enter a number').int().min(1).max(3660),
  nextDueOn: date,
  checklist,
};
export const createScheduleSchema = z.strictObject({ facilityId: id, ...scheduleShape });
export const updateScheduleSchema = z.strictObject({
  ...scheduleShape,
  active: z.boolean(),
  version,
});

const contractorShape = {
  name: required(160),
  trade: required(80),
  phone: optionalText(32),
  email,
};
export const createContractorSchema = z.strictObject(contractorShape);
export const updateContractorSchema = z.strictObject({
  ...contractorShape,
  active: z.boolean(),
  version,
});

export type CreateAssetInput = z.output<typeof createAssetSchema>;
export type UpdateAssetInput = z.output<typeof updateAssetSchema>;
export type TransferAssetInput = z.output<typeof transferAssetSchema>;
export type RetireAssetInput = z.output<typeof retireAssetSchema>;
export type AssetQuery = z.output<typeof assetQuerySchema>;
export type MaintenanceRequestInput = z.output<typeof maintenanceRequestSchema>;
export type AnswerRequestInput = z.output<typeof answerRequestSchema>;
export type MaintenanceQuery = z.output<typeof maintenanceQuerySchema>;
export type CreateWorkOrderInput = z.output<typeof createWorkOrderSchema>;
export type UpdateWorkOrderInput = z.output<typeof updateWorkOrderSchema>;
export type WorkOrderStepInput = z.output<typeof workOrderStepSchema>;
export type CompleteWorkOrderInput = z.output<typeof completeWorkOrderSchema>;
export type VerifyWorkOrderInput = z.output<typeof verifyWorkOrderSchema>;
export type WorkOrderCostInput = z.output<typeof workOrderCostSchema>;
export type WorkOrderQuery = z.output<typeof workOrderQuerySchema>;
export type CreateScheduleInput = z.output<typeof createScheduleSchema>;
export type UpdateScheduleInput = z.output<typeof updateScheduleSchema>;
export type CreateContractorInput = z.output<typeof createContractorSchema>;
export type UpdateContractorInput = z.output<typeof updateContractorSchema>;
