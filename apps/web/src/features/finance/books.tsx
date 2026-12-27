'use client';

import type {
  ExpenseEntry,
  GatewayStatus,
  JournalEntry,
  ReconciliationEntry,
  SupplierInvoiceEntry,
  UnreconciledEntry,
  RecordDocumentEntry,
} from '@carenest/types';
import { Alert, Button, CheckboxField, EmptyState, TextField } from '@carenest/ui';
import {
  approvePayableSchema,
  decideExpenseSchema,
  EXPENSE_CATEGORIES,
  expenseSchema,
  PAYMENT_METHODS,
  payExpenseSchema,
  reconciliationSchema,
  supplierInvoiceSchema,
  supplierPaymentSchema,
  voidPayableSchema,
} from '@carenest/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RecordList, useRecords } from '@/components/forms/record-list';
import { Tabs } from '@/components/navigation/tabs';
import { RecordDocuments } from '@/components/forms/record-documents';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { choices, Facts, FilterSelect, formatDay, today } from '@/features/residents/shared';
import { useOwnFacility } from '@/features/schedule/shared';
import { errorMessage, getData } from '@/lib/api';
import { humanise } from '@/lib/format';
import { cash, figure, MoneyState, useFinanceOptions, useRequestKey } from './shared';

const payment = {
  method: z.string(),
  reference: z.string(),
  paidOn: z.string(),
  version: z.number(),
};
const paymentFields = [
  {
    name: 'method',
    label: 'How it was paid',
    type: 'select' as const,
    options: choices(PAYMENT_METHODS),
  },
  { name: 'reference', label: 'Bank or cheque reference', hint: 'Never enter a card number.' },
  { name: 'paidOn', label: 'Paid on', type: 'date' as const },
];

function BillDialog({ onClose }: { onClose: () => void }) {
  const save = useSave();
  const options = useFinanceOptions();
  const own = useOwnFacility();
  if (!options.data) return null;
  const { facilities, suppliers, orders } = options.data;
  const toBody = (v: Record<string, unknown>) => ({ ...v, amount: v.amount ?? '-' });
  return (
    <EntityDialog
      title="Record a supplier invoice"
      submitLabel="Save invoice"
      schema={formSchema(
        {
          facilityId: z.string().nullable(),
          supplierId: z.string().nullable(),
          orderId: z.string().nullable(),
          number: z.string(),
          invoicedOn: z.string(),
          dueOn: z.string(),
          amount: z.number().nullable(),
          currency: z.string(),
          note: z.string(),
        },
        supplierInvoiceSchema,
        toBody,
      )}
      fields={[
        {
          name: 'facilityId',
          label: 'Facility',
          type: 'select',
          placeholder: 'Choose a facility',
          options: facilities.map((f) => ({ value: f.id, label: f.name })),
          resets: ['orderId'],
        },
        {
          name: 'supplierId',
          label: 'Supplier',
          type: 'select',
          placeholder: 'Choose a supplier',
          options: suppliers.map((s) => ({ value: s.id, label: s.name })),
          resets: ['orderId'],
        },
        {
          name: 'orderId',
          label: 'Purchase order',
          type: 'select',
          placeholder: 'No order',
          options: (values) =>
            orders
              .filter(
                (o) => o.facilityId === values.facilityId && o.supplierId === values.supplierId,
              )
              .map((o) => ({ value: o.id, label: o.reference })),
        },
        { name: 'number', label: 'Supplier’s invoice number' },
        { name: 'invoicedOn', label: 'Invoice date', type: 'date' },
        { name: 'dueOn', label: 'Due', type: 'date' },
        { name: 'amount', label: 'Amount', type: 'number' },
        { name: 'currency', label: 'Currency' },
        { name: 'note', label: 'Note' },
      ]}
      defaults={{
        facilityId: own ?? (facilities.length === 1 ? facilities[0]!.id : null),
        supplierId: null,
        orderId: null,
        number: '',
        invoicedOn: today(),
        dueOn: today(),
        amount: null,
        currency: '',
        note: '',
      }}
      onSubmit={(values) =>
        save(
          'POST',
          '/finance/supplier-invoices',
          toBody(values as Record<string, unknown>),
          'Supplier invoice recorded.',
        )
      }
      onClose={onClose}
    />
  );
}

