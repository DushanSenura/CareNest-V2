'use client';

import type { DocumentSummary, IncidentDetail, Named } from '@carenest/types';
import { Button, EmptyState } from '@carenest/ui';
import {
  completeActionSchema,
  INCIDENT_SEVERITIES,
  incidentActionSchema,
  incidentNoteSchema,
  incidentReviewSchema,
  reopenIncidentSchema,
  resolveIncidentSchema,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Plus } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { ResidentLink, State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { choices, Facts, formatDay } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

type Editing =
  | { kind: 'note' | 'review' | 'action' | 'resolve' | 'reopen' }
  | { kind: 'complete'; actionId: string; description: string };

function NoteDialog({ incident, onClose }: { incident: IncidentDetail; onClose: () => void }) {
  const { can } = useUser();
  const save = useSave();
  const residentId = incident.resident?.id;
  const attaches = !!residentId && can('documents.read');
  const documents = useQuery({
    queryKey: ['residents', residentId, 'documents'],
    enabled: attaches,
    queryFn: ({ signal }) =>
      getData<DocumentSummary[]>(`/residents/${residentId}/documents`, signal),
  });
  return (
    <EntityDialog
      title="Add to the timeline"
      description={
        attaches
          ? 'To attach a supporting document, first upload it to the resident’s documents.'
          : undefined
      }
      submitLabel="Add note"
      schema={incidentNoteSchema}
      fields={[
        { name: 'note', label: 'Note', type: 'textarea' },
        ...(attaches
          ? [
              {
                name: 'documentId',
                label: 'Supporting document',
                type: 'select' as const,
                placeholder: 'No document',
                options: (documents.data ?? [])
                  .filter((document) => !document.archivedAt && !document.replaced)
                  .map((document) => ({ value: document.id, label: document.title })),
              },
            ]
          : []),
      ]}
      defaults={{ note: '', documentId: null }}
      onSubmit={(body) => save('POST', `/incidents/${incident.id}/notes`, body, 'Note added.')}
      onClose={onClose}
    />
  );
}

function ActionDialog({ incident, onClose }: { incident: IncidentDetail; onClose: () => void }) {
  const save = useSave();
  const assignees = useQuery({
    queryKey: ['incidents', incident.id, 'assignees'],
    queryFn: ({ signal }) => getData<Named[]>(`/incidents/${incident.id}/assignees`, signal),
  });
  return (
    <EntityDialog
      title="Add follow-up action"
      submitLabel="Save action"
      schema={incidentActionSchema}
      fields={[
        { name: 'description', label: 'What needs doing', type: 'textarea' },
        {
          name: 'assigneeId',
          label: 'Assigned to',
          type: 'select',
          placeholder: 'Nobody in particular',
          options: (assignees.data ?? []).map((user) => ({ value: user.id, label: user.name })),
        },
        { name: 'dueOn', label: 'Due', type: 'date' },
      ]}
      defaults={{ description: '', assigneeId: null, dueOn: '' }}
      onSubmit={(body) => save('POST', `/incidents/${incident.id}/actions`, body, 'Action saved.')}
      onClose={onClose}
    />
  );
}

function Incident({ incident }: { incident: IncidentDetail }) {
  const { user, can } = useUser();
  const save = useSave();
  const [editing, setEditing] = useState<Editing | null>(null);
  const close = () => setEditing(null);
  const open = incident.status !== 'RESOLVED';
  const reviews = can('incidents.review');
  const base = `/incidents/${incident.id}`;
  const { version } = incident;
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle
            title={incident.reference}
            description={`${humanise(incident.category)} · ${incident.facility.name}`}
          />
          <State value={incident.severity} />
          <State value={incident.status} />
        </div>
        <div className="flex flex-wrap gap-2">
          {open && (can('incidents.create') || reviews) && (
            <Button variant="secondary" onClick={() => setEditing({ kind: 'note' })}>
              Add note
            </Button>
          )}
          {open && reviews && (
            <Button variant="secondary" onClick={() => setEditing({ kind: 'review' })}>
              {incident.status === 'REPORTED' ? 'Start review' : 'Update review'}
            </Button>
          )}
          {incident.status === 'UNDER_REVIEW' && reviews && (
            <Button onClick={() => setEditing({ kind: 'resolve' })}>Resolve</Button>
          )}
          {!open && reviews && (
            <Button variant="secondary" onClick={() => setEditing({ kind: 'reopen' })}>
              Reopen
            </Button>
          )}
        </div>
      </div>
      <Panel title="Report">
        {incident.resident && (
          <p className="mb-3 text-sm">
            <ResidentLink resident={incident.resident} />
          </p>
        )}
        <Facts
          items={[
            ['When', formatDateTime(incident.occurredAt)],
            ['Where', incident.location],
            ['Reported', `${incident.reportedBy}, ${formatDateTime(incident.reportedAt)}`],
            ['What happened', incident.description],
            ['Done immediately', incident.immediateAction],
            ...(incident.resolution
              ? [['Resolution', incident.resolution] as [string, string]]
              : []),
          ]}
        />
      </Panel>
      <Panel
        title="Follow-up actions"
        action={
          open &&
          reviews && (
            <Button size="sm" onClick={() => setEditing({ kind: 'action' })}>
              <Plus aria-hidden />
              Add action
            </Button>
          )
        }
      >
        {incident.actions.length === 0 ? (
          <EmptyState title="No follow-up actions" />
        ) : (
          <ul aria-label="Follow-up actions" className="divide-y text-sm">
            {incident.actions.map((action) => (
              <li
                key={action.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3"
              >
                <div className="min-w-0">
                  <p className="font-medium">{action.description}</p>
                  <p className="text-muted-foreground">
                    {action.assignee?.name ?? 'Not assigned'}
                    {action.dueOn && ` · due ${formatDay(action.dueOn)}`}
                  </p>
                  {action.completed && (
                    <p>
                      Done by {action.completed.by}: {action.completed.outcome}
                    </p>
                  )}
                </div>
                {open && !action.completed && (reviews || action.assignee?.id === user.id) && (
                  <Button
                    size="sm"
                    aria-label={`Complete: ${action.description}`}
                    onClick={() =>
                      setEditing({
                        kind: 'complete',
                        actionId: action.id,
                        description: action.description,
                      })
                    }
                  >
                    Complete
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Timeline">
        <ol aria-label="Incident timeline" className="divide-y text-sm">
          {incident.events.map((event) => (
            <li key={event.id} className="py-2">
              <p className="font-medium">{humanise(event.kind)}</p>
              {event.note && <p className="whitespace-pre-line">{event.note}</p>}
              {event.document && (
                <a
                  className="inline-flex min-h-11 items-center font-medium text-primary underline"
                  href={`/api/v1/documents/${event.document.id}/download`}
                  download
                >
                  Download {event.document.title}
                </a>
              )}
              <p className="text-muted-foreground">
                {event.by} · {formatDateTime(event.at)}
              </p>
            </li>
          ))}
        </ol>
      </Panel>

      {editing?.kind === 'note' && <NoteDialog incident={incident} onClose={close} />}
      {editing?.kind === 'action' && <ActionDialog incident={incident} onClose={close} />}
      {editing?.kind === 'review' && (
        <EntityDialog
          title="Supervisor review"
          description="Someone other than the reporter reviews an incident."
          submitLabel="Save review"
          schema={incidentReviewSchema}
          fields={[
            {
              name: 'severity',
              label: 'Severity',
              type: 'select',
              options: choices(INCIDENT_SEVERITIES),
            },
            { name: 'note', label: 'Review note', type: 'textarea' },
          ]}
          defaults={{ severity: incident.severity, note: '', version }}
          onSubmit={(body) => save('POST', `${base}/review`, body, 'Review saved.')}
          onClose={close}
        />
      )}
      {editing?.kind === 'complete' && (
        <EntityDialog
          title="Complete action"
          description={editing.description}
          submitLabel="Mark complete"
          schema={completeActionSchema}
          fields={[{ name: 'outcome', label: 'What was done', type: 'textarea' }]}
          defaults={{ outcome: '' }}
          onSubmit={(body) =>
            save(
              'POST',
              `/incidents/actions/${editing.actionId}/completion`,
              body,
              'Action completed.',
            )
          }
          onClose={close}
        />
      )}
      {editing?.kind === 'resolve' && (
        <EntityDialog
          title="Resolve incident"
          description="Every follow-up action must be complete."
          submitLabel="Resolve incident"
          schema={resolveIncidentSchema}
          fields={[{ name: 'resolution', label: 'Resolution', type: 'textarea' }]}
          defaults={{ resolution: '', version }}
          onSubmit={(body) => save('POST', `${base}/resolution`, body, 'Incident resolved.')}
          onClose={close}
        />
      )}
      {editing?.kind === 'reopen' && (
        <EntityDialog
          title="Reopen incident"
          submitLabel="Reopen"
          schema={reopenIncidentSchema}
          fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
          defaults={{ reason: '', version }}
          onSubmit={(body) => save('POST', `${base}/reopening`, body, 'Incident reopened.')}
          onClose={close}
        />
      )}
    </>
  );
}

function IncidentView() {
  const { id } = useParams<{ id: string }>();
  const { href } = useUser();
  const incident = useQuery({
    queryKey: ['incidents', id],
    queryFn: ({ signal }) => getData<IncidentDetail>(`/incidents/${id}`, signal),
  });
  return (
    <div className="grid gap-4">
      <Link
        href={href('incidents')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All incidents
      </Link>
      <Loaded query={incident}>{(data) => <Incident incident={data} />}</Loaded>
    </div>
  );
}

export default function IncidentPage() {
  return (
    <RequireAccess anyOf={['incidents.read']}>
      <IncidentView />
    </RequireAccess>
  );
}
