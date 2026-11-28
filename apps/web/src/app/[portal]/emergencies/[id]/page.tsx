'use client';

import type { EmergencyDetail } from '@carenest/types';
import { Alert, Button, EmptyState } from '@carenest/ui';
import {
  assignResponderSchema,
  emergencyNoteSchema,
  emergencyReviewSchema,
  emergencyStatusSchema,
  escalateEmergencySchema,
} from '@carenest/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Check } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { ResidentLink, State } from '@/features/clinical/shared';
import { alertTitle, NOT_DISPATCH } from '@/features/incidents/emergencies';
import { useSafetyOptions } from '@/features/incidents/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { Facts } from '@/features/residents/shared';
import { errorMessage, getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

const OPEN = ['ACTIVE', 'ACKNOWLEDGED', 'RESPONDING'];
type Editing =
  'RESPONDING' | 'RESOLVED' | 'FALSE_ALARM' | 'escalate' | 'assign' | 'note' | 'review';

function AssignDialog({ alert, onClose }: { alert: EmergencyDetail; onClose: () => void }) {
  const save = useSave();
  const options = useSafetyOptions();
  if (!options.data) return null;
  const assigned = new Set(alert.responders.map((responder) => responder.user.id));
  return (
    <EntityDialog
      title="Add to the response team"
      description="They are listed on the alert. No message is sent to them."
      submitLabel="Assign"
      schema={assignResponderSchema}
      fields={[
        {
          name: 'userId',
          label: 'Colleague',
          type: 'select',
          placeholder: 'Choose a colleague',
          options: options.data.staff
            .filter(
              (person) =>
                !assigned.has(person.id) &&
                (person.facilityId === null || person.facilityId === alert.facility.id),
            )
            .map((person) => ({ value: person.id, label: person.name })),
        },
      ]}
      defaults={{ userId: null }}
      onSubmit={(body) =>
        save('POST', `/emergencies/${alert.id}/responders`, body, 'Responder assigned.')
      }
      onClose={onClose}
    />
  );
}

function Emergency({ alert }: { alert: EmergencyDetail }) {
  const { can } = useUser();
  const save = useSave();
  const [editing, setEditing] = useState<Editing | null>(null);
  const close = () => setEditing(null);
  const open = OPEN.includes(alert.status);
  const manages = can('emergencies.manage');
  const raised = alert.raisedByMe;
  const attending = alert.acknowledgedByMe;
  const base = `/emergencies/${alert.id}`;
  const { version } = alert;
  const acknowledge = useMutation({
    mutationFn: () => save('POST', `${base}/acknowledgement`, undefined, 'Alert acknowledged.'),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const action = (label: string, target: Editing) => (
    <Button variant="secondary" onClick={() => setEditing(target)}>
      {label}
    </Button>
  );
  const status = editing === 'RESPONDING' || editing === 'RESOLVED' || editing === 'FALSE_ALARM';
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <PageTitle title={alertTitle(alert)} description={alert.facility.name} />
        <State value={alert.status} />
      </div>
      {open && <Alert tone="danger">{NOT_DISPATCH}</Alert>}
      <div className="flex flex-wrap gap-2">
        {open && can('emergencies.respond') && !attending && !raised && (
          <Button loading={acknowledge.isPending} onClick={() => acknowledge.mutate()}>
            <Check aria-hidden />
            Acknowledge
          </Button>
        )}
        {open &&
          alert.status === 'ACKNOWLEDGED' &&
          (manages || attending) &&
          action('Mark as responding', 'RESPONDING')}
        {open &&
          alert.status !== 'ACTIVE' &&
          (manages || attending) &&
          action('Resolve', 'RESOLVED')}
        {open && (manages || raised) && action('Escalate', 'escalate')}
        {open && manages && action('Assign responder', 'assign')}
        {open && action('Add note', 'note')}
        {open && (manages || raised || attending) && action('False alarm', 'FALSE_ALARM')}
        {!open && manages && !alert.review && action('Write review', 'review')}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Alert">
          {alert.resident && (
            <p className="mb-3 text-sm">
              <ResidentLink resident={alert.resident} />
            </p>
          )}
          <Facts
            items={[
              ['Category', humanise(alert.category)],
              ['Location', [alert.location, alert.branch?.name].filter(Boolean).join(' · ')],
              ['Raised', `${alert.raisedBy}, ${formatDateTime(alert.raisedAt)}`],
              ['Escalation level', String(alert.level)],
              ['Details', alert.details],
              ...(alert.outcome ? [['Outcome', alert.outcome] as [string, string]] : []),
            ]}
          />
          {alert.incident && can('incidents.read') && (
            <IncidentLink id={alert.incident.id} reference={alert.incident.reference} />
          )}
        </Panel>
        <Panel title="Instructions and contacts">
          <div className="grid gap-3 text-sm">
            <p className="whitespace-pre-line">
              {alert.instructions ?? 'No instructions have been written for this category.'}
            </p>
            {alert.contacts.length > 0 && (
              <ul aria-label="Emergency contacts" className="grid gap-2 border-t pt-3">
                {alert.contacts.map((contact) => (
                  <li key={`${contact.name}:${contact.phone}`}>
                    <span className="font-medium">{contact.name}</span> · {contact.relationship}
                    {contact.phone && (
                      <>
                        {' '}
                        ·{' '}
                        <a
                          className="inline-flex min-h-11 items-center font-medium text-primary underline"
                          href={`tel:${contact.phone}`}
                        >
                          {contact.phone}
                        </a>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Panel>
        <Panel title="Response team">
          {alert.responders.length === 0 ? (
            <EmptyState title="Nobody has responded yet" />
          ) : (
            <ul aria-label="Response team" className="divide-y text-sm">
              {alert.responders.map((responder) => (
                <li key={responder.user.id} className="py-2">
                  <span className="font-medium">{responder.user.name}</span> ·{' '}
                  {responder.acknowledgedAt
                    ? `acknowledged ${formatDateTime(responder.acknowledgedAt)}`
                    : 'assigned, not yet acknowledged'}
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Event history">
          <ol aria-label="Event history" className="divide-y text-sm">
            {alert.events.map((event) => (
              <li key={event.id} className="py-2">
                <p className="font-medium">{humanise(event.kind)}</p>
                {event.note && <p className="whitespace-pre-line">{event.note}</p>}
                <p className="text-muted-foreground">
                  {event.by} · {formatDateTime(event.at)}
                </p>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
      {alert.review && (
        <Panel title="Post-incident review">
          <p className="text-sm whitespace-pre-line">{alert.review.text}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            {alert.review.by} · {formatDateTime(alert.review.at)}
          </p>
        </Panel>
      )}

      {status && (
        <EntityDialog
          title={
            editing === 'RESPONDING'
              ? 'Mark as responding'
              : editing === 'RESOLVED'
                ? 'Resolve alert'
                : 'Close as false alarm'
          }
          submitLabel="Confirm"
          schema={emergencyStatusSchema}
          fields={[
            {
              name: 'note',
              label: editing === 'RESPONDING' ? 'Note (optional)' : 'Outcome',
              type: 'textarea',
            },
          ]}
          defaults={{ status: editing, note: '', version }}
          onSubmit={(body) => save('POST', `${base}/status`, body, 'Alert updated.')}
          onClose={close}
        />
      )}
      {editing === 'escalate' && (
        <EntityDialog
          title="Escalate alert"
          description="Raises the level shown to everyone. No message is sent outside CareNest."
          submitLabel="Escalate"
          schema={escalateEmergencySchema}
          fields={[{ name: 'note', label: 'Why, and what is needed?', type: 'textarea' }]}
          defaults={{ note: '', version }}
          onSubmit={(body) => save('POST', `${base}/escalation`, body, 'Alert escalated.')}
          onClose={close}
        />
      )}
      {editing === 'assign' && <AssignDialog alert={alert} onClose={close} />}
      {editing === 'note' && (
        <EntityDialog
          title="Add note"
          submitLabel="Add note"
          schema={emergencyNoteSchema}
          fields={[{ name: 'note', label: 'Note', type: 'textarea' }]}
          defaults={{ note: '' }}
          onSubmit={(body) => save('POST', `${base}/notes`, body, 'Note added.')}
          onClose={close}
        />
      )}
      {editing === 'review' && (
        <EntityDialog
          title="Post-incident review"
          description="Written once."
          submitLabel="Save review"
          schema={emergencyReviewSchema}
          fields={[
            { name: 'review', label: 'What happened and what to improve', type: 'textarea' },
          ]}
          defaults={{ review: '', version }}
          onSubmit={(body) => save('POST', `${base}/review`, body, 'Review saved.')}
          onClose={close}
        />
      )}
    </>
  );
}

function IncidentLink({ id, reference }: { id: string; reference: string }) {
  const { href } = useUser();
  return (
    <Link
      href={`${href('incidents')}/${id}`}
      className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary underline"
    >
      Incident {reference}
    </Link>
  );
}

function EmergencyView() {
  const { id } = useParams<{ id: string }>();
  const { href } = useUser();
  const alert = useQuery({
    queryKey: ['emergencies', id],
    queryFn: ({ signal }) => getData<EmergencyDetail>(`/emergencies/${id}`, signal),
    // Colleagues act on the same alert.
    refetchInterval: 15_000,
  });
  return (
    <div className="grid gap-4">
      <Link
        href={href('emergencies')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All emergency alerts
      </Link>
      <Loaded query={alert}>{(data) => <Emergency alert={data} />}</Loaded>
    </div>
  );
}

export default function EmergencyPage() {
  return (
    <RequireAccess anyOf={['emergencies.raise']}>
      <EmergencyView />
    </RequireAccess>
  );
}
