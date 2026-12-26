'use client';

import type {
  BillableItem,
  BillingProfileEntry,
  ChargeEntry,
  GatewayStatus,
  InvoiceDetail,
  InvoiceEntry,
  PlanEntry,
} from '@carenest/types';
import { Alert, Badge, Button, EmptyState } from '@carenest/ui';
import {
  adjustmentSchema,
  ADJUSTMENT_KINDS,
  billingProfileSchema,
  CHARGE_CATEGORIES,
  createBillingPlanSchema,
  createChargeSchema,
  createInvoiceSchema,
  financeDecisionSchema,
  generateInvoicesSchema,
  INVOICE_STATES,
  updateBillingPlanSchema,
  updateChargeSchema,
  updateInvoiceSchema,
  voidInvoiceSchema,
} from '@carenest/validation';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RecordList, useRecords } from '@/components/forms/record-list';
import { RowsDialog, type Values } from '@/components/forms/rows-dialog';
import { Tabs } from '@/components/navigation/tabs';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { PageTitle, Panel } from '@/features/platform/section';
import { choices, Facts, FilterSelect, formatDay, today } from '@/features/residents/shared';
import { useOwnFacility } from '@/features/schedule/shared';
import { send } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';
import { RecordPaymentDialog } from './payments';
import { BillingRules, TaxRates } from './tax';
import { cash, cashList, MoneyState, typed, useFinanceOptions } from './shared';

const yesNo = [
  { value: 'false', label: 'No' },
  { value: 'true', label: 'Yes' },
];

function ProfileDialog({
  account,
  onClose,
}: {
  account: BillingProfileEntry;
  onClose: () => void;
}) {
  const save = useSave();
  const plans = useRecords<PlanEntry[]>('finance/plans');
  if (!plans.data) return null;
  const { profile } = account;
  return (
    <EntityDialog
      title="Billing details"
      description={account.resident.name}
      submitLabel="Save billing details"
      schema={formSchema(
        {
          planId: z.string().nullable(),
          currency: z.string(),
          payerName: z.string(),
          payerEmail: z.string(),
          payerAddress: z.string(),
          chargeRoom: z.boolean(),
          discountPercent: z.number().nullable(),
          discountNote: z.string(),
          dueDays: z.number().nullable(),
          active: z.boolean(),
          version: z.number(),
        },
        billingProfileSchema,
        (v) => ({ ...v, discountPercent: v.discountPercent ?? '-', dueDays: v.dueDays ?? '-' }),
      )}
      fields={[
        { name: 'payerName', label: 'Who pays' },
        { name: 'payerEmail', label: 'Payer’s email', type: 'email' },
        { name: 'payerAddress', label: 'Payer’s address' },
        { name: 'currency', label: 'Currency', hint: 'Three letters, for example LKR.' },
        {
          name: 'planId',
          label: 'Monthly plan',
          type: 'select',
          placeholder: 'No plan',
          options: plans.data
            .filter((p) => p.active || p.id === profile?.planId)
            .map((p) => ({ value: p.id, label: `${p.name} · ${cash(p.currency, p.total)}` })),
        },
        {
          name: 'chargeRoom',
          label: 'Add the room’s monthly rate',
          type: 'boolean',
          options: yesNo,
        },
        { name: 'discountPercent', label: 'Discount (%)', type: 'number' },
        { name: 'discountNote', label: 'Reason for the discount' },
        { name: 'dueDays', label: 'Days to pay', type: 'number' },
        { name: 'active', label: 'Include in monthly billing', type: 'boolean', options: yesNo },
      ]}
      defaults={{
        planId: profile?.planId ?? null,
        currency: profile?.currency ?? plans.data[0]?.currency ?? '',
        payerName: profile?.payerName ?? '',
        payerEmail: profile?.payerEmail ?? '',
        payerAddress: profile?.payerAddress ?? '',
        chargeRoom: profile?.chargeRoom ?? false,
        discountPercent: Number(profile?.discountPercent ?? 0),
        discountNote: profile?.discountNote ?? '',
        dueDays: profile?.dueDays ?? 14,
        active: profile?.active ?? true,
        version: profile?.version ?? 0,
      }}
      onSubmit={(body) =>
        save('PUT', `/finance/accounts/${account.id}`, body, 'Billing details saved.')
      }
      onClose={onClose}
    />
  );
}

