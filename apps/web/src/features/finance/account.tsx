'use client';

import type { BillableItem, BillingAccountDetail, Statement } from '@carenest/types';
import { Button, EmptyState, TextField } from '@carenest/ui';
import {
  billingAgreementSchema,
  billingContactSchema,
  endAgreementSchema,
} from '@carenest/validation';
import { useState } from 'react';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useRecords } from '@/components/forms/record-list';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { formatDay, today } from '@/features/residents/shared';
import { humanise } from '@/lib/format';
import { InvoiceDialog } from './billing';
import { cash } from './shared';

type Open = 'contact' | 'agreement' | { end: string } | null;

function StatementPanel({ id }: { id: string }) {
  const [from, setFrom] = useState(`${today().slice(0, 4)}-01-01`);
  const [to, setTo] = useState(today());
  const statement = useRecords<Statement>(
    `finance/accounts/${id}/statement?from=${from}&to=${to}`,
    !!from && !!to && from <= to,
  );
  return (
    <Panel title="Account statement">
      <div className="grid gap-3 text-sm">
        <div className="grid gap-3 sm:grid-cols-2 print:hidden">
          <TextField
            label="From"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <TextField label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        {statement.data && (
          <>
            {statement.data.currencies.length === 0 && (
              <EmptyState title="Nothing on the account" />
            )}
            {statement.data.currencies.map((c) => (
              <p key={c.currency} className="font-medium">
                Owed at the start {cash(c.currency, c.opening)} · at the end{' '}
                {cash(c.currency, c.closing)}
              </p>
            ))}
            <p className="text-muted-foreground">
              A negative figure is money held on account. Void invoices are not listed.
            </p>
            <ul aria-label="Statement entries" className="divide-y">
              {statement.data.entries.map((entry, index) => (
                <li key={index} className="flex flex-wrap justify-between gap-2 py-2">
                  <span>
                    {formatDay(entry.date)} · {humanise(entry.kind)} · {entry.reference}
                  </span>
                  <span className="font-medium">
                    {cash(entry.currency, entry.amount)} · balance{' '}
                    {cash(entry.currency, entry.balance)}
                  </span>
                </li>
              ))}
            </ul>
            <Button
              variant="secondary"
              className="justify-self-start print:hidden"
              onClick={() => window.print()}
            >
              Print statement
            </Button>
          </>
        )}
      </div>
    </Panel>
  );
}

function CompletedWork({ id }: { id: string }) {
  const items = useRecords<BillableItem[]>(`finance/accounts/${id}/billable`);
  const [chosen, setChosen] = useState<string[]>([]);
  const [drafting, setDrafting] = useState(false);
  const picked = (items.data ?? []).filter((item) => chosen.includes(item.sourceId));
  return (
    <Panel title="Completed work not yet billed">
      <div className="grid gap-2 text-sm">
        {items.data?.length === 0 && <EmptyState title="Nothing waiting to be billed" />}
        <ul aria-label="Completed work not yet billed" className="divide-y">
          {items.data?.map((item) => (
            <li key={item.sourceId}>
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={chosen.includes(item.sourceId)}
                  onChange={(event) =>
                    setChosen(
                      event.target.checked
                        ? [...chosen, item.sourceId]
                        : chosen.filter((value) => value !== item.sourceId),
                    )
                  }
                />
                {item.description}
              </label>
            </li>
          ))}
        </ul>
        {picked.length > 0 && (
          <Button className="justify-self-start" onClick={() => setDrafting(true)}>
            Draft an invoice for {picked.length} chosen
          </Button>
        )}
      </div>
      {drafting && (
        <InvoiceDialog
          residentId={id}
          billed={picked}
          onClose={() => {
            setDrafting(false);
            setChosen([]);
          }}
        />
      )}
    </Panel>
  );
}

