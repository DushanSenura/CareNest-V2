'use client';

import type { OrganizationSubscriptionDetail, PlatformInvoiceEntry } from '@carenest/types';
import { Badge, Button, EmptyState } from '@carenest/ui';
import {
  graceDaysSchema,
  platformInvoiceSchema,
  platformPaymentSchema,
  platformReasonSchema,
  renewSubscriptionSchema,
} from '@carenest/validation';
import { useState } from 'react';
import { z } from 'zod';
import { formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useRecords } from '@/components/forms/record-list';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { choices, formatDay, today } from '@/features/residents/shared';
import { humanise } from '@/lib/format';

type Open =
  | 'invoice'
  | 'renew'
  | 'grace'
  | { pay: PlatformInvoiceEntry }
  | { void: PlatformInvoiceEntry }
  | { reverse: string }
  | null;

const METHODS = ['BANK_TRANSFER', 'CASH', 'CHEQUE', 'CARD', 'OTHER'] as const;

export function PlatformBilling({ id }: { id: string }) {
  const save = useSave();
  const detail = useRecords<OrganizationSubscriptionDetail>(`subscriptions/organizations/${id}`);
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const target = typeof open === 'object' ? open : null;
  return (
    <Loaded query={detail}>
      {(data) => (
        <div className="grid gap-4">
          <PageTitle
            title={`Subscription of ${data.name}`}
            description={
              data.current
                ? `${data.current.plan.name} · ${humanise(data.current.status)}${
                    data.current.endsOn ? ` · ends ${formatDay(data.current.endsOn)}` : ''
                  }`
                : 'No subscription'
            }
          />
          {data.expiry !== 'NONE' && (
            <Badge tone="warning">
              {data.expiry === 'GRACE' ? 'In the grace period' : 'Lapsed'}
            </Badge>
          )}
          <div className="flex flex-wrap gap-2">
            {data.current?.status === 'ACTIVE' && (
              <Button onClick={() => setOpen('invoice')}>Raise invoice</Button>
            )}
            {data.current?.endsOn && data.current.status !== 'CANCELLED' && (
              <Button variant="secondary" onClick={() => setOpen('renew')}>
                Renew
              </Button>
            )}
            <Button variant="secondary" onClick={() => setOpen('grace')}>
              Grace period: {data.graceDays} days
            </Button>
          </div>
          <Panel title="Platform invoices">
            {data.invoices.length === 0 ? (
              <EmptyState title="Nothing billed" />
            ) : (
              <ul aria-label="Platform invoices" className="divide-y text-sm">
                {data.invoices.map((invoice) => (
                  <li key={invoice.id} className="grid gap-1 py-2">
                    <p className="font-medium">
                      {invoice.number} · {invoice.currency} {invoice.amount} ·{' '}
                      {humanise(invoice.state)}
                    </p>
                    <p className="text-muted-foreground">
                      {invoice.plan} · {formatDay(invoice.periodStart)} to{' '}
                      {formatDay(invoice.periodEnd)} · due {formatDay(invoice.dueOn)} · paid{' '}
                      {invoice.paid}
                    </p>
                    {invoice.payments.map((p) => (
                      <div key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          {formatDay(p.receivedOn)} · {p.amount} by {humanise(p.method)}
                          {p.reference && ` · ${p.reference}`}
                          {p.reversedReason && ` · reversed: ${p.reversedReason}`}
                        </span>
                        {!p.reversedReason && (
                          <Button
                            variant="secondary"
                            aria-label={`Reverse payment of ${p.amount} on ${invoice.number}`}
                            onClick={() => setOpen({ reverse: p.id })}
                          >
                            Reverse payment
                          </Button>
                        )}
                      </div>
                    ))}
                    <div className="flex flex-wrap gap-2">
                      {(invoice.state === 'ISSUED' || invoice.state === 'OVERDUE') && (
                        <Button
                          variant="secondary"
                          aria-label={`Record payment: ${invoice.number}`}
                          onClick={() => setOpen({ pay: invoice })}
                        >
                          Record payment
                        </Button>
                      )}
                      {invoice.state !== 'VOID' && Number(invoice.paid) === 0 && (
                        <Button
                          variant="secondary"
                          aria-label={`Void: ${invoice.number}`}
                          onClick={() => setOpen({ void: invoice })}
                        >
                          Void
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Subscription history">
            <ul aria-label="Subscription history" className="divide-y text-sm">
              {data.history.map((record) => (
                <li key={record.id} className="py-2">
                  {record.plan.name} · {humanise(record.status)} · {formatDay(record.startsOn)}
                  {record.endsOn && ` to ${formatDay(record.endsOn)}`}
                </li>
              ))}
            </ul>
          </Panel>

          {open === 'invoice' && (
            <EntityDialog
              title="Raise invoice"
              description="One month at the current plan's price."
              submitLabel="Raise invoice"
              schema={formSchema(
                { periodStart: z.string(), dueDays: z.number().nullable() },
                platformInvoiceSchema,
              )}
              fields={[
                { name: 'periodStart', label: 'Month starting', type: 'date' },
                { name: 'dueDays', label: 'Days to pay', type: 'number' },
              ]}
              defaults={{ periodStart: today(), dueDays: 14 }}
              onSubmit={(body) =>
                save('POST', `/subscriptions/organizations/${id}/invoices`, body, 'Invoiced.')
              }
              onClose={close}
            />
          )}
          {open === 'renew' && (
            <EntityDialog
              title="Renew subscription"
              submitLabel="Renew"
              schema={formSchema({ months: z.number().nullable() }, renewSubscriptionSchema)}
              fields={[{ name: 'months', label: 'Months', type: 'number' }]}
              defaults={{ months: 12 }}
              onSubmit={(body) =>
                save('POST', `/subscriptions/organizations/${id}/renew`, body, 'Renewed.')
              }
              onClose={close}
            />
          )}
          {open === 'grace' && (
            <EntityDialog
              title="Grace period"
              description="Applies to every organization. Records stay available even after it ends."
              submitLabel="Save"
              schema={formSchema({ days: z.number().nullable() }, graceDaysSchema)}
              fields={[{ name: 'days', label: 'Days after the end date', type: 'number' }]}
              defaults={{ days: data.graceDays }}
              onSubmit={(body) => save('PUT', '/subscriptions/grace-period', body, 'Saved.')}
              onClose={close}
            />
          )}
          {target && 'pay' in target && (
            <EntityDialog
              title="Record payment"
              description={target.pay.number}
              submitLabel="Save payment"
              schema={formSchema(
                {
                  amount: z.string(),
                  method: z.string(),
                  reference: z.string(),
                  receivedOn: z.string(),
                },
                platformPaymentSchema,
              )}
              fields={[
                { name: 'amount', label: 'Amount' },
                { name: 'method', label: 'Method', type: 'select', options: choices(METHODS) },
                { name: 'reference', label: 'Reference' },
                { name: 'receivedOn', label: 'Received on', type: 'date' },
              ]}
              defaults={{
                amount: (Number(target.pay.amount) - Number(target.pay.paid)).toFixed(2),
                method: 'BANK_TRANSFER',
                reference: '',
                receivedOn: today(),
              }}
              onSubmit={(body) =>
                save(
                  'POST',
                  `/subscriptions/invoices/${target.pay.id}/payments`,
                  body,
                  'Payment recorded.',
                )
              }
              onClose={close}
            />
          )}
          {target && ('void' in target || 'reverse' in target) && (
            <EntityDialog
              title={'void' in target ? 'Void invoice' : 'Reverse payment'}
              submitLabel="Confirm"
              schema={platformReasonSchema}
              fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
              defaults={{ reason: '' }}
              onSubmit={(body) =>
                save(
                  'POST',
                  'void' in target
                    ? `/subscriptions/invoices/${target.void.id}/void`
                    : `/subscriptions/payments/${target.reverse}/reversal`,
                  body,
                  'Done.',
                )
              }
              onClose={close}
            />
          )}
        </div>
      )}
    </Loaded>
  );
}
