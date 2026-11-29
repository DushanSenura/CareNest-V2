'use client';

import type {
  InvoiceDetail,
  InvoiceEntry,
  PaymentDetail,
  PaymentEntry,
  RefundEntry,
} from '@carenest/types';
import { Alert, Badge, Button, EmptyState } from '@carenest/ui';
import {
  financeDecisionSchema,
  PAYMENT_METHODS,
  paymentAllocationSchema,
  paymentSchema,
  refundPaymentSchema,
  refundRequestSchema,
  releaseSchema,
  reversePaymentSchema,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RowsDialog } from '@/components/forms/rows-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { PageTitle, Panel } from '@/features/platform/section';
import { choices, Facts, FilterSelect, formatDay, today } from '@/features/residents/shared';
import { api } from '@/lib/api';
import { humanise } from '@/lib/format';
import { cash, typed, useFinanceOptions, useRequestKey } from './shared';

/** Records money received, optionally applying it to one invoice at once. */
export function RecordPaymentDialog({
  residentId,
  invoice,
  onClose,
}: {
  residentId?: string;
  invoice?: InvoiceDetail;
  onClose: () => void;
}) {
  const save = useSave();
  const headers = useRequestKey();
  const options = useFinanceOptions();
  if (!options.data) return null;
  const toBody = (v: Record<string, unknown>) => ({
    residentId: v.residentId,
    method: v.method,
    amount: v.amount ?? '-',
    currency: v.currency,
    receivedOn: v.receivedOn,
    reference: v.reference,
    payerName: v.payerName,
    note: v.note,
    // Anything beyond what the invoice owes stays as credit.
    allocations:
      invoice && typeof v.amount === 'number' && v.amount > 0
        ? [{ invoiceId: invoice.id, amount: Math.min(v.amount, Number(invoice.balance)) }]
        : [],
  });
  return (
    <EntityDialog
      title="Record a payment"
      description={
        invoice
          ? `Applied to ${invoice.number}, which owes ${cash(invoice.currency, invoice.balance)}.`
          : 'Record money already received. Apply it to invoices afterwards.'
      }
      submitLabel="Record payment"
      schema={formSchema(
        {
          residentId: z.string().nullable(),
          method: z.string(),
          amount: z.number().nullable(),
          currency: z.string(),
          receivedOn: z.string(),
          reference: z.string(),
          payerName: z.string(),
          note: z.string(),
        },
        paymentSchema,
        toBody,
      )}
      fields={[
        ...(invoice
          ? []
          : [
              {
                name: 'residentId',
                label: 'For resident',
                type: 'select' as const,
                placeholder: 'Choose a resident',
                options: options.data.residents.map((r) => ({
                  value: r.id,
                  label: `${r.name} · ${r.reference}`,
                })),
              },
              { name: 'currency', label: 'Currency' },
            ]),
        {
          name: 'method',
          label: 'How it was paid',
          type: 'select',
          options: choices(PAYMENT_METHODS),
        },
        { name: 'amount', label: 'Amount received', type: 'number' },
        { name: 'receivedOn', label: 'Received on', type: 'date' },
        {
          name: 'reference',
          label: 'Bank, cheque or terminal reference',
          hint: 'Never enter a card number.',
        },
        { name: 'payerName', label: 'Received from' },
        { name: 'note', label: 'Note' },
      ]}
      defaults={{
        residentId: invoice?.resident.id ?? residentId ?? null,
        method: 'BANK_TRANSFER',
        amount: invoice ? Number(invoice.balance) : null,
        currency: invoice?.currency ?? '',
        receivedOn: today(),
        reference: '',
        payerName: invoice?.payerName ?? '',
        note: '',
      }}
      onSubmit={(values) =>
        save(
          'POST',
          '/finance/payments',
          toBody(values as Record<string, unknown>),
          'Payment recorded.',
          headers,
        )
      }
      onClose={onClose}
    />
  );
}