export function AccountPage({ id }: { id: string }) {
  const { can } = useUser();
  const manages = can('billing.manage');
  const save = useSave();
  const account = useRecords<BillingAccountDetail>(`finance/accounts/${id}`);
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  return (
    <Loaded query={account}>
      {(data) => (
        <div className="grid gap-4">
          <PageTitle title={`Account of ${data.resident}`} description={data.reference} />
          <Panel title="Billing contacts">
            <div className="grid gap-2 text-sm">
              {data.contacts.length === 0 && <EmptyState title="No billing contact" />}
              <ul aria-label="Billing contacts" className="divide-y">
                {data.contacts.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      {[c.name, c.relationship, c.email, c.phone].filter(Boolean).join(' · ')}
                    </span>
                    {manages && (
                      <ActionButton
                        label="Remove"
                        name={c.name}
                        method="DELETE"
                        path={`/finance/accounts/${id}/contacts/${c.id}`}
                        message="Contact removed."
                      />
                    )}
                  </li>
                ))}
              </ul>
              {manages && (
                <Button
                  variant="secondary"
                  className="justify-self-start print:hidden"
                  onClick={() => setOpen('contact')}
                >
                  Add contact
                </Button>
              )}
            </div>
          </Panel>
          <Panel title="Billing agreements">
            <div className="grid gap-2 text-sm">
              {data.agreements.length === 0 && <EmptyState title="No agreement recorded" />}
              <ul aria-label="Billing agreements" className="divide-y">
                {data.agreements.map((a) => (
                  <li key={a.id} className="grid gap-1 py-2">
                    <p className="font-medium">{a.title}</p>
                    <p>
                      From {formatDay(a.startsOn)}
                      {a.endsOn && ` to ${formatDay(a.endsOn)}`} · signed by {a.signedBy} on{' '}
                      {formatDay(a.signedOn)}
                    </p>
                    <p className="whitespace-pre-line text-muted-foreground">{a.terms}</p>
                    {a.endedReason && <p>Ended: {a.endedReason}</p>}
                    {manages && !a.endedReason && (
                      <Button
                        variant="secondary"
                        className="justify-self-start print:hidden"
                        aria-label={`End agreement: ${a.title}`}
                        onClick={() => setOpen({ end: a.id })}
                      >
                        End agreement
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              {manages && (
                <Button
                  variant="secondary"
                  className="justify-self-start print:hidden"
                  onClick={() => setOpen('agreement')}
                >
                  Record agreement
                </Button>
              )}
            </div>
          </Panel>
          {manages && <CompletedWork id={id} />}
          <StatementPanel id={id} />
          {open === 'contact' && (
            <EntityDialog
              title="Add contact"
              submitLabel="Save contact"
              schema={formSchema(
                {
                  name: z.string(),
                  relationship: z.string(),
                  email: z.string(),
                  phone: z.string(),
                },
                billingContactSchema,
              )}
              fields={[
                { name: 'name', label: 'Name' },
                { name: 'relationship', label: 'Relationship to the resident' },
                { name: 'email', label: 'Email', type: 'email' },
                { name: 'phone', label: 'Telephone' },
              ]}
              defaults={{ name: '', relationship: '', email: '', phone: '' }}
              onSubmit={(body) =>
                save('POST', `/finance/accounts/${id}/contacts`, body, 'Contact added.')
              }
              onClose={close}
            />
          )}
          {open === 'agreement' && (
            <EntityDialog
              title="Record agreement"
              description="What was agreed cannot be edited. End it and record a new one instead."
              submitLabel="Save agreement"
              schema={billingAgreementSchema}
              fields={[
                { name: 'title', label: 'Title' },
                { name: 'startsOn', label: 'Starts', type: 'date' },
                { name: 'endsOn', label: 'Ends', type: 'date' },
                { name: 'terms', label: 'Terms', type: 'textarea' },
                { name: 'signedBy', label: 'Signed by' },
                { name: 'signedOn', label: 'Signed on', type: 'date' },
              ]}
              defaults={{
                title: '',
                startsOn: today(),
                endsOn: '',
                terms: '',
                signedBy: '',
                signedOn: today(),
              }}
              onSubmit={(body) =>
                save('POST', `/finance/accounts/${id}/agreements`, body, 'Agreement recorded.')
              }
              onClose={close}
            />
          )}
          {typeof open === 'object' && open && (
            <EntityDialog
              title="End agreement"
              submitLabel="End agreement"
              schema={endAgreementSchema}
              fields={[
                { name: 'endsOn', label: 'Last day', type: 'date' },
                { name: 'reason', label: 'Reason', type: 'textarea' },
              ]}
              defaults={{ endsOn: today(), reason: '' }}
              onSubmit={(body) =>
                save(
                  'POST',
                  `/finance/accounts/${id}/agreements/${open.end}/end`,
                  body,
                  'Agreement ended.',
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
