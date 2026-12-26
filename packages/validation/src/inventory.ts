/** Inventory and procurement. */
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
const optionalDate = z.union([z.literal('').transform(() => null), z.iso.date()]).nullish();
const twoDecimals = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
const quantity = z.coerce
  .number('Enter a number')
  .positive('Enter more than zero')
  .max(1_000_000)
  .refine(twoDecimals, 'Use at most two decimal places');
const nonNegative = z.coerce
  .number('Enter a number')
  .min(0, 'Enter zero or more')
  .max(100_000_000)
  .refine(twoDecimals, 'Use at most two decimal places');
const currency = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'Use a three-letter currency code');
const email = z.union([z.literal('').transform(() => null), z.email('Enter an email')]).nullish();

export const LOCATION_KINDS = ['WAREHOUSE', 'STORE'] as const;
export const PURCHASE_REQUEST_STATUSES = [
  'SUBMITTED',
  'APPROVED',
  'REJECTED',
  'ORDERED',
  'CANCELLED',
] as const;
export const PURCHASE_ORDER_STATUSES = [
  'DRAFT',
  'APPROVED',
  'PARTIALLY_RECEIVED',
  'RECEIVED',
  'CLOSED',
  'CANCELLED',
] as const;
export const ISSUE_KINDS = ['ISSUED', 'RETURNED', 'SUPPLIER_RETURN', 'DAMAGED', 'EXPIRED'] as const;
/** Losses, which need the right to adjust stock. */
export const WRITE_OFF_KINDS: readonly string[] = ['DAMAGED', 'EXPIRED'];

const itemShape = {
  sku: required(40),
  name: required(160),
  category: required(80),
  unit: required(30),
  barcode: optionalText(64),
  purchaseUnit: optionalText(30),
  unitsPerPurchase: quantity,
  tracksExpiry: z.boolean(),
};
export const createItemSchema = z.strictObject(itemShape);
export const updateItemSchema = z.strictObject({ ...itemShape, active: z.boolean(), version });
export const itemQuerySchema = paginationQuerySchema.extend({
  category: z.string().max(80).optional(),
  facilityId: z.uuid().optional(),
  stock: z.enum(['low', 'out']).optional(),
});

export const createLocationSchema = z.strictObject({
  facilityId: id,
  name: required(120),
  kind: z.enum(LOCATION_KINDS),
});
export const updateLocationSchema = z.strictObject({
  name: required(120),
  kind: z.enum(LOCATION_KINDS),
  active: z.boolean(),
  version,
});
export const itemReorderSchema = z.strictObject({
  itemId: id,
  facilityId: id,
  level: nonNegative,
});

/** Stock that arrives without a purchase order, such as what is on the shelf at the start. */
export const openingStockSchema = z.strictObject({
  itemId: id,
  locationId: id,
  batchNumber: z.string().trim().max(60).default(''),
  expiresOn: optionalDate,
  quantity,
  unitCost: nonNegative,
  reason: required(500),
});
export const stockIssueSchema = z.strictObject({
  lotId: id,
  kind: z.enum(ISSUE_KINDS),
  quantity,
  reason: required(500),
});
export const stockTransferSchema = z.strictObject({
  lotId: id,
  toLocationId: id,
  quantity,
  reason: required(500),
});
export const stockAdjustmentSchema = z.strictObject({
  lotId: id,
  increase: z.boolean(),
  quantity,
  reason: required(500),
});
export const stockQuerySchema = paginationQuerySchema.extend({
  locationId: z.uuid().optional(),
  itemId: z.uuid().optional(),
});
export const startCountSchema = z.strictObject({ locationId: id, note: optionalText(500) });
export const saveCountSchema = z.strictObject({
  lines: z.array(z.strictObject({ lotId: id, counted: nonNegative })).max(2000),
  version,
});
export const countActionSchema = z.strictObject({ version });

const supplierShape = {
  name: required(160),
  contactName: optionalText(120),
  email,
  phone: optionalText(32),
  address: optionalText(300),
  note: optionalText(1000),
  categories: z.array(required(60)).max(12).default([]),
};
export const createSupplierSchema = z.strictObject(supplierShape);
export const updateSupplierSchema = z.strictObject({
  ...supplierShape,
  active: z.boolean(),
  version,
});

export const createPurchaseRequestSchema = z.strictObject({
  facilityId: id,
  justification: required(1000),
  neededBy: optionalDate,
  lines: z
    .array(
      z.strictObject({
        itemId: optionalId,
        description: required(200),
        quantity,
        estimatedCost: z.union([z.null(), nonNegative]).optional(),
      }),
    )
    .min(1, 'Add what you need')
    .max(50),
});
export const decideRequestSchema = z
  .strictObject({
    decision: z.enum(['APPROVED', 'REJECTED']),
    note: optionalText(500),
    version,
  })
  .refine((v) => v.decision === 'APPROVED' || !!v.note, {
    path: ['note'],
    message: 'Say why it is refused',
  });
export const closeProcurementSchema = z.strictObject({ reason: required(500), version });
export const purchaseQuerySchema = paginationQuerySchema.extend({
  status: z.string().max(24).optional(),
});