export function AccountsPage() {
  const { can, href } = useUser();
  const [open, setOpen] = useState<BillingProfileEntry | null>(null);
  return (
    <>
      <ResourceList<BillingProfileEntry>
        title="Resident billing"
        path="finance/accounts"
        searchLabel="Search by name or reference"
        renderItem={(account) => (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <p className="font-medium">
                {account.resident.name} · {account.reference}
              </p>
              <p className="text-muted-foreground">
                {account.facility.name}
                {account.profile
                  ? ` · paid by ${account.profile.payerName} · ${account.profile.planName ?? 'no plan'}`
                  : ' · no billing details'}
              </p>
              {account.outstanding.length > 0 && <p>Owes {cashList(account.outstanding)}</p>}
              {account.unallocated.length > 0 && (
                <p>Credit not yet applied {cashList(account.unallocated)}</p>
              )}
            </div>
            <span className="flex flex-wrap items-center gap-2">
              {!account.current && <Badge>Residency ended</Badge>}
              {account.profile && !account.profile.active && <Badge>Billing paused</Badge>}
              <Link
                href={`${href('billing')}/${account.id}`}
                aria-label={`Account and statement: ${account.resident.name}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                Account and statement
              </Link>
              {can('billing.manage') && (
                <Button
                  variant="secondary"
                  aria-label={`Billing details: ${account.resident.name}`}
                  onClick={() => setOpen(account)}
                >
                  Billing details
                </Button>
              )}
            </span>
          </div>
        )}
      />
      {open && <ProfileDialog account={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function Charges() {
  const { can } = useUser();
  const manages = can('billing.manage');
  const save = useSave();
  const charges = useRecords<ChargeEntry[]>('finance/charges');
  const options = useFinanceOptions();
  const [open, setOpen] = useState<{ charge?: ChargeEntry } | null>(null);
  const charge = open?.charge;
  const shape = {
    code: z.string(),
    name: z.string(),
    category: z.string(),
    unitAmount: z.number().nullable(),
    currency: z.string(),
    taxRateId: z.string().nullable(),
  };
  const defaults = {
    taxRateId: charge?.tax?.id ?? null,
    code: charge?.code ?? '',
    name: charge?.name ?? '',
    category: charge?.category ?? 'CARE',
    unitAmount: charge ? Number(charge.unitAmount) : null,
    currency: charge?.currency ?? charges.data?.[0]?.currency ?? '',
  };
  return (
    <div className="grid gap-3">
      {manages && (
        <Button className="justify-self-start" onClick={() => setOpen({})}>
          Add charge
        </Button>
      )}
      <RecordList title="Service charges" query={charges} empty="No charge set up">
        {(row) => (
          <>
            <div>
              <p className="font-medium">
                {row.code} · {row.name}
              </p>
              <p className="text-muted-foreground">
                {humanise(row.category)} · {cash(row.currency, row.unitAmount)}
                {row.tax && ` · plus ${row.tax.name} ${row.tax.percent}%`}
              </p>
            </div>
            <span className="flex items-center gap-2">
              {!row.active && <Badge>Not offered</Badge>}
              {manages && (
                <Button
                  variant="secondary"
                  aria-label={`Edit charge: ${row.code}`}
                  onClick={() => setOpen({ charge: row })}
                >
                  Edit
                </Button>
              )}
            </span>
          </>
        )}
      </RecordList>
      {open && (
        <EntityDialog
          title={charge ? 'Edit charge' : 'Add charge'}
          description="Invoices already made keep their amounts."
          submitLabel="Save charge"
          schema={
            charge
              ? formSchema(
                  { ...shape, active: z.boolean(), version: z.number() },
                  updateChargeSchema,
                )
              : formSchema(shape, createChargeSchema)
          }
          fields={[
            { name: 'code', label: 'Code' },
            { name: 'name', label: 'Name' },
            {
              name: 'category',
              label: 'Kind',
              type: 'select',
              options: choices(CHARGE_CATEGORIES),
            },
            { name: 'unitAmount', label: 'Amount', type: 'number' },
            { name: 'currency', label: 'Currency' },
            {
              name: 'taxRateId',
              label: 'Tax added',
              type: 'select',
              placeholder: 'No tax',
              options: [
                ...(options.data?.taxRates ?? []),
                ...(charge?.tax && !options.data?.taxRates.some((r) => r.id === charge.tax!.id)
                  ? [charge.tax]
                  : []),
              ].map((r) => ({ value: r.id, label: `${r.name} ${r.percent}%` })),
            },
            ...(charge
              ? [{ name: 'active', label: 'Offered', type: 'boolean' as const, options: yesNo }]
              : []),
          ]}
          defaults={
            charge ? { ...defaults, active: charge.active, version: charge.version } : defaults
          }
          onSubmit={(body) =>
            save(
              charge ? 'PUT' : 'POST',
              charge ? `/finance/charges/${charge.id}` : '/finance/charges',
              body,
              'Charge saved.',
            )
          }
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

function Plans() {
  const { can } = useUser();
  const manages = can('billing.manage');
  const save = useSave();
  const plans = useRecords<PlanEntry[]>('finance/plans');
  const charges = useRecords<ChargeEntry[]>('finance/charges');
  const [open, setOpen] = useState<{ plan?: PlanEntry } | null>(null);
  const plan = open?.plan;
  return (
    <div className="grid gap-3">
      {manages && (
        <Button className="justify-self-start" onClick={() => setOpen({})}>
          Add plan
        </Button>
      )}
      <RecordList title="Billing plans" query={plans} empty="No plan set up">
        {(row) => (
          <>
            <div>
              <p className="font-medium">
                {row.name} · {cash(row.currency, row.total)} a month
              </p>
              <p className="text-muted-foreground">
                {row.lines.map((l) => `${l.quantity} × ${l.name}`).join(', ')} · {row.residents}{' '}
                billed
              </p>
            </div>
            <span className="flex items-center gap-2">
              {!row.active && <Badge>Not offered</Badge>}
              {manages && (
                <Button
                  variant="secondary"
                  aria-label={`Edit plan: ${row.name}`}
                  onClick={() => setOpen({ plan: row })}
                >
                  Edit
                </Button>
              )}
            </span>
          </>
        )}
      </RecordList>
      {open && charges.data && (
        <RowsDialog
          title={plan ? 'Edit plan' : 'Add plan'}
          submitLabel="Save plan"
          rowName="Charge"
          fields={[
            { name: 'name', label: 'Plan name' },
            { name: 'currency', label: 'Currency' },
            ...(plan
              ? [{ name: 'active', label: 'Offered', type: 'select' as const, options: yesNo }]
              : []),
          ]}
          initial={{
            name: plan?.name ?? '',
            currency: plan?.currency ?? charges.data[0]?.currency ?? '',
            active: String(plan?.active ?? true),
          }}
          columns={[
            {
              name: 'chargeId',
              label: 'Charge',
              type: 'select',
              placeholder: 'Choose a charge',
              options: charges.data.map((c) => ({
                value: c.id,
                label: `${c.name} · ${cash(c.currency, c.unitAmount)}`,
              })),
            },
            { name: 'quantity', label: 'Quantity a month', type: 'number' },
          ]}
          rows={
            plan?.lines.map((l): Values => ({ chargeId: l.chargeId, quantity: l.quantity })) ?? [
              { quantity: '1' },
            ]
          }
          newRow={{ quantity: '1' }}
          schema={plan ? updateBillingPlanSchema : createBillingPlanSchema}
          toBody={(head, rows) => ({
            name: head.name ?? '',
            currency: head.currency ?? '',
            lines: rows.map((row) => ({
              chargeId: row.chargeId ?? '',
              quantity: typed(row.quantity),
            })),
            ...(plan ? { active: head.active === 'true', version: plan.version } : {}),
          })}
          onSubmit={(body) =>
            save(
              plan ? 'PUT' : 'POST',
              plan ? `/finance/plans/${plan.id}` : '/finance/plans',
              body,
              'Plan saved.',
            )
          }
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

export function PlansPage() {
  return (
    <div className="grid gap-4">
      <PageTitle title="Billing plans" description="What is charged, and the monthly plans." />
      <Tabs
        label="Billing plans"
        tabs={[
          { key: 'plans', label: 'Plans', content: <Plans /> },
          { key: 'charges', label: 'Charges', content: <Charges /> },
          {
            key: 'tax',
            label: 'Tax and rules',
            content: (
              <div className="grid gap-4">
                <TaxRates />
                <BillingRules />
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}

export function InvoiceDialog({
  invoice,
  residentId,
  billed,
  onClose,
}: {
  invoice?: InvoiceDetail;
  residentId?: string;
  /** Completed work to start the draft from; the officer enters each price. */
  billed?: BillableItem[];
  onClose: () => void;
}) {
  const save = useSave();
  const options = useFinanceOptions();
  if (!options.data) return null;
  return (
    <RowsDialog
      title={invoice ? 'Edit draft invoice' : 'New invoice'}
      description="A discount is a line with a negative amount."
      submitLabel="Save draft"
      rowName="Line"
      fields={[
        ...(invoice
          ? []
          : [
              {
                name: 'residentId',
                label: 'Resident',
                type: 'select' as const,
                placeholder: 'Choose a resident',
                options: options.data.residents.map((r) => ({
                  value: r.id,
                  label: `${r.name} · ${r.reference}`,
                })),
              },
              { name: 'currency', label: 'Currency' },
            ]),
        { name: 'payerName', label: 'Who pays' },
        { name: 'payerAddress', label: 'Payer’s address' },
        { name: 'dueDays', label: 'Days to pay', type: 'number' as const },
        { name: 'note', label: 'Note on the invoice' },
      ]}
      initial={{
        residentId: residentId ?? '',
        currency: '',
        payerName: invoice?.payerName ?? '',
        payerAddress: invoice?.payerAddress ?? '',
        dueDays: String(invoice?.dueDays ?? 14),
        note: invoice?.note ?? '',
      }}
      columns={[
        { name: 'description', label: 'Description' },
        { name: 'category', label: 'Kind', type: 'select', options: choices(CHARGE_CATEGORIES) },
        { name: 'quantity', label: 'Quantity', type: 'number' },
        { name: 'unitAmount', label: 'Amount each', type: 'number' },
        {
          name: 'taxRateId',
          label: 'Tax added',
          type: 'select',
          placeholder: 'No tax',
          options: options.data.taxRates.map((r) => ({
            value: r.id,
            label: `${r.name} ${r.percent}%`,
          })),
        },
      ]}
      rows={
        invoice?.lines.map((l): Values => ({
          description: l.description,
          category: l.category,
          quantity: l.quantity,
          unitAmount: l.unitAmount,
          taxRateId: l.taxRateId ?? '',
          sourceType: l.sourceType ?? '',
          sourceId: l.sourceId ?? '',
        })) ??
        billed?.map((item): Values => ({
          description: item.description,
          category: item.category,
          quantity: '1',
          sourceType: item.sourceType,
          sourceId: item.sourceId,
        })) ?? [{ category: 'RESIDENCE', quantity: '1' }]
      }
      newRow={{ category: 'OTHER', quantity: '1' }}
      schema={invoice ? updateInvoiceSchema : createInvoiceSchema}
      toBody={(head, rows) => ({
        ...(invoice
          ? { version: invoice.version }
          : { residentId: head.residentId ?? '', currency: head.currency ?? '' }),
        payerName: head.payerName ?? '',
        payerAddress: head.payerAddress ?? '',
        note: head.note ?? '',
        dueDays: typed(head.dueDays),
        lines: rows.map((row) => ({
          description: row.description ?? '',
          category: row.category ?? '',
          quantity: typed(row.quantity),
          unitAmount: typed(row.unitAmount),
          taxRateId: row.taxRateId || null,
          sourceType: row.sourceType || null,
          sourceId: row.sourceId || null,
        })),
      })}
      onSubmit={(body) =>
        save(
          invoice ? 'PUT' : 'POST',
          invoice ? `/finance/invoices/${invoice.id}` : '/finance/invoices',
          body,
          'Draft saved.',
        )
      }
      onClose={onClose}
    />
  );
}

function GenerateDialog({ onClose }: { onClose: () => void }) {
  const save = useSave();
  const options = useFinanceOptions();
  const own = useOwnFacility();
  if (!options.data) return null;
  const { facilities } = options.data;
  return (
    <EntityDialog
      title="Draft monthly invoices"
      description="One draft for each resident with billing details and none yet for that month. A whole month is charged."
      submitLabel="Draft invoices"
      schema={formSchema(
        { facilityId: z.string().nullable(), month: z.string() },
        generateInvoicesSchema,
      )}
      fields={[
        {
          name: 'facilityId',
          label: 'Facility',
          type: 'select',
          placeholder: 'Choose a facility',
          options: facilities.map((f) => ({ value: f.id, label: f.name })),
        },
        { name: 'month', label: 'Month', hint: 'Year and month, for example 2026-11.' },
      ]}
      defaults={{
        facilityId: own ?? (facilities.length === 1 ? facilities[0]!.id : null),
        month: today().slice(0, 7),
      }}
      onSubmit={async (body) => {
        const result = (await save(
          'POST',
          '/finance/invoice-runs',
          body,
          'Monthly invoices drafted.',
        )) as { created: number; skipped: string[] };
        // Whoever was left out stays on screen until dismissed.
        if (result.skipped.length > 0) {
          toast.warning(`Left out: ${result.skipped.join('; ')}`, { duration: Infinity });
        }
      }}
      onClose={onClose}
    />
  );
}

export function InvoicesList({ residentId }: { residentId?: string }) {
  const { can, href } = useUser();
  const [state, setState] = useState('');
  const [open, setOpen] = useState<'new' | 'run' | null>(null);
  const manages = can('billing.manage');
  return (
    <>
      {manages && !residentId && (
        <div className="flex justify-end">
          <Button variant="secondary" onClick={() => setOpen('run')}>
            Draft monthly invoices
          </Button>
        </div>
      )}
      <ResourceList<InvoiceEntry>
        title="Invoices"
        headingLevel={residentId ? 'h2' : 'h1'}
        path="finance/invoices"
        searchLabel="Search by number, payer or resident"
        filters={{ state, residentId }}
        filterControls={
          <FilterSelect
            label="State"
            value={state}
            onChange={setState}
            all="All invoices"
            options={choices(INVOICE_STATES)}
          />
        }
        create={manages ? { label: 'New invoice', onClick: () => setOpen('new') } : undefined}
        renderItem={(invoice) => (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <Link
                href={`${href('invoices')}/${invoice.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {invoice.number ?? 'Draft'} · {invoice.resident.name}
              </Link>
              <p className="text-muted-foreground">
                {cash(invoice.currency, invoice.total)}
                {invoice.number && ` · owing ${cash(invoice.currency, invoice.balance)}`}
                {invoice.dueOn && ` · due ${formatDay(invoice.dueOn)}`}
                {invoice.recurringMonth && ` · for ${invoice.recurringMonth}`}
              </p>
            </div>
            <MoneyState value={invoice.state} />
          </div>
        )}
      />
      {open === 'new' && <InvoiceDialog residentId={residentId} onClose={() => setOpen(null)} />}
      {open === 'run' && <GenerateDialog onClose={() => setOpen(null)} />}
    </>
  );
}

type InvoiceStep = 'edit' | 'adjust' | 'void' | 'pay' | { reject: string };

function Checkout({ invoice }: { invoice: InvoiceDetail }) {
  const { can } = useUser();
  const gateway = useRecords<GatewayStatus>('finance/gateway');
  const start = useMutation({
    mutationFn: () =>
      send<{ url: string }>('POST', `/finance/invoices/${invoice.id}/checkout`, {
        amount: Number(invoice.balance),
      }),
    onSuccess: ({ url }) => window.open(url, '_blank', 'noopener,noreferrer'),
  });
  // No button without a configured provider.
  if (!can('payments.record') || !gateway.data?.provider) return null;
  return (
    <Button variant="secondary" loading={start.isPending} onClick={() => start.mutate()}>
      Start online payment
    </Button>
  );
}

export function InvoiceView({ invoice }: { invoice: InvoiceDetail }) {
  const { can, href } = useUser();
  const save = useSave();
  const [step, setStep] = useState<InvoiceStep | null>(null);
  const manages = can('billing.manage');
  const draft = invoice.state === 'DRAFT';
  const live = !draft && invoice.state !== 'VOID';
  const owing = live && invoice.state !== 'PAID';
  const close = () => setStep(null);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <PageTitle
          title={invoice.number ? `Invoice ${invoice.number}` : 'Draft invoice'}
          description={`${invoice.resident.name} · ${invoice.residentReference}`}
        />
        <MoneyState value={invoice.state} />
      </div>
      <div className="flex flex-wrap gap-2 print:hidden">
        {manages && draft && (
          <>
            {invoice.mayApprove && (
              <ActionButton
                label="Approve invoice"
                path={`/finance/invoices/${invoice.id}/approve`}
                body={{ version: invoice.version }}
                message="Invoice approved."
              />
            )}
            {(!invoice.approvalRequired || invoice.approvedBy) && (
              <ActionButton
                label="Issue invoice"
                path={`/finance/invoices/${invoice.id}/issue`}
                body={{ version: invoice.version }}
                message="Invoice issued."
              />
            )}
            <Button variant="secondary" onClick={() => setStep('edit')}>
              Edit draft
            </Button>
          </>
        )}
        {owing && can('payments.record') && (
          <Button onClick={() => setStep('pay')}>Record payment</Button>
        )}
        {owing && <Checkout invoice={invoice} />}
        {manages && live && (
          <Button variant="secondary" onClick={() => setStep('adjust')}>
            Credit or debit
          </Button>
        )}
        {manages && invoice.state !== 'VOID' && (
          <Button variant="secondary" onClick={() => setStep('void')}>
            {draft ? 'Discard draft' : 'Void invoice'}
          </Button>
        )}
        {manages && invoice.state === 'OVERDUE' && invoice.payerEmail && (
          <ActionButton
            label="Send reminder"
            path={`/finance/invoices/${invoice.id}/remind`}
            body={{}}
            message="Reminder queued for sending."
          />
        )}
        {live && (
          <>
            <a
              className="inline-flex min-h-11 items-center font-medium text-primary underline"
              href={`/api/v1/finance/invoices/${invoice.id}/pdf`}
              download
            >
              Download PDF
            </a>
            <Button variant="secondary" onClick={() => window.print()}>
              Print
            </Button>
          </>
        )}
      </div>
      {draft && invoice.approvalRequired && !invoice.approvedBy && (
        <Alert>Another person must approve this draft before it can be issued.</Alert>
      )}
      {invoice.voidReason && <Alert>Void: {invoice.voidReason}</Alert>}
      <Panel title="Invoice">
        <Facts
          items={[
            ['Facility', invoice.facility.name],
            ['Bill to', invoice.payerName],
            ['Address', invoice.payerAddress],
            ['Issued', invoice.issuedOn ? formatDay(invoice.issuedOn) : 'Not issued'],
            [
              'Due',
              invoice.dueOn ? formatDay(invoice.dueOn) : `${invoice.dueDays} days after issue`,
            ],
            ...(Number(invoice.taxTotal)
              ? [
                  ['Tax included in total', cash(invoice.currency, invoice.taxTotal)] as [
                    string,
                    string,
                  ],
                ]
              : []),
            ['Total', cash(invoice.currency, invoice.total)],
            ...(invoice.approvedBy
              ? [['Approved by', invoice.approvedBy] as [string, string]]
              : []),
            ['Still owing', live ? cash(invoice.currency, invoice.balance) : 'Nothing'],
            ['Note', invoice.note],
          ]}
        />
        <ul aria-label="Invoice lines" className="mt-4 divide-y border-t text-sm">
          {invoice.lines.map((line, index) => (
            <li key={index} className="flex flex-wrap justify-between gap-2 py-2">
              <span>
                {line.description}
                <span className="text-muted-foreground">
                  {' '}
                  · {line.quantity} × {cash(invoice.currency, line.unitAmount)}
                  {line.taxName &&
                    ` · plus ${line.taxName} ${line.taxPercent}%: ${cash(invoice.currency, line.taxAmount)}`}
                </span>
              </span>
              <span className="font-medium">{cash(invoice.currency, line.amount)}</span>
            </li>
          ))}
        </ul>
      </Panel>
      {invoice.adjustments.length > 0 && (
        <Panel title="Adjustments">
          <ul aria-label="Adjustments" className="divide-y text-sm">
            {invoice.adjustments.map((a) => (
              <li key={a.id} className="grid gap-1 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    {humanise(a.kind)} {cash(invoice.currency, a.amount)}
                  </span>
                  <State value={a.status} />
                </div>
                <p>{a.reason}</p>
                <p className="text-muted-foreground">
                  Proposed by {a.proposedBy}
                  {a.decidedBy && ` · decided by ${a.decidedBy}`}
                </p>
                {a.kind === 'CREDIT' && a.status === 'APPROVED' && (
                  <a
                    className="inline-flex min-h-11 items-center justify-self-start font-medium text-primary underline"
                    href={`/api/v1/finance/adjustments/${a.id}/pdf`}
                    download
                  >
                    Download credit note {a.number}
                  </a>
                )}
                {a.status === 'PROPOSED' && manages && !a.proposedByMe && (
                  <div className="flex flex-wrap gap-2">
                    <ActionButton
                      label="Approve"
                      name={a.reason}
                      path={`/finance/adjustments/${a.id}/decision`}
                      body={{ approve: true }}
                      message="Adjustment approved."
                    />
                    <Button variant="secondary" onClick={() => setStep({ reject: a.id })}>
                      Refuse
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel title="Payments applied">
        {invoice.payments.length === 0 ? (
          <EmptyState title="Nothing applied" />
        ) : (
          <ul aria-label="Payments applied" className="divide-y text-sm">
            {invoice.payments.map((p, index) => (
              <li key={index} className="flex flex-wrap items-center justify-between gap-2">
                <Link
                  href={`${href('payments')}/${p.paymentId}`}
                  className="inline-flex min-h-11 items-center font-medium text-primary underline"
                >
                  {p.receiptNumber}
                </Link>
                <span className="font-medium">{cash(invoice.currency, p.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {invoice.reminders.length > 0 && (
        <Panel title="Reminders">
          <ul aria-label="Reminders" className="divide-y text-sm">
            {invoice.reminders.map((r) => (
              <li key={r.at} className="py-2">
                {formatDateTime(r.at)} · queued to {r.sentTo} by {r.by}, owing{' '}
                {cash(invoice.currency, r.balance)}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel title="History">
        <ul aria-label="History" className="divide-y text-sm">
          {invoice.history.map((h, index) => (
            <li key={index} className="py-2">
              {formatDateTime(h.at)} · {humanise(h.event)}
              {h.by && ` · ${h.by}`}
            </li>
          ))}
        </ul>
      </Panel>
      {step === 'edit' && <InvoiceDialog invoice={invoice} onClose={close} />}
      {step === 'pay' && (
        <RecordPaymentDialog residentId={invoice.resident.id} invoice={invoice} onClose={close} />
      )}
      {step === 'adjust' && (
        <EntityDialog
          title="Credit or debit"
          description="Someone else must approve it before the balance changes."
          submitLabel="Propose adjustment"
          schema={formSchema(
            { kind: z.string(), amount: z.number().nullable(), reason: z.string() },
            adjustmentSchema,
          )}
          fields={[
            { name: 'kind', label: 'Kind', type: 'select', options: choices(ADJUSTMENT_KINDS) },
            { name: 'amount', label: 'Amount', type: 'number' },
            { name: 'reason', label: 'Reason', type: 'textarea' },
          ]}
          defaults={{ kind: 'CREDIT', amount: null, reason: '' }}
          onSubmit={(body) =>
            save('POST', `/finance/invoices/${invoice.id}/adjustments`, body, 'Proposed.')
          }
          onClose={close}
        />
      )}
      {step === 'void' && (
        <EntityDialog
          title={draft ? 'Discard draft' : 'Void invoice'}
          submitLabel="Confirm"
          schema={voidInvoiceSchema}
          fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
          defaults={{ reason: '', version: invoice.version }}
          onSubmit={(body) =>
            save('POST', `/finance/invoices/${invoice.id}/void`, body, 'Invoice voided.')
          }
          onClose={close}
        />
      )}
      {typeof step === 'object' && step && (
        <EntityDialog
          title="Refuse adjustment"
          submitLabel="Refuse"
          schema={financeDecisionSchema}
          fields={[{ name: 'note', label: 'Reason', type: 'textarea' }]}
          defaults={{ approve: false, note: '' }}
          onSubmit={(body) =>
            save('POST', `/finance/adjustments/${step.reject}/decision`, body, 'Refused.')
          }
          onClose={close}
        />
      )}
    </>
  );
}