function PayBillDialog({ bill, onClose }: { bill: SupplierInvoiceEntry; onClose: () => void }) {
  const save = useSave();
  const headers = useRequestKey();
  const remaining = (Number(bill.amount) - Number(bill.paid)).toFixed(2);
  const toBody = (v: Record<string, unknown>) => ({ ...v, amount: v.amount ?? '-' });
  return (
    <EntityDialog
      title="Record supplier payment"
      description={`${bill.supplier.name} ${bill.number}: ${cash(bill.currency, remaining)} remaining.`}
      submitLabel="Save payment"
      schema={formSchema(
        { ...payment, amount: z.number().nullable() },
        supplierPaymentSchema,
        toBody,
      )}
      fields={[{ name: 'amount', label: 'Amount', type: 'number' }, ...paymentFields]}
      defaults={{
        amount: Number(remaining),
        method: 'BANK_TRANSFER',
        reference: '',
        paidOn: today(),
        version: bill.version,
      }}
      onSubmit={(values) =>
        save(
          'POST',
          `/finance/supplier-invoices/${bill.id}/payments`,
          toBody(values as Record<string, unknown>),
          'Payment recorded.',
          headers,
        )
      }
      onClose={onClose}
    />
  );
}

function InvoiceFiles({ bill, manages }: { bill: SupplierInvoiceEntry; manages: boolean }) {
  const documents = useRecords<RecordDocumentEntry[]>(
    `finance/supplier-invoices/${bill.id}/documents`,
  );
  return (
    <section aria-label={`Files of ${bill.number}`} className="grid gap-2">
      <h2 className="text-sm font-medium">Files of {bill.number}</h2>
      {documents.data && (
        <RecordDocuments
          documents={documents.data}
          uploadPath={`/finance/supplier-invoices/${bill.id}/documents`}
          documentPath="/finance/supplier-invoice-documents"
          manages={manages}
        />
      )}
    </section>
  );
}

