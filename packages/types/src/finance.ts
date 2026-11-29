import type { Named } from './residents.js';

/** Money is always a decimal string with its currency beside it. */
export interface MoneyRow {
  currency: string;
  amount: string;
}

export interface FinanceOptions {
  facilities: (Named & { today: string })[];
  residents: (Named & { reference: string; facilityId: string; current: boolean })[];
  suppliers: Named[];
  orders: { id: string; reference: string; supplierId: string; facilityId: string }[];
}

export interface ChargeEntry {
  id: string;
  code: string;
  name: string;
  category: string;
  unitAmount: string;
  currency: string;
  active: boolean;
  version: number;
}

export interface PlanEntry {
  id: string;
  name: string;
  currency: string;
  lines: { chargeId: string; name: string; quantity: string; unitAmount: string }[];
  total: string;
  residents: number;
  active: boolean;
  version: number;
}

export interface BillingProfileEntry {
  id: string;
  resident: Named;
  reference: string;
  facility: Named;
  current: boolean;
  profile: {
    planId: string | null;
    planName: string | null;
    currency: string;
    payerName: string;
    payerEmail: string | null;
    payerAddress: string | null;
    chargeRoom: boolean;
    discountPercent: string;
    discountNote: string | null;
    dueDays: number;
    active: boolean;
    version: number;
  } | null;
  outstanding: MoneyRow[];
  unallocated: MoneyRow[];
}

export type InvoiceState = 'DRAFT' | 'ISSUED' | 'PART_PAID' | 'OVERDUE' | 'PAID' | 'VOID';

export interface InvoiceEntry {
  id: string;
  number: string | null;
  resident: Named;
  facility: Named;
  state: InvoiceState;
  currency: string;
  total: string;
  balance: string;
  recurringMonth: string | null;
  issuedOn: string | null;
  dueOn: string | null;
  payerName: string;
  version: number;
}

export interface InvoiceDetail extends InvoiceEntry {
  residentReference: string;
  payerAddress: string | null;
  note: string | null;
  dueDays: number;
  voidReason: string | null;
  createdBy: string;
  issuedBy: string | null;
  lines: {
    description: string;
    category: string;
    quantity: string;
    unitAmount: string;
    amount: string;
  }[];
  adjustments: {
    id: string;
    kind: string;
    amount: string;
    reason: string;
    status: 'PROPOSED' | 'APPROVED' | 'REJECTED';
    proposedBy: string;
    proposedByMe: boolean;
    decidedBy: string | null;
  }[];
  payments: { paymentId: string; receiptNumber: string; amount: string; at: string }[];
  transactions: { id: string; provider: string; amount: string; status: string; at: string }[];
}

export interface PaymentEntry {
  id: string;
  receiptNumber: string;
  resident: Named;
  facility: Named;
  method: string;
  amount: string;
  currency: string;
  unallocated: string;
  receivedOn: string;
  reference: string | null;
  payerName: string;
  status: 'RECORDED' | 'REVERSED';
  version: number;
}

export interface PaymentDetail extends PaymentEntry {
  note: string | null;
  recordedBy: string;
  reversal: { by: string; reason: string; at: string } | null;
  allocations: {
    invoiceId: string;
    number: string | null;
    amount: string;
  }[];
  history: { id: string; number: string | null; amount: string; reason: string | null }[];
}

export interface RefundEntry {
  id: string;
  paymentId: string;
  receiptNumber: string;
  resident: Named;
  amount: string;
  currency: string;
  reason: string;
  status: 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'PAID';
  requestedBy: string;
  requestedByMe: boolean;
  decidedBy: string | null;
  paidOn: string | null;
}

export interface SupplierInvoiceEntry {
  id: string;
  facility: Named;
  supplier: Named;
  order: { id: string; reference: string; received: string } | null;
  number: string;
  invoicedOn: string;
  dueOn: string;
  amount: string;
  paid: string;
  currency: string;
  note: string | null;
  state: 'RECORDED' | 'APPROVED' | 'PART_PAID' | 'PAID' | 'OVERDUE' | 'VOID';
  recordedBy: string;
  recordedByMe: boolean;
  approvedBy: string | null;
  approvedByMe: boolean;
  payments: { id: string; amount: string; method: string; paidOn: string }[];
  version: number;
}

export interface ExpenseEntry {
  id: string;
  reference: string;
  facility: Named;
  category: string;
  description: string;
  payee: string;
  amount: string;
  currency: string;
  spentOn: string;
  status: 'RECORDED' | 'APPROVED' | 'REJECTED' | 'PAID';
  recordedBy: string;
  recordedByMe: boolean;
  decidedBy: string | null;
  decidedByMe: boolean;
  decisionNote: string | null;
  paidOn: string | null;
  version: number;
}

export interface UnreconciledEntry {
  journalId: string;
  date: string;
  kind: string;
  memo: string;
  amount: string;
}

export interface ReconciliationEntry {
  id: string;
  reference: string;
  statementDate: string;
  currency: string;
  statementAmount: string;
  matchedAmount: string;
  difference: string;
  note: string | null;
  entries: number;
  by: string;
}

export interface JournalEntry {
  id: string;
  date: string;
  kind: string;
  memo: string;
  currency: string;
  lines: { account: string; debit: string | null; credit: string | null }[];
  reconciled: boolean;
}

export interface FinanceSummary {
  month: string;
  currencies: {
    currency: string;
    revenue: string;
    expenses: string | null;
    outstanding: string;
    overdue: string;
    cashIn: string | null;
    cashOut: string | null;
    payrollLiability: string | null;
  }[];
  counts: {
    outstandingInvoices: number;
    overdueInvoices: number;
    draftInvoices: number;
    adjustmentsToApprove: number;
    refundsToApprove: number | null;
    expensesToApprove: number | null;
    payablesToApprove: number | null;
    payrollToApprove: number | null;
  };
  recentPayments: PaymentEntry[];
}

export interface FinanceReport {
  from: string;
  to: string;
  currencies: {
    currency: string;
    billed: string;
    collected: string;
    revenue: string;
    badDebt: string;
    /** Ledger figures are for finance roles only. */
    expenses: string | null;
    payroll: string | null;
    supplierPayments: string | null;
    cashIn: string | null;
    cashOut: string | null;
    aging: { current: string; days30: string; days60: string; older: string };
  }[];
  byCategory: { currency: string; category: string; amount: string }[];
  byMethod: { currency: string; method: string; amount: string }[];
  months: {
    month: string;
    currency: string;
    revenue: string;
    expenses: string;
    cashIn: string;
    cashOut: string;
  }[];
}

export interface GatewayStatus {
  /** Null when no payment gateway is configured. */
  provider: string | null;
  methods: string[];
}