export function PaymentsPage() {
  const { can, href } = useUser();
  const [unallocated, setUnallocated] = useState('');
  const [adding, setAdding] = useState(false);
  return (
    <>
      <ResourceList<PaymentEntry>
        title="Payments"
        path="finance/payments"
        searchLabel="Search by receipt, reference or payer"
        filters={{ unallocated }}
        filterControls={
          <FilterSelect
            label="Show"
            value={unallocated}
            onChange={setUnallocated}
            all="All payments"
            options={[{ value: 'true', label: 'With money not yet applied' }]}
          />
        }
        create={
          can('payments.record')
            ? { label: 'Record payment', onClick: () => setAdding(true) }
            : undefined
        }
        renderItem={(payment) => (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <Link
                href={`${href('payments')}/${payment.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {payment.receiptNumber} · {payment.resident.name}
              </Link>
              <p className="text-muted-foreground">
                {cash(payment.currency, payment.amount)} · {humanise(payment.method)} ·{' '}
                {formatDay(payment.receivedOn)} · from {payment.payerName}
                {payment.reference && ` · ${payment.reference}`}
              </p>
            </div>
            <span className="flex flex-wrap gap-2">
              {Number(payment.unallocated) > 0 && (
                <Badge tone="warning">
                  {cash(payment.currency, payment.unallocated)} unapplied
                </Badge>
              )}
              <State
                value={payment.status === 'RECORDED' ? 'OK' : 'CANCELLED'}
                label={humanise(payment.status)}
              />
            </span>
          </div>
        )}
      />
      {adding && <RecordPaymentDialog onClose={() => setAdding(false)} />}
    </>
  );
}

function ApplyDialog({ payment, onClose }: { payment: PaymentDetail; onClose: () => void }) {
  const save = useSave();
  const invoices = useQuery({
    queryKey: ['finance', 'owing', payment.resident.id],
    queryFn: async ({ signal }) =>
      (
        await api.request<InvoiceEntry[]>(
          `/finance/invoices?state=OUTSTANDING&residentId=${payment.resident.id}&pageSize=100`,
          { signal },
        )
      ).data,
  });
  if (!invoices.data) return null;
  const owing = invoices.data.filter((i) => i.currency === payment.currency);
  return (
    <RowsDialog
      title="Apply to invoices"
      description={
        owing.length === 0
          ? `No invoice in ${payment.currency} is waiting for this resident.`
          : `${cash(payment.currency, payment.unallocated)} is available.`
      }
      submitLabel="Apply money"
      rowName="Invoice"
      columns={[
        {
          name: 'invoiceId',
          label: 'Invoice',
          type: 'select',
          placeholder: 'Choose an invoice',
          options: owing.map((i) => ({
            value: i.id,
            label: `${i.number} · owes ${cash(i.currency, i.balance)}`,
          })),
        },
        { name: 'amount', label: 'Amount', type: 'number' },
      ]}
      rows={[{}]}
      newRow={{}}
      schema={paymentAllocationSchema}
      toBody={(_, rows) => ({
        version: payment.version,
        allocations: rows.map((row) => ({
          invoiceId: row.invoiceId ?? '',
          amount: typed(row.amount),
        })),
      })}
      onSubmit={(body) =>
        save('POST', `/finance/payments/${payment.id}/allocations`, body, 'Money applied.')
      }
      onClose={onClose}
    />
  );
}

type Step = 'apply' | 'release' | 'reverse' | 'refund';

export function PaymentView({ payment }: { payment: PaymentDetail }) {
  const { can, href } = useUser();
  const save = useSave();
  const [step, setStep] = useState<Step | null>(null);
  const close = () => setStep(null);
  const live = payment.status === 'RECORDED';
  const records = can('payments.record') && live;
  const free = Number(payment.unallocated) > 0;
  const base = `/finance/payments/${payment.id}`;
  const button = (next: Step, label: string) => (
    <Button variant="secondary" onClick={() => setStep(next)}>
      {label}
    </Button>
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <PageTitle
          title={`Receipt ${payment.receiptNumber}`}
          description={`${payment.resident.name} · ${payment.facility.name}`}
        />
        {!live && <Badge tone="danger">Reversed</Badge>}
      </div>
      <div className="flex flex-wrap gap-2 print:hidden">
        {records && free && button('apply', 'Apply to invoices')}
        {records && payment.allocations.length > 0 && button('release', 'Release applied money')}
        {records && button('reverse', 'Reverse payment')}
        {can('payments.refund') && live && free && button('refund', 'Request refund')}
        <Button variant="secondary" onClick={() => window.print()}>
          Print receipt
        </Button>
      </div>
      {payment.reversal && (
        <Alert tone="danger">
          Reversed by {payment.reversal.by}: {payment.reversal.reason}
        </Alert>
      )}
      <Panel title="Receipt">
        <Facts
          items={[
            ['Amount received', cash(payment.currency, payment.amount)],
            ['Received from', payment.payerName],
            ['Received on', formatDay(payment.receivedOn)],
            ['Method', humanise(payment.method)],
            ['Reference', payment.reference ?? 'None'],
            ['Not yet applied', cash(payment.currency, payment.unallocated)],
            ['Recorded by', payment.recordedBy],
            ['Note', payment.note],
          ]}
        />
      </Panel>
      <Panel title="Applied to">
        {payment.allocations.length === 0 ? (
          <EmptyState title="Not applied to any invoice" />
        ) : (
          <ul aria-label="Applied to" className="divide-y text-sm">
            {payment.allocations.map((a) => (
              <li key={a.invoiceId} className="flex flex-wrap items-center justify-between gap-2">
                <Link
                  href={`${href('invoices')}/${a.invoiceId}`}
                  className="inline-flex min-h-11 items-center font-medium text-primary underline"
                >
                  {a.number}
                </Link>
                <span className="font-medium">{cash(payment.currency, a.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {step === 'apply' && <ApplyDialog payment={payment} onClose={close} />}
      {step === 'release' && (
        <EntityDialog
          title="Release applied money"
          description="The invoice owes the amount again."
          submitLabel="Release"
          schema={formSchema(
            {
              invoiceId: z.string().nullable(),
              amount: z.number().nullable(),
              reason: z.string(),
              version: z.number(),
            },
            releaseSchema,
            (v) => ({ ...v, amount: v.amount ?? '-' }),
          )}
          fields={[
            {
              name: 'invoiceId',
              label: 'From invoice',
              type: 'select',
              options: payment.allocations.map((a) => ({
                value: a.invoiceId,
                label: `${a.number} · ${cash(payment.currency, a.amount)}`,
              })),
            },
            { name: 'amount', label: 'Amount', type: 'number' },
            { name: 'reason', label: 'Reason', type: 'textarea' },
          ]}
          defaults={{
            invoiceId: payment.allocations[0]?.invoiceId ?? null,
            amount: Number(payment.allocations[0]?.amount ?? 0),
            reason: '',
            version: payment.version,
          }}
          onSubmit={(body) => save('POST', `${base}/releases`, body, 'Money released.')}
          onClose={close}
        />
      )}
      {step === 'reverse' && (
        <EntityDialog
          title="Reverse payment"
          description="For money that was never received, such as a returned cheque. Not a refund."
          submitLabel="Reverse this payment"
          schema={reversePaymentSchema}
          fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
          defaults={{ reason: '', version: payment.version }}
          onSubmit={(body) => save('POST', `${base}/reversal`, body, 'Payment reversed.')}
          onClose={close}
        />
      )}
      {step === 'refund' && (
        <EntityDialog
          title="Request a refund"
          description="Someone else must approve it."
          submitLabel="Request refund"
          schema={formSchema(
            { amount: z.number().nullable(), reason: z.string() },
            refundRequestSchema,
            (v) => ({ ...v, amount: v.amount ?? '-' }),
          )}
          fields={[
            { name: 'amount', label: 'Amount', type: 'number' },
            { name: 'reason', label: 'Reason', type: 'textarea' },
          ]}
          defaults={{ amount: Number(payment.unallocated), reason: '' }}
          onSubmit={(body) => save('POST', `${base}/refunds`, body, 'Refund requested.')}
          onClose={close}
        />
      )}
    </>
  );
}

export function RefundsPage() {
  const { can, href } = useUser();
  const save = useSave();
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState<{ kind: 'refuse' | 'pay'; refund: RefundEntry } | null>(null);
  const close = () => setOpen(null);
  return (
    <>
      <ResourceList<RefundEntry>
        title="Refunds"
        path="finance/refunds"
        searchLabel="Search by receipt number"
        filters={{ status }}
        filterControls={
          <FilterSelect
            label="Status"
            value={status}
            onChange={setStatus}
            all="Any status"
            options={choices(['REQUESTED', 'APPROVED', 'REJECTED', 'PAID'])}
          />
        }
        renderItem={(refund) => {
          const decides =
            refund.status === 'REQUESTED' &&
            !refund.requestedByMe &&
            (can('payments.refund') || can('billing.manage'));
          return (
            <div className="grid w-full gap-2 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link
                    href={`${href('payments')}/${refund.paymentId}`}
                    className="inline-flex min-h-11 items-center font-medium text-primary underline"
                  >
                    {refund.receiptNumber} · {refund.resident.name}
                  </Link>
                  <p>
                    {cash(refund.currency, refund.amount)}: {refund.reason}
                  </p>
                  <p className="text-muted-foreground">
                    Requested by {refund.requestedBy}
                    {refund.decidedBy && ` · decided by ${refund.decidedBy}`}
                    {refund.paidOn && ` · paid ${formatDay(refund.paidOn)}`}
                  </p>
                </div>
                <State value={refund.status} />
              </div>
              <div className="flex flex-wrap gap-2">
                {decides && (
                  <>
                    <ActionButton
                      label="Approve"
                      name={refund.receiptNumber}
                      path={`/finance/refunds/${refund.id}/decision`}
                      body={{ approve: true }}
                      message="Refund approved."
                    />
                    <Button variant="secondary" onClick={() => setOpen({ kind: 'refuse', refund })}>
                      Refuse
                    </Button>
                  </>
                )}
                {refund.status === 'APPROVED' && can('payments.refund') && (
                  <Button variant="secondary" onClick={() => setOpen({ kind: 'pay', refund })}>
                    Record repayment
                  </Button>
                )}
              </div>
            </div>
          );
        }}
      />
      {open?.kind === 'refuse' && (
        <EntityDialog
          title="Refuse refund"
          submitLabel="Refuse"
          schema={financeDecisionSchema}
          fields={[{ name: 'note', label: 'Reason', type: 'textarea' }]}
          defaults={{ approve: false, note: '' }}
          onSubmit={(body) =>
            save('POST', `/finance/refunds/${open.refund.id}/decision`, body, 'Refused.')
          }
          onClose={close}
        />
      )}
      {open?.kind === 'pay' && (
        <EntityDialog
          title="Record repayment"
          description={`${cash(open.refund.currency, open.refund.amount)} paid back. Record it after the money has been sent.`}
          submitLabel="Save repayment"
          schema={formSchema(
            { method: z.string(), reference: z.string(), paidOn: z.string() },
            refundPaymentSchema,
          )}
          fields={[
            {
              name: 'method',
              label: 'How it was paid',
              type: 'select',
              options: choices(PAYMENT_METHODS),
            },
            { name: 'reference', label: 'Bank or cheque reference' },
            { name: 'paidOn', label: 'Paid on', type: 'date' },
          ]}
          defaults={{ method: 'BANK_TRANSFER', reference: '', paidOn: today() }}
          onSubmit={(body) =>
            save('POST', `/finance/refunds/${open.refund.id}/payment`, body, 'Repayment saved.')
          }
          onClose={close}
        />
      )}
    </>
  );
}
