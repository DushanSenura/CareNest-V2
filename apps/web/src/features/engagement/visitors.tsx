'use client';

import type { VisitEntry, VisitOptions, VisitorEntry } from '@carenest/types';
import { Badge, Button, Dialog, DialogContent } from '@carenest/ui';
import {
  closeVisitSchema,
  createVisitSchema,
  decideVisitSchema,
  liftRestrictionSchema,
  VISIT_STATUSES,
  visitorRestrictionSchema,
  updateVisitorSchema,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Facts, choices, FilterSelect, formatDay, today } from '@/features/residents/shared';
import { useOwnFacility } from '@/features/schedule/shared';
import { getData } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

export function useVisitOptions(enabled = true) {
  return useQuery({
    queryKey: ['visits', 'options'],
    enabled,
    queryFn: ({ signal }) => getData<VisitOptions>('/visits/options', signal),
  });
}

function BookDialog({
  walkIn,
  visitor,
  onClose,
}: {
  walkIn: boolean;
  /** A returning visitor. */
  visitor?: { id: string; name: string };
  onClose: () => void;
}) {
  const save = useSave();
  const options = useVisitOptions();
  const own = useOwnFacility();
  if (!options.data) return null;
  const { facilities, residents } = options.data;
  const place = facilities.find((f) => f.id === own) ?? facilities[0];
  const now = new Date().toTimeString().slice(0, 5);
  const later = `${String(Math.min(23, Number(now.slice(0, 2)) + 1)).padStart(2, '0')}:${now.slice(3)}`;
  const toBody = (values: Record<string, unknown>) => ({
    ...values,
    visitorId: visitor?.id ?? null,
    visitorName: visitor ? null : values.visitorName,
    walkIn,
  });
  return (
    <EntityDialog
      title={walkIn ? 'Register a walk-in visitor' : 'Book a visit'}
      description={
        place?.visitingFrom
          ? `Visiting hours at ${place.name}: ${place.visitingFrom} to ${place.visitingTo}.`
          : undefined
      }
      submitLabel={walkIn ? 'Check in visitor' : 'Save booking'}
      schema={formSchema(
        {
          facilityId: z.string().nullable(),
          residentId: z.string().nullable(),
          visitorName: z.string(),
          visitorPhone: z.string(),
          relationship: z.string(),
          purpose: z.string(),
          visitDate: z.string(),
          startTime: z.string(),
          endTime: z.string(),
          partySize: z.number().nullable(),
          hoursOverride: z.string(),
        },
        createVisitSchema,
        toBody,
      )}
      fields={[
        {
          name: 'facilityId',
          label: 'Facility',
          type: 'select',
          placeholder: 'Choose a facility',
          options: facilities.map((f) => ({ value: f.id, label: f.name })),
          resets: ['residentId'],
        },
        {
          name: 'residentId',
          label: 'Visiting',
          type: 'select',
          placeholder: 'Choose a resident',
          options: (values) =>
            residents
              .filter((r) => r.facilityId === values.facilityId)
              .map((r) => ({ value: r.id, label: r.name })),
        },
        ...(visitor
          ? []
          : [
              { name: 'visitorName', label: 'Visitor’s name' },
              { name: 'visitorPhone', label: 'Visitor’s phone (optional)', type: 'tel' as const },
            ]),
        { name: 'relationship', label: 'Relationship to the resident' },
        { name: 'purpose', label: 'Purpose of the visit' },
        ...(walkIn ? [] : [{ name: 'visitDate', label: 'Date', type: 'date' as const }]),
        { name: 'startTime', label: 'From', type: 'time' },
        { name: 'endTime', label: 'Until', type: 'time' },
        { name: 'partySize', label: 'People in the party', type: 'number' },
        { name: 'hoursOverride', label: 'Reason, if outside visiting hours' },
      ]}
      defaults={{
        facilityId: place?.id ?? null,
        residentId: null,
        visitorName: '',
        visitorPhone: '',
        relationship: '',
        purpose: '',
        visitDate: place?.today ?? today(),
        startTime: walkIn ? now : '10:00',
        endTime: walkIn ? later : '11:00',
        partySize: 1,
        hoursOverride: '',
      }}
      onSubmit={(values) =>
        save(
          'POST',
          '/visits',
          toBody(values as Record<string, unknown>),
          walkIn ? 'Visitor checked in.' : 'Visit booked.',
        )
      }
      onClose={onClose}
    />
  );
}

