import type { Named } from './residents.js';

export interface InventoryOptions {
  facilities: (Named & { today: string })[];
  locations: (Named & { facilityId: string; kind: string; active: boolean })[];
  items: (Named & {
    sku: string;
    unit: string;
    purchaseUnit: string | null;
    unitsPerPurchase: number;
    tracksExpiry: boolean;
  })[];
  suppliers: Named[];
  /** Kitchen ingredients stock can be handed to. Empty for those who cannot move stock. */
  ingredients: (Named & { unit: string })[];
}

export interface ItemEntry {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  barcode: string | null;
  purchaseUnit: string | null;
  unitsPerPurchase: number;
  tracksExpiry: boolean;
  active: boolean;
  onHand: number;
  /** The reorder level for the facility being viewed, if one facility is. */
  reorderLevel: number | null;
  low: boolean;
  version: number;
}

export interface LocationEntry {
  id: string;
  facility: Named;
  name: string;
  kind: 'WAREHOUSE' | 'STORE';
  active: boolean;
  lots: number;
  value: string;
  version: number;
}

export interface LotEntry {
  id: string;
  item: Named & { sku: string; unit: string };
  location: Named;
  facility: Named;
  batchNumber: string;
  expiresOn: string | null;
  expired: boolean;
  quantity: number;
  unitCost: string;
  value: string;
}

export interface InventoryMovementEntry {
  id: string;
  item: string;
  unit: string;
  location: string;
  batchNumber: string;
  kind: string;
  quantity: number;
  balanceAfter: number;
  reason: string | null;
  reference: string | null;
  by: string;
  at: string;
}

export interface CountEntry {
  id: string;
  location: Named;
  status: 'OPEN' | 'POSTED' | 'CANCELLED';
  note: string | null;
  startedBy: string;
  startedAt: string;
  closedBy: string | null;
  lines: {
    lotId: string;
    item: string;
    unit: string;
    batchNumber: string;
    expected: number;
    counted: number | null;
  }[];
  version: number;
}

export interface InventorySummary {
  items: number;
  lowStock: number;
  outOfStock: number;
  expiringSoon: number;
  incomingOrders: number;
  pendingRequests: number;
  /** Stock value at recorded cost, by currency of the orders that brought it in. */
  value: string;
}

export interface InventoryReport {
  from: string;
  to: string;
  value: string;
  movements: { kind: string; count: number; value: string }[];
  byCategory: { category: string; value: string }[];
  expiring: { item: string; location: string; quantity: number; expiresOn: string }[];
}

export interface SupplierEntry {
  id: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  note: string | null;
  categories: string[];
  active: boolean;
  performance: {
    orders: number;
    /** Share of ordered quantity received on finished orders. */
    filledPercent: number | null;
    /** Share of dated, fully received orders that arrived by the expected day. */
    onTimePercent: number | null;
  };
  version: number;
}

export interface PurchaseRequestEntry {
  id: string;
  reference: string;
  facility: Named;
  justification: string;
  neededBy: string | null;
  status: 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'ORDERED' | 'CANCELLED';
  requestedBy: string;
  requestedByMe: boolean;
  decidedBy: string | null;
  decisionNote: string | null;
  lines: {
    id: string;
    itemId: string | null;
    description: string;
    quantity: number;
    estimatedCost: string | null;
  }[];
  order: { id: string; reference: string } | null;
  createdAt: string;
  version: number;
}

export interface PurchaseOrderEntry {
  id: string;
  reference: string;
  facility: Named;
  supplier: Named;
  currency: string;
  expectedOn: string | null;
  status: 'DRAFT' | 'APPROVED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CLOSED' | 'CANCELLED';
  total: string;
  createdBy: string;
  createdByMe: boolean;
  approvedBy: string | null;
  invoices: 'NONE' | 'RECORDED' | 'APPROVED' | 'PARTLY_PAID' | 'PAID' | null;
  version: number;
}

export interface PurchaseOrderDetail extends PurchaseOrderEntry {
  note: string | null;
  closeReason: string | null;
  request: { id: string; reference: string } | null;
  lines: {
    id: string;
    itemId: string | null;
    description: string;
    unit: string | null;
    quantity: number;
    unitPrice: string;
    received: number;
  }[];
  receipts: {
    id: string;
    reference: string;
    deliveryNote: string;
    by: string;
    at: string;
    lines: { description: string; quantity: number }[];
  }[];
  /** What came in and may still be sent back, in stock units. */
  returnable: {
    movementId: string;
    description: string;
    batchNumber: string;
    location: string;
    unit: string;
    quantity: number;
  }[];
  returns: {
    id: string;
    reference: string;
    reason: string;
    supplierReference: string | null;
    by: string;
    at: string;
    lines: { description: string; quantity: number; unit: string }[];
  }[];
}

export interface QuotationEntry {
  id: string;
  supplier: { id: string; name: string };
  supplierReference: string;
  currency: string;
  amount: string;
  validUntil: string | null;
  note: string | null;
  recordedBy: string;
  chosen: { by: string; reason: string } | null;
}

export interface RecordDocumentEntry {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  uploadedBy: string;
  at: string;
  archivedReason: string | null;
}

export interface SupplierDetail {
  id: string;
  name: string;
  categories: string[];
  products: {
    id: string;
    name: string;
    supplierCode: string | null;
    itemId: string | null;
    unitPrice: string | null;
    currency: string | null;
  }[];
  contracts: {
    id: string;
    reference: string;
    title: string;
    startsOn: string;
    endsOn: string | null;
    note: string | null;
    state: 'UPCOMING' | 'CURRENT' | 'ENDED';
  }[];
  documents: RecordDocumentEntry[];
  /** Orders, returns and invoices of the caller's facilities, newest first. */
  history: {
    kind: 'ORDER' | 'RETURN' | 'INVOICE';
    id: string;
    reference: string;
    date: string;
    status: string;
    amount: string | null;
    currency: string | null;
  }[];
}

export interface ProcurementReport {
  from: string;
  to: string;
  requests: { status: string; count: number }[];
  orders: { status: string; count: number }[];
  deliveries: number;
  returns: number;
  bySupplier: { supplier: string; currency: string; orders: number; value: string }[];
  /** Supplier invoices dated in the period. */
  expenses: { currency: string; invoiced: string; paid: string }[];
}