const orderShape = {
  supplierId: id,
  currency,
  expectedOn: optionalDate,
  note: optionalText(1000),
  lines: z
    .array(
      z.strictObject({
        itemId: optionalId,
        description: required(200),
        quantity,
        unitPrice: nonNegative,
      }),
    )
    .min(1, 'Add at least one line')
    .max(100),
};
export const createPurchaseOrderSchema = z.strictObject({
  facilityId: id,
  requestId: optionalId,
  ...orderShape,
});
export const updatePurchaseOrderSchema = z.strictObject({ ...orderShape, version });
export const approveOrderSchema = z.strictObject({ version });
export const goodsReceiptSchema = z.strictObject({
  locationId: id,
  deliveryNote: required(60),
  lines: z
    .array(
      z.strictObject({
        orderLineId: id,
        quantity,
        batchNumber: z.string().trim().max(60).default(''),
        expiresOn: optionalDate,
      }),
    )
    .min(1, 'Enter what arrived')
    .max(100),
  version,
});

export type CreateItemInput = z.output<typeof createItemSchema>;
export type UpdateItemInput = z.output<typeof updateItemSchema>;
export type ItemQuery = z.output<typeof itemQuerySchema>;
export type CreateLocationInput = z.output<typeof createLocationSchema>;
export type UpdateLocationInput = z.output<typeof updateLocationSchema>;
export type ItemReorderInput = z.output<typeof itemReorderSchema>;
export type OpeningStockInput = z.output<typeof openingStockSchema>;
export type StockIssueInput = z.output<typeof stockIssueSchema>;
export type StockTransferInput = z.output<typeof stockTransferSchema>;
export type StockAdjustmentInput = z.output<typeof stockAdjustmentSchema>;
export type StockQuery = z.output<typeof stockQuerySchema>;
export type StartCountInput = z.output<typeof startCountSchema>;
export type SaveCountInput = z.output<typeof saveCountSchema>;
export type CountActionInput = z.output<typeof countActionSchema>;
export type CreateSupplierInput = z.output<typeof createSupplierSchema>;
export type UpdateSupplierInput = z.output<typeof updateSupplierSchema>;
export type CreatePurchaseRequestInput = z.output<typeof createPurchaseRequestSchema>;
export type DecideRequestInput = z.output<typeof decideRequestSchema>;
export type CloseProcurementInput = z.output<typeof closeProcurementSchema>;
export type PurchaseQuery = z.output<typeof purchaseQuerySchema>;
export type CreatePurchaseOrderInput = z.output<typeof createPurchaseOrderSchema>;
export type UpdatePurchaseOrderInput = z.output<typeof updatePurchaseOrderSchema>;
export type ApproveOrderInput = z.output<typeof approveOrderSchema>;
export type GoodsReceiptInput = z.output<typeof goodsReceiptSchema>;

export const quotationSchema = z.strictObject({
  supplierId: id,
  supplierReference: required(60),
  currency,
  amount: z.coerce
    .number('Enter an amount')
    .positive('Enter an amount above zero')
    .max(999_999_999)
    .refine(twoDecimals, 'Use at most two decimals'),
  validUntil: optionalDate,
  note: optionalText(1000),
});
export const chooseQuotationSchema = z.strictObject({ reason: required(500) });
export const supplierReturnSchema = z.strictObject({
  reason: required(500),
  supplierReference: optionalText(60),
  lines: z
    .array(z.strictObject({ movementId: id, quantity }))
    .min(1, 'Return at least one item')
    .max(100),
});

export type QuotationInput = z.infer<typeof quotationSchema>;
export type ChooseQuotationInput = z.infer<typeof chooseQuotationSchema>;
export type SupplierReturnInput = z.infer<typeof supplierReturnSchema>;

export const supplierProductSchema = z
  .strictObject({
    itemId: optionalId,
    name: required(200),
    supplierCode: optionalText(60),
    unitPrice: z.union([z.literal('').transform(() => null), z.null(), nonNegative]).optional(),
    currency: z.union([z.literal('').transform(() => null), z.null(), currency]).optional(),
  })
  .refine((v) => v.unitPrice === undefined || v.unitPrice === null || !!v.currency, {
    path: ['currency'],
    message: 'Say which currency the price is in',
  });
export const supplierContractSchema = z
  .strictObject({
    reference: required(60),
    title: required(160),
    startsOn: z.iso.date('Choose a date'),
    endsOn: optionalDate,
    note: optionalText(1000),
  })
  .refine((v) => !v.endsOn || v.endsOn >= v.startsOn, {
    path: ['endsOn'],
    message: 'End on or after the start',
  });
export const recordDocumentSchema = z.strictObject({ title: required(160) });
export const kitchenTransferSchema = z.strictObject({
  lotId: id,
  ingredientId: id,
  /** Taken from stock, in the item's unit. */
  quantity,
  /** Added to the kitchen, in the ingredient's unit. */
  kitchenQuantity: quantity,
  reason: required(500),
});

export type SupplierProductInput = z.output<typeof supplierProductSchema>;
export type SupplierContractInput = z.output<typeof supplierContractSchema>;
export type RecordDocumentInput = z.output<typeof recordDocumentSchema>;
export type KitchenTransferInput = z.output<typeof kitchenTransferSchema>;