function Pass({ visit, onClose }: { visit: VisitEntry; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title="Visitor pass">
        <div className="grid gap-4">
          <div className="grid gap-3 rounded-lg border p-4">
            <p className="text-2xl font-semibold">{visit.passNumber}</p>
            <Facts
              items={[
                ['Visitor', visit.visitor.name],
                ['People', visit.partySize],
                ['Visiting', visit.resident.name],
                ['Facility', visit.facility.name],
                ['Date', formatDay(visit.visitDate)],
                ['Time', `${visit.startTime} to ${visit.endTime}`],
              ]}
            />
          </div>
          <div className="flex justify-end gap-2 print:hidden">
            <Button variant="secondary" onClick={onClose}>
              Close pass
            </Button>
            <Button onClick={() => window.print()}>Print</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type Open =
  | { kind: 'book' | 'walk-in' }
  | { kind: 'refuse' | 'pass'; visit: VisitEntry }
  | { kind: 'close'; visit: VisitEntry; status: 'CANCELLED' | 'NO_SHOW' };

export function Visits() {
  const { can, href } = useUser();
  const save = useSave();
  const desk = can('visitors.manage');
  const [when, setWhen] = useState('today');
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  return (
    <>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Link
          href={href('visitor-reports')}
          className="inline-flex min-h-11 items-center font-medium text-primary underline"
        >
          Visitor report
        </Link>
        {desk && (
          <Button variant="secondary" onClick={() => setOpen({ kind: 'walk-in' })}>
            Walk-in visitor
          </Button>
        )}
      </div>
      <ResourceList<VisitEntry>
        title="Visits"
        path="visits"
        searchLabel="Search by visitor, resident or pass"
        filters={{ when, status }}
        filterControls={
          <div className="flex flex-wrap gap-2">
            <FilterSelect
              label="When"
              value={when}
              onChange={setWhen}
              all="All dates"
              options={[
                { value: 'today', label: 'Today' },
                { value: 'upcoming', label: 'Later' },
                { value: 'past', label: 'Past' },
              ]}
            />
            <FilterSelect
              label="Status"
              value={status}
              onChange={setStatus}
              all="Any status"
              options={choices(VISIT_STATUSES)}
            />
          </div>
        }
        create={
          desk ? { label: 'Book visit', onClick: () => setOpen({ kind: 'book' }) } : undefined
        }
        renderItem={(visit) => {
          const name = `${visit.visitor.name}, ${formatDay(visit.visitDate)} ${visit.startTime}`;
          const path = `/visits/${visit.id}`;
          const body = { version: visit.version };
          const button = (label: string, next: Open) => (
            <Button
              variant="secondary"
              aria-label={`${label}: ${name}`}
              onClick={() => setOpen(next)}
            >
              {label}
            </Button>
          );
          return (
            <div className="grid w-full gap-2 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium">
                    {visit.visitor.name}
                    {visit.partySize > 1 && ` and ${visit.partySize - 1} more`}
                  </p>
                  <p className="text-muted-foreground">
                    Visiting {visit.resident.name} · {formatDay(visit.visitDate)} {visit.startTime}{' '}
                    to {visit.endTime} · {visit.facility.name}
                  </p>
                  <p className="text-muted-foreground">
                    {visit.relationship && `${visit.relationship} · `}
                    {visit.purpose}
                    {visit.passNumber && ` · pass ${visit.passNumber}`}
                    {visit.visitor.phone && ` · ${visit.visitor.phone}`}
                  </p>
                  {visit.hoursOverride && <p>Outside visiting hours: {visit.hoursOverride}</p>}
                  {visit.decisionNote && <p>Note: {visit.decisionNote}</p>}
                  {visit.checkedInAt && (
                    <p className="text-muted-foreground">
                      In {formatDateTime(visit.checkedInAt)}
                      {visit.checkedOutAt && ` · out ${formatDateTime(visit.checkedOutAt)}`}
                    </p>
                  )}
                </div>
                <span className="flex flex-wrap gap-2">
                  {visit.restricted && <Badge tone="danger">Restriction</Badge>}
                  <State value={visit.status} />
                </span>
              </div>
              {desk && (
                <div className="flex flex-wrap gap-2">
                  {visit.status === 'REQUESTED' && (
                    <>
                      <ActionButton
                        label="Approve"
                        name={name}
                        path={`${path}/decision`}
                        body={{ ...body, decision: 'APPROVED' }}
                        message="Visit approved."
                      />
                      {button('Refuse', { kind: 'refuse', visit })}
                    </>
                  )}
                  {visit.status === 'APPROVED' && (
                    <>
                      <ActionButton
                        label="Check in"
                        name={name}
                        path={`${path}/check-in`}
                        body={body}
                        message="Visitor checked in."
                      />
                      {button('No-show', { kind: 'close', visit, status: 'NO_SHOW' })}
                    </>
                  )}
                  {visit.status === 'CHECKED_IN' && (
                    <ActionButton
                      label="Check out"
                      name={name}
                      path={`${path}/check-out`}
                      body={body}
                      message="Visitor checked out."
                    />
                  )}
                  {(visit.status === 'REQUESTED' || visit.status === 'APPROVED') &&
                    button('Cancel visit', { kind: 'close', visit, status: 'CANCELLED' })}
                  {visit.passNumber &&
                    (visit.status === 'APPROVED' || visit.status === 'CHECKED_IN') &&
                    button('Show pass', { kind: 'pass', visit })}
                </div>
              )}
            </div>
          );
        }}
      />
      {(open?.kind === 'book' || open?.kind === 'walk-in') && (
        <BookDialog walkIn={open.kind === 'walk-in'} onClose={close} />
      )}
      {open?.kind === 'pass' && <Pass visit={open.visit} onClose={close} />}
      {open?.kind === 'refuse' && (
        <EntityDialog
          title="Refuse visit"
          description={open.visit.visitor.name}
          submitLabel="Refuse request"
          schema={decideVisitSchema}
          fields={[{ name: 'note', label: 'Reason', type: 'textarea' }]}
          defaults={{ decision: 'REJECTED', note: '', version: open.visit.version }}
          onSubmit={(body) =>
            save('POST', `/visits/${open.visit.id}/decision`, body, 'Visit refused.')
          }
          onClose={close}
        />
      )}
      {open?.kind === 'close' && (
        <EntityDialog
          title={open.status === 'NO_SHOW' ? 'Record a no-show' : 'Cancel visit'}
          description={open.visit.visitor.name}
          submitLabel="Confirm"
          schema={closeVisitSchema}
          fields={[{ name: 'note', label: 'Note', type: 'textarea' }]}
          defaults={{ status: open.status, note: '', version: open.visit.version }}
          onSubmit={(body) =>
            save('POST', `/visits/${open.visit.id}/closure`, body, 'Visit updated.')
          }
          onClose={close}
        />
      )}
    </>
  );
}

export function Visitors() {
  const { can } = useUser();
  const save = useSave();
  const desk = can('visitors.manage');
  const restricts = desk || can('residents.update') || can('care_plans.review');
  const lifts = can('residents.update') || can('care_plans.review');
  const options = useVisitOptions(restricts);
  const [open, setOpen] = useState<
    | { kind: 'restrict' | 'book' | 'edit'; visitor: VisitorEntry }
    | { kind: 'lift'; id: string }
    | null
  >(null);
  const close = () => setOpen(null);
  return (
    <>
      <ResourceList<VisitorEntry>
        title="Visitors"
        path="visitors"
        searchLabel="Search by name"
        renderItem={(visitor) => (
          <div className="grid w-full gap-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-medium">{visitor.name}</p>
                <p className="text-muted-foreground">
                  {visitor.phone ?? 'No phone recorded'} · {visitor.visits}{' '}
                  {visitor.visits === 1 ? 'visit' : 'visits'}
                </p>
                <p className="text-muted-foreground">
                  {visitor.consentOn
                    ? `Agreed to contact details being kept on ${formatDay(visitor.consentOn)}`
                    : 'Consent to keep contact details is not recorded'}
                  {visitor.consentNote && ` · ${visitor.consentNote}`}
                </p>
              </div>
              <span className="flex flex-wrap gap-2">
                {desk && (
                  <Button
                    variant="secondary"
                    aria-label={`Edit profile: ${visitor.name}`}
                    onClick={() => setOpen({ kind: 'edit', visitor })}
                  >
                    Edit
                  </Button>
                )}
                {desk && (
                  <Button
                    variant="secondary"
                    aria-label={`Book a visit: ${visitor.name}`}
                    onClick={() => setOpen({ kind: 'book', visitor })}
                  >
                    Book a visit
                  </Button>
                )}
                {restricts && (
                  <Button
                    variant="secondary"
                    aria-label={`Restrict: ${visitor.name}`}
                    onClick={() => setOpen({ kind: 'restrict', visitor })}
                  >
                    Restrict
                  </Button>
                )}
              </span>
            </div>
            {visitor.restrictions.length > 0 && (
              <ul aria-label={`Restrictions for ${visitor.name}`} className="grid gap-2">
                {visitor.restrictions.map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2"
                  >
                    <span>
                      {row.resident ? `Visits to ${row.resident.name}` : 'All visits'}: {row.reason}
                      <span className="text-muted-foreground"> · {row.by}</span>
                    </span>
                    {row.lifted ? (
                      <Badge>Lifted</Badge>
                    ) : (
                      <span className="flex items-center gap-2">
                        <Badge tone="danger">In force</Badge>
                        {lifts && (
                          <Button
                            variant="secondary"
                            onClick={() => setOpen({ kind: 'lift', id: row.id })}
                          >
                            Lift
                          </Button>
                        )}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      />
      {open?.kind === 'book' && (
        <BookDialog walkIn={false} visitor={open.visitor} onClose={close} />
      )}
      {open?.kind === 'edit' && (
        <EntityDialog
          title="Visitor profile"
          description="Without consent, the phone number is removed."
          submitLabel="Save profile"
          schema={formSchema(
            {
              name: z.string(),
              phone: z.string(),
              contactConsent: z.boolean(),
              consentNote: z.string(),
            },
            updateVisitorSchema,
          )}
          fields={[
            { name: 'name', label: 'Name' },
            {
              name: 'contactConsent',
              label: 'Agrees to contact details being kept',
              type: 'boolean',
              options: [
                { value: 'true', label: 'Yes' },
                { value: 'false', label: 'No' },
              ],
            },
            {
              name: 'phone',
              label: 'Phone',
              type: 'tel',
              hidden: (v) => v.contactConsent !== true,
            },
            { name: 'consentNote', label: 'Consent and privacy note', type: 'textarea' },
          ]}
          defaults={{
            name: open.visitor.name,
            phone: open.visitor.phone ?? '',
            contactConsent: open.visitor.consentOn !== null,
            consentNote: open.visitor.consentNote ?? '',
          }}
          onSubmit={(body) =>
            save('PUT', `/visitors/${open.visitor.id}`, body, 'Visitor profile saved.')
          }
          onClose={close}
        />
      )}
      {open?.kind === 'restrict' && options.data && (
        <EntityDialog
          title="Restrict visits"
          description={`${open.visitor.name}. Booked visits it covers are cancelled.`}
          submitLabel="Add restriction"
          schema={formSchema(
            { residentId: z.string().nullable(), reason: z.string() },
            visitorRestrictionSchema,
          )}
          fields={[
            {
              name: 'residentId',
              label: 'Covers',
              type: 'select',
              placeholder: 'Visits to anyone',
              options: options.data.residents.map((r) => ({
                value: r.id,
                label: `Visits to ${r.name}`,
              })),
            },
            { name: 'reason', label: 'Reason', type: 'textarea' },
          ]}
          defaults={{ residentId: null, reason: '' }}
          onSubmit={(body) =>
            save('POST', `/visitors/${open.visitor.id}/restrictions`, body, 'Restriction added.')
          }
          onClose={close}
        />
      )}
      {open?.kind === 'lift' && (
        <EntityDialog
          title="Lift restriction"
          submitLabel="Confirm lift"
          schema={liftRestrictionSchema}
          fields={[{ name: 'note', label: 'Reason', type: 'textarea' }]}
          defaults={{ note: '' }}
          onSubmit={(body) =>
            save('POST', `/visitors/restrictions/${open.id}/lift`, body, 'Restriction lifted.')
          }
          onClose={close}
        />
      )}
    </>
  );
}