export function PayablesPage() {
  const [files, setFiles] = useState<SupplierInvoiceEntry | null>(null);
  const { can } = useUser();
  const save = useSave();
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState<
    'new' | { kind: 'approve' | 'void' | 'pay'; bill: SupplierInvoiceEntry } | null
  >(null);
  const close = () => setOpen(null);
  const spends = can('expenses.manage');
  const approves = can('billing.manage') || can('procurement.approve');
  return (
    <>
      <ResourceList<SupplierInvoiceEntry>
        title="Accounts payable"
        path="finance/supplier-invoices"
        searchLabel="Search by number or supplier"
        filters={{ status }}
        filterControls={
          <FilterSelect
            label="Status"
            value={status}
            onChange={setStatus}
            all="Any status"
            options={choices(['RECORDED', 'APPROVED', 'VOID'])}
          />
        }
        create={
          spends ? { label: 'Record supplier invoice', onClick: () => setOpen('new') } : undefined
        }
        renderItem={(bill) => {
          const button = (kind: 'approve' | 'void' | 'pay', label: string) => (
            <Button
              variant="secondary"
              aria-label={`${label}: ${bill.number}`}
              onClick={() => setOpen({ kind, bill })}
            >
              {label}
            </Button>
          );
          const unpaid = Number(bill.paid) < Number(bill.amount);
          return (
            <div className="grid w-full gap-2 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium">
                    {bill.supplier.name} · {bill.number}
                  </p>
                  <p className="text-muted-foreground">
                    {cash(bill.currency, bill.amount)} · paid {figure(bill.paid)} · due{' '}
                    {formatDay(bill.dueOn)} · {bill.facility.name}
                    {bill.order &&
                      ` · ${bill.order.reference}, received ${figure(bill.order.received)}`}
                  </p>
                  <p className="text-muted-foreground">
                    Recorded by {bill.recordedBy}
                    {bill.approvedBy && ` · approved by ${bill.approvedBy}`}
                    {bill.note && ` · ${bill.note}`}
                  </p>
                </div>
                <MoneyState value={bill.state} />
              </div>
              <div className="flex flex-wrap gap-2">
                {bill.state === 'RECORDED' &&
                  approves &&
                  !bill.recordedByMe &&
                  button('approve', 'Approve')}
                {spends &&
                  bill.approvedBy &&
                  bill.state !== 'VOID' &&
                  unpaid &&
                  !bill.approvedByMe &&
                  button('pay', 'Record payment')}
                {spends &&
                  bill.state !== 'VOID' &&
                  bill.payments.length === 0 &&
                  button('void', 'Void')}
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Files: ${bill.number}`}
                  onClick={() => setFiles(bill)}
                >
                  Files
                </Button>
              </div>
            </div>
          );
        }}
      />
      {files && <InvoiceFiles bill={files} manages={spends} />}
      {open === 'new' && <BillDialog onClose={close} />}
      {open && open !== 'new' && open.kind === 'pay' && (
        <PayBillDialog bill={open.bill} onClose={close} />
      )}
      {open && open !== 'new' && open.kind === 'approve' && (
        <EntityDialog
          title="Approve supplier invoice"
          description={`${open.bill.supplier.name} ${open.bill.number}: ${cash(open.bill.currency, open.bill.amount)}.`}
          submitLabel="Approve for payment"
          schema={approvePayableSchema}
          fields={[
            {
              name: 'note',
              label: 'Note',
              type: 'textarea',
              hint: 'Required if it bills more than has been received.',
            },
          ]}
          defaults={{ note: '', version: open.bill.version }}
          onSubmit={(body) =>
            save('POST', `/finance/supplier-invoices/${open.bill.id}/approval`, body, 'Approved.')
          }
          onClose={close}
        />
      )}
      {open && open !== 'new' && open.kind === 'void' && (
        <EntityDialog
          title="Void supplier invoice"
          submitLabel="Void invoice"
          schema={voidPayableSchema}
          fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
          defaults={{ reason: '', version: open.bill.version }}
          onSubmit={(body) =>
            save('POST', `/finance/supplier-invoices/${open.bill.id}/void`, body, 'Voided.')
          }
          onClose={close}
        />
      )}
    </>
  );
}

function ExpenseDialog({ onClose }: { onClose: () => void }) {
  const save = useSave();
  const options = useFinanceOptions();
  const own = useOwnFacility();
  if (!options.data) return null;
  const { facilities } = options.data;
  const toBody = (v: Record<string, unknown>) => ({ ...v, amount: v.amount ?? '-' });
  return (
    <EntityDialog
      title="Record an expense"
      description="For spending without a supplier invoice. Someone else approves it."
      submitLabel="Save expense"
      schema={formSchema(
        {
          facilityId: z.string().nullable(),
          category: z.string(),
          description: z.string(),
          payee: z.string(),
          amount: z.number().nullable(),
          currency: z.string(),
          spentOn: z.string(),
        },
        expenseSchema,
        toBody,
      )}
      fields={[
        {
          name: 'facilityId',
          label: 'Facility',
          type: 'select',
          placeholder: 'Choose a facility',
          options: facilities.map((f) => ({ value: f.id, label: f.name })),
        },
        { name: 'category', label: 'Kind', type: 'select', options: choices(EXPENSE_CATEGORIES) },
        { name: 'description', label: 'What it was for' },
        { name: 'payee', label: 'Paid to' },
        { name: 'amount', label: 'Amount', type: 'number' },
        { name: 'currency', label: 'Currency' },
        { name: 'spentOn', label: 'Date', type: 'date' },
      ]}
      defaults={{
        facilityId: own ?? (facilities.length === 1 ? facilities[0]!.id : null),
        category: 'OTHER',
        description: '',
        payee: '',
        amount: null,
        currency: '',
        spentOn: today(),
      }}
      onSubmit={(values) =>
        save(
          'POST',
          '/finance/expenses',
          toBody(values as Record<string, unknown>),
          'Expense recorded.',
        )
      }
      onClose={onClose}
    />
  );
}

function ExpenseFiles({ expense, manages }: { expense: ExpenseEntry; manages: boolean }) {
  const documents = useRecords<RecordDocumentEntry[]>(`finance/expenses/${expense.id}/documents`);
  return (
    <section aria-label={`Files of ${expense.reference}`} className="grid gap-2">
      <h2 className="text-sm font-medium">Files of {expense.reference}</h2>
      {documents.data && (
        <RecordDocuments
          documents={documents.data}
          uploadPath={`/finance/expenses/${expense.id}/documents`}
          documentPath="/finance/expense-documents"
          manages={manages}
        />
      )}
    </section>
  );
}

export function ExpensesPage() {
  const { can } = useUser();
  const save = useSave();
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState<
    'new' | { kind: 'refuse' | 'pay'; expense: ExpenseEntry } | null
  >(null);
  const close = () => setOpen(null);
  const spends = can('expenses.manage');
  const [files, setFiles] = useState<ExpenseEntry | null>(null);
  return (
    <>
      <ResourceList<ExpenseEntry>
        title="Expenses"
        path="finance/expenses"
        searchLabel="Search expenses"
        filters={{ status }}
        filterControls={
          <FilterSelect
            label="Status"
            value={status}
            onChange={setStatus}
            all="Any status"
            options={choices(['RECORDED', 'APPROVED', 'REJECTED', 'PAID'])}
          />
        }
        create={spends ? { label: 'Record expense', onClick: () => setOpen('new') } : undefined}
        renderItem={(expense) => (
          <div className="grid w-full gap-2 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium">
                  {expense.reference}: {expense.description}
                </p>
                <p className="text-muted-foreground">
                  {cash(expense.currency, expense.amount)} · {humanise(expense.category)} ·{' '}
                  {expense.payee} · {formatDay(expense.spentOn)} · {expense.facility.name}
                </p>
                <p className="text-muted-foreground">
                  Recorded by {expense.recordedBy}
                  {expense.decidedBy && ` · decided by ${expense.decidedBy}`}
                  {expense.paidOn && ` · paid ${formatDay(expense.paidOn)}`}
                  {expense.decisionNote && ` · ${expense.decisionNote}`}
                </p>
              </div>
              <State value={expense.status} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                aria-label={`Files: ${expense.reference}`}
                onClick={() => setFiles(expense)}
              >
                Files
              </Button>
              {expense.status === 'RECORDED' && !expense.recordedByMe && (
                <>
                  <ActionButton
                    label="Approve"
                    name={expense.reference}
                    path={`/finance/expenses/${expense.id}/decision`}
                    body={{ approve: true, version: expense.version }}
                    message="Expense approved."
                  />
                  <Button
                    variant="secondary"
                    aria-label={`Refuse: ${expense.reference}`}
                    onClick={() => setOpen({ kind: 'refuse', expense })}
                  >
                    Refuse
                  </Button>
                </>
              )}
              {expense.status === 'APPROVED' && spends && !expense.decidedByMe && (
                <Button
                  variant="secondary"
                  aria-label={`Record payment: ${expense.reference}`}
                  onClick={() => setOpen({ kind: 'pay', expense })}
                >
                  Record payment
                </Button>
              )}
            </div>
          </div>
        )}
      />
      {files && <ExpenseFiles expense={files} manages={spends} />}
      {open === 'new' && <ExpenseDialog onClose={close} />}
      {open && open !== 'new' && open.kind === 'refuse' && (
        <EntityDialog
          title="Refuse expense"
          description={open.expense.reference}
          submitLabel="Refuse"
          schema={decideExpenseSchema}
          fields={[{ name: 'note', label: 'Reason', type: 'textarea' }]}
          defaults={{ approve: false, note: '', version: open.expense.version }}
          onSubmit={(body) =>
            save('POST', `/finance/expenses/${open.expense.id}/decision`, body, 'Refused.')
          }
          onClose={close}
        />
      )}
      {open && open !== 'new' && open.kind === 'pay' && (
        <EntityDialog
          title="Record expense payment"
          description={`${open.expense.reference}: ${cash(open.expense.currency, open.expense.amount)}.`}
          submitLabel="Save payment"
          schema={formSchema(payment, payExpenseSchema)}
          fields={paymentFields}
          defaults={{
            method: 'BANK_TRANSFER',
            reference: '',
            paidOn: today(),
            version: open.expense.version,
          }}
          onSubmit={(body) =>
            save('POST', `/finance/expenses/${open.expense.id}/payment`, body, 'Payment saved.')
          }
          onClose={close}
        />
      )}
    </>
  );
}

function Ledger() {
  return (
    <ResourceList<JournalEntry>
      title="Ledger entries"
      headingLevel="h2"
      path="finance/ledger"
      searchLabel="Search by description"
      renderItem={(entry) => (
        <div className="grid w-full gap-1 text-sm">
          <p className="font-medium">
            {formatDay(entry.date)} · {entry.memo}
            {entry.reconciled && ' · reconciled'}
          </p>
          <ul className="text-muted-foreground">
            {entry.lines.map((line, index) => (
              <li key={index}>
                {humanise(line.account)}:{' '}
                {line.debit
                  ? `debit ${cash(entry.currency, line.debit)}`
                  : `credit ${cash(entry.currency, line.credit!)}`}
              </li>
            ))}
          </ul>
        </div>
      )}
    />
  );
}

/** Sums two-place decimal strings in whole cents. */
const addUp = (values: string[]) =>
  values.reduce((sum, value) => sum + Math.round(Number(value) * 100), 0) / 100;

function Reconcile() {
  const { can } = useUser();
  const save = useSave();
  const records = can('payments.record');
  const [currency, setCurrency] = useState('');
  const [statementDate, setDate] = useState(today);
  const [reference, setReference] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [problem, setProblem] = useState('');
  const code = currency.trim().toUpperCase();
  const ready = records && /^[A-Z]{3}$/.test(code) && !!statementDate;
  const entries = useQuery({
    queryKey: ['finance', 'unreconciled', code, statementDate],
    enabled: ready,
    queryFn: ({ signal }) =>
      getData<UnreconciledEntry[]>(
        `/finance/reconciliation/entries?currency=${code}&to=${statementDate}`,
        signal,
      ),
  });
  const past = useRecords<ReconciliationEntry[]>('finance/reconciliations');
  const selected = (entries.data ?? []).filter((e) => chosen.includes(e.journalId));
  const matched = addUp(selected.map((e) => e.amount));
  const submit = useMutation({
    mutationFn: (body: unknown) =>
      save('POST', '/finance/reconciliations', body, 'Reconciliation saved.'),
    onSuccess: () => {
      setChosen([]);
      setReference('');
      setAmount('');
      setNote('');
    },
  });
  return (
    <div className="grid gap-4">
      {records && (
        <Panel title="Match a statement">
          <form
            noValidate
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              const body = {
                reference,
                statementDate,
                currency: code,
                statementAmount: amount.trim() ? Number(amount) : '-',
                note,
                journalIds: selected.map((e) => e.journalId),
              };
              const result = reconciliationSchema.safeParse(body);
              setProblem(result.error?.issues[0]?.message ?? '');
              if (result.success) submit.mutate(body);
            }}
          >
            {(problem || submit.error) && (
              <Alert tone="danger">{problem || errorMessage(submit.error)}</Alert>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField
                label="Statement reference"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
              <TextField
                label="Statement date"
                type="date"
                value={statementDate}
                onChange={(e) => setDate(e.target.value)}
              />
              <TextField
                label="Statement currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              />
              <TextField
                label="Net amount on the statement"
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            {ready && (
              <Loaded query={entries}>
                {(rows) =>
                  rows.length === 0 ? (
                    <EmptyState title="No unmatched cash entries" />
                  ) : (
                    <fieldset className="grid gap-1">
                      <legend className="text-sm font-medium">Entries on the statement</legend>
                      {rows.map((row) => (
                        <CheckboxField
                          key={row.journalId}
                          label={`${formatDay(row.date)} · ${row.memo} · ${figure(row.amount)}`}
                          checked={chosen.includes(row.journalId)}
                          onChange={(event) =>
                            setChosen(
                              event.target.checked
                                ? [...chosen, row.journalId]
                                : chosen.filter((id) => id !== row.journalId),
                            )
                          }
                        />
                      ))}
                    </fieldset>
                  )
                }
              </Loaded>
            )}
            <p className="text-sm font-medium" aria-live="polite">
              Chosen entries come to {matched.toFixed(2)}
              {amount.trim() &&
                ` · difference ${addUp([amount, (-matched).toFixed(2)]).toFixed(2)}`}
            </p>
            <TextField
              label="Explain any difference"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <Button type="submit" className="justify-self-start" loading={submit.isPending}>
              Save reconciliation
            </Button>
          </form>
        </Panel>
      )}
      <RecordList title="Reconciliations" query={past} empty="Nothing reconciled yet">
        {(row) => (
          <>
            <div>
              <p className="font-medium">
                {row.reference} · {formatDay(row.statementDate)}
              </p>
              <p className="text-muted-foreground">
                Statement {cash(row.currency, row.statementAmount)} · matched{' '}
                {figure(row.matchedAmount)} from {row.entries} entries · {row.by}
                {row.note && ` · ${row.note}`}
              </p>
            </div>
            <State
              value={Number(row.difference) === 0 ? 'OK' : 'EXPIRING'}
              label={
                Number(row.difference) === 0 ? 'Agrees' : `Differs by ${figure(row.difference)}`
              }
            />
          </>
        )}
      </RecordList>
    </div>
  );
}

export function LedgerPage() {
  const { can } = useUser();
  const books = can('expenses.manage') || can('billing.manage');
  return (
    <div className="grid gap-4">
      <PageTitle title="Ledger" description="Every money event. Entries are never edited." />
      <Tabs
        label="Ledger"
        tabs={[
          ...(books ? [{ key: 'entries', label: 'Entries', content: <Ledger /> }] : []),
          { key: 'reconcile', label: 'Reconciliation', content: <Reconcile /> },
        ]}
      />
    </div>
  );
}

export function PaymentSettingsPage() {
  const gateway = useRecords<GatewayStatus>('finance/gateway');
  return (
    <div className="grid gap-4">
      <PageTitle title="Payment settings" description="How payments can be taken." />
      <Loaded query={gateway}>
        {(data) => (
          <>
            <Panel title="Online payments">
              {data.provider ? (
                <p className="text-sm">Connected to {data.provider}.</p>
              ) : (
                <p className="text-sm">
                  No online payment gateway is configured. CareNest records payments received by
                  other means; it does not move money.
                </p>
              )}
            </Panel>
            <Panel title="Ways of paying">
              <Facts
                items={[
                  ['Recorded methods', data.methods.map(humanise).join(', ')],
                  [
                    'Card payments',
                    'Taken on your own terminal. Only its reference is recorded here.',
                  ],
                ]}
              />
            </Panel>
          </>
        )}
      </Loaded>
    </div>
  );
}
