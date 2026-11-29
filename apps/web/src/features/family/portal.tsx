'use client';

import type { FamilyOverview, FamilyResidentSummary } from '@carenest/types';
import { Alert, Badge, Button, EmptyState } from '@carenest/ui';
import { familyVisitSchema } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useRecords } from '@/components/forms/record-list';
import { type Tab, Tabs } from '@/components/navigation/tabs';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel, PanelLink } from '@/features/platform/section';
import { formatDay, today } from '@/features/residents/shared';
import { errorMessage, getData } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { formatDateTime, humanise } from '@/lib/format';

const useRelatives = () => useRecords<FamilyResidentSummary[]>('family/residents');

const NOBODY = (
  <EmptyState
    title="Nobody is shared with you at the moment"
    description="Access depends on the resident’s consent or legal authority. Ask the facility if you expected to see someone."
  />
);

function Relatives({ people }: { people: FamilyResidentSummary[] }) {
  const { href } = useUser();
  return (
    <ul aria-label="My residents" className="divide-y text-sm">
      {people.map((person) => (
        <li
          key={person.resident.id}
          className="flex flex-wrap items-center justify-between gap-2 py-3"
        >
          <div>
            <Link
              href={`${href('family')}/${person.resident.id}`}
              className="inline-flex min-h-11 items-center font-medium text-primary underline"
            >
              {person.resident.name}
            </Link>
            <p className="text-muted-foreground">
              {person.facility} · you are their {person.relationship.toLowerCase()}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The family member's home page. */
export function FamilyPanel() {
  const { href } = useUser();
  const people = useRelatives();
  return (
    <Panel
      title="My residents"
      action={<PanelLink href={href('requests')}>Feedback and requests</PanelLink>}
    >
      <Loaded query={people}>
        {(rows) => (rows.length ? <Relatives people={rows} /> : NOBODY)}
      </Loaded>
    </Panel>
  );
}

export function MyResidents() {
  const people = useRelatives();
  return (
    <div className="grid gap-4">
      <PageTitle title="My residents" description="What each person’s facility shares with you." />
      <Panel title="Linked residents">
        <Loaded query={people}>
          {(rows) => (rows.length ? <Relatives people={rows} /> : NOBODY)}
        </Loaded>
      </Panel>
    </div>
  );
}

function VisitDialog({ overview, onClose }: { overview: FamilyOverview; onClose: () => void }) {
  const save = useSave();
  const { from, to } = overview.visitingHours;
  const toBody = (values: Record<string, unknown>) => values;
  return (
    <EntityDialog
      title="Ask to visit"
      description={
        from || to
          ? `Visiting hours: ${from ?? '00:00'} to ${to ?? '23:59'}. Reception will confirm.`
          : 'Reception will confirm your visit.'
      }
      submitLabel="Send request"
      schema={formSchema(
        {
          visitDate: z.string(),
          startTime: z.string(),
          endTime: z.string(),
          partySize: z.number().nullable(),
          purpose: z.string(),
        },
        familyVisitSchema,
        toBody,
      )}
      fields={[
        { name: 'visitDate', label: 'Date', type: 'date' },
        { name: 'startTime', label: 'From', type: 'time' },
        { name: 'endTime', label: 'Until', type: 'time' },
        { name: 'partySize', label: 'How many people', type: 'number' },
        { name: 'purpose', label: 'Purpose of the visit' },
      ]}
      defaults={{
        visitDate: today(),
        startTime: from ?? '10:00',
        endTime: '11:00',
        partySize: 1,
        purpose: '',
      }}
      onSubmit={(values) =>
        save(
          'POST',
          `/family/residents/${overview.resident.id}/visits`,
          values,
          'Visit request sent.',
        )
      }
      onClose={onClose}
    />
  );
}

function FileButton({ id, name, label }: { id: string; name: string; label: string }) {
  return (
    <Button
      variant="secondary"
      size="sm"
      aria-label={`${label}: ${name}`}
      onClick={() =>
        downloadFile(`family/documents/${id}/file`, name).catch((error) =>
          toast.error(errorMessage(error)),
        )
      }
    >
      <Download aria-hidden />
      {label}
    </Button>
  );
}

function List<T>({
  label,
  rows,
  empty,
  render,
}: {
  label: string;
  rows: T[];
  empty: string;
  render: (row: T) => React.ReactNode;
}) {
  if (!rows.length) return <EmptyState title={empty} />;
  return (
    <ul aria-label={label} className="divide-y text-sm">
      {rows.map((row, index) => (
        <li key={index} className="flex flex-wrap items-center justify-between gap-2 py-3">
          {render(row)}
        </li>
      ))}
    </ul>
  );
}

function Updates({ overview }: { overview: FamilyOverview }) {
  return (
    <Panel title="Updates from the care team">
      <List
        label="Updates"
        rows={overview.updates}
        empty="No updates have been shared yet"
        render={(update) => (
          <article className="grid min-w-0 flex-1 gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-medium">{update.title}</h3>
              <Badge tone="neutral">{humanise(update.kind)}</Badge>
            </div>
            <p className="whitespace-pre-line">{update.body}</p>
            <p className="text-xs text-muted-foreground">{formatDateTime(update.publishedAt)}</p>
            {update.photoId && (
              <div>
                <FileButton id={update.photoId} name={update.title} label="Download photo" />
              </div>
            )}
          </article>
        )}
      />
    </Panel>
  );
}

function Schedule({ overview }: { overview: FamilyOverview }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {overview.appointments && (
        <Panel title="Coming appointments">
          <List
            label="Coming appointments"
            rows={overview.appointments}
            empty="No appointments are booked"
            render={(row) => (
              <div>
                <p className="font-medium">{row.title}</p>
                <p className="text-muted-foreground">
                  {formatDay(row.date)} at {row.time}
                  {row.location ? ` · ${row.location}` : ''}
                </p>
              </div>
            )}
          />
        </Panel>
      )}
      {overview.consultations && overview.consultations.length > 0 && (
        <Panel title="Consultations you are invited to">
          <List
            label="Consultations you are invited to"
            rows={overview.consultations}
            empty="None"
            render={(row) => (
              <>
                <div>
                  <p className="font-medium">With {row.clinician}</p>
                  <p className="text-muted-foreground">
                    {formatDay(row.date)} at {row.time}. The facility will tell you how to join.
                  </p>
                </div>
                <State value={row.status} />
              </>
            )}
          />
        </Panel>
      )}
      {overview.activities && (
        <Panel title="Activities">
          <List
            label="Activities"
            rows={overview.activities}
            empty="No activities yet"
            render={(row) => (
              <>
                <div>
                  <p className="font-medium">{row.title}</p>
                  <p className="text-muted-foreground">
                    {formatDay(row.date)} at {row.startTime}
                  </p>
                </div>
                <State value={row.status} />
              </>
            )}
          />
        </Panel>
      )}
    </div>
  );
}

function Visits({ overview }: { overview: FamilyOverview }) {
  const [booking, setBooking] = useState(false);
  return (
    <Panel
      title="Your visits"
      action={<Button onClick={() => setBooking(true)}>Ask to visit</Button>}
    >
      <List
        label="Your visits"
        rows={overview.visits ?? []}
        empty="You have no coming visits"
        render={(visit) => (
          <>
            <div>
              <p className="font-medium">
                {formatDay(visit.date)}, {visit.startTime} to {visit.endTime}
              </p>
              <p className="text-muted-foreground">
                {[visit.passNumber && `Pass ${visit.passNumber}`, visit.note]
                  .filter(Boolean)
                  .join(' · ') || 'Waiting or confirmed as shown'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <State value={visit.status} />
              {(visit.status === 'REQUESTED' || visit.status === 'APPROVED') && (
                <ActionButton
                  label="Cancel visit"
                  name={formatDay(visit.date)}
                  path={`/family/visits/${visit.id}/cancellation`}
                  body={{ version: visit.version }}
                  message="Visit cancelled."
                />
              )}
            </div>
          </>
        )}
      />
      {booking && <VisitDialog overview={overview} onClose={() => setBooking(false)} />}
    </Panel>
  );
}

function Billing({ billing }: { billing: NonNullable<FamilyOverview['billing']> }) {
  return (
    <div className="grid gap-4">
      {!billing.onlinePayment && (
        <Alert>
          Online payment is not available. Pay the facility directly; receipts appear here once the
          payment is recorded.
        </Alert>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Invoices">
          <List
            label="Invoices"
            rows={billing.invoices}
            empty="No invoices yet"
            render={(invoice) => (
              <details className="w-full">
                <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    {invoice.number} · {invoice.currency} {invoice.total}
                  </span>
                  <span className="text-muted-foreground">
                    {Number(invoice.balance) > 0
                      ? `${invoice.balance} due ${formatDay(invoice.dueOn)}`
                      : 'Paid'}
                  </span>
                </summary>
                <ul className="mt-2 grid gap-1 text-muted-foreground">
                  {invoice.lines.map((line, index) => (
                    <li key={index} className="flex justify-between gap-3">
                      <span>{line.description}</span>
                      <span className="tabular-nums">{line.amount}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          />
        </Panel>
        <Panel title="Receipts">
          <List
            label="Receipts"
            rows={billing.receipts}
            empty="No payments recorded yet"
            render={(receipt) => (
              <>
                <div>
                  <p className="font-medium">{receipt.number}</p>
                  <p className="text-muted-foreground">
                    {formatDay(receipt.receivedOn)} · {humanise(receipt.method)}
                  </p>
                </div>
                <span className="tabular-nums">
                  {receipt.currency} {receipt.amount}
                </span>
              </>
            )}
          />
        </Panel>
      </div>
    </div>
  );
}

function Documents({ overview }: { overview: FamilyOverview }) {
  return (
    <Panel title="Shared documents">
      <List
        label="Shared documents"
        rows={overview.documents ?? []}
        empty="No documents have been shared"
        render={(document) => (
          <>
            <div>
              <p className="font-medium">{document.title}</p>
              <p className="text-muted-foreground">Shared {formatDateTime(document.sharedAt)}</p>
            </div>
            <FileButton id={document.id} name={document.fileName} label="Download" />
          </>
        )}
      />
    </Panel>
  );
}

function Consents({ overview }: { overview: FamilyOverview }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title="What is shared with you">
        <ul aria-label="Shared with you" className="flex flex-wrap gap-2">
          {overview.scopes.map((scope) => (
            <li key={scope}>
              <Badge tone="success">{humanise(scope)}</Badge>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-muted-foreground">
          The facility controls what is shared. Send a request to ask for a change.
        </p>
      </Panel>
      <Panel title="Recorded consents">
        <List
          label="Recorded consents"
          rows={overview.consents}
          empty="No consents are recorded"
          render={(consent) => (
            <>
              <span>
                {humanise(consent.type)}
                <span className="block text-muted-foreground">
                  from {formatDay(consent.effectiveOn)}
                </span>
              </span>
              <State value={consent.decision} />
            </>
          )}
        />
      </Panel>
    </div>
  );
}

export function FamilyResident({ id }: { id: string }) {
  const { href } = useUser();
  const overview = useQuery({
    queryKey: ['family', id],
    queryFn: ({ signal }) => getData<FamilyOverview>(`/family/residents/${id}`, signal),
  });
  return (
    <Loaded query={overview}>
      {(data) => {
        const tabs: Tab[] = [
          { key: 'updates', label: 'Updates', content: <Updates overview={data} /> },
          ...(data.appointments || data.activities
            ? [{ key: 'schedule', label: 'Schedule', content: <Schedule overview={data} /> }]
            : []),
          ...(data.visits
            ? [{ key: 'visits', label: 'Visits', content: <Visits overview={data} /> }]
            : []),
          ...(data.billing
            ? [{ key: 'billing', label: 'Billing', content: <Billing billing={data.billing} /> }]
            : []),
          ...(data.documents
            ? [{ key: 'documents', label: 'Documents', content: <Documents overview={data} /> }]
            : []),
          { key: 'consents', label: 'Sharing', content: <Consents overview={data} /> },
        ];
        return (
          <div className="grid gap-4">
            <PageTitle title={data.resident.name} description={data.facility} />
            <div className="flex flex-wrap gap-x-6">
              <PanelLink href={href('messages')}>Message the care team</PanelLink>
              <PanelLink href={href('requests')}>Send feedback or a request</PanelLink>
            </div>
            <Tabs label="What is shared" tabs={tabs} />
          </div>
        );
      }}
    </Loaded>
  );
}
