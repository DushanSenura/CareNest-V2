'use client';

import type { EscalationEntry } from '@carenest/types';
import { Button } from '@carenest/ui';
import {
  acknowledgeEscalationSchema,
  createEscalationSchema,
  ESCALATION_SOURCES,
  ESCALATION_STATUSES,
  resolveEscalationSchema,
  URGENCIES,
} from '@carenest/validation';
import { useState } from 'react';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { choices, FilterSelect } from '@/features/residents/shared';
import { formatDateTime, humanise } from '@/lib/format';
import { type ResidentRef, ResidentLink, State, useResidentField } from './shared';

export function EscalationDialog({
  residentId,
  source = 'OTHER',
  summary = '',
  onClose,
}: {
  residentId?: string;
  source?: (typeof ESCALATION_SOURCES)[number];
  summary?: string;
  onClose: () => void;
}) {
  const save = useSave();
  const resident = useResidentField(residentId, true);
  if (!resident.ready) return null;
  return (
    <EntityDialog
      title="Escalate to a doctor"
      description="Recorded in CareNest for a doctor to acknowledge. No message is sent: if it is urgent, also call."
      submitLabel="Raise escalation"
      schema={createEscalationSchema}
      fields={[
        ...resident.field,
        { name: 'urgency', label: 'Urgency', type: 'select', options: choices(URGENCIES) },
        { name: 'source', label: 'About', type: 'select', options: choices(ESCALATION_SOURCES) },
        { name: 'summary', label: 'What is the concern?', type: 'textarea' },
      ]}
      defaults={{ ...resident.defaults, urgency: 'URGENT', source, summary }}
      onSubmit={(body) => save('POST', '/clinical/escalations', body, 'Escalation raised.')}
      onClose={onClose}
    />
  );
}

export function EscalationsList({
  resident,
  headingLevel,
}: {
  resident?: ResidentRef;
  headingLevel?: 'h1' | 'h2';
}) {
  const { can } = useUser();
  const save = useSave();
  const [status, setStatus] = useState('');
  const [dialog, setDialog] = useState<
    { kind: 'new' } | { kind: 'acknowledge' | 'resolve'; entry: EscalationEntry } | null
  >(null);
  const close = () => setDialog(null);
  return (
    <>
      <ResourceList<EscalationEntry>
        title="Escalations"
        headingLevel={headingLevel}
        path="clinical/escalations"
        searchLabel="Search escalations"
        filters={{ status, residentId: resident?.id }}
        filterControls={
          <FilterSelect
            label="Status"
            value={status}
            onChange={setStatus}
            all="Any status"
            options={choices(ESCALATION_STATUSES)}
          />
        }
        create={
          can('clinical_escalations.create') && resident?.open !== false
            ? { label: 'New escalation', onClick: () => setDialog({ kind: 'new' }) }
            : undefined
        }
        renderItem={(item) => (
          <article className="grid w-full gap-1.5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p>
                <ResidentLink resident={item.resident} /> · {humanise(item.source)}
              </p>
              <span className="flex gap-2">
                <State value={item.urgency} />
                <State value={item.status} />
              </span>
            </div>
            <p className="whitespace-pre-line">{item.summary}</p>
            <p className="text-muted-foreground">
              Raised by {item.raisedBy} · {formatDateTime(item.raisedAt)}
            </p>
            {item.acknowledged && (
              <p>
                {item.acknowledged.by} acknowledged: {item.acknowledged.response}
              </p>
            )}
            {item.resolved && (
              <p>
                {item.resolved.by} resolved: {item.resolved.resolution}
              </p>
            )}
            {can('clinical_escalations.respond') && item.status !== 'RESOLVED' && (
              <Button
                size="sm"
                className="justify-self-start"
                aria-label={`${item.status === 'OPEN' ? 'Acknowledge' : 'Resolve'}: ${item.resident.name}, ${item.summary}`}
                onClick={() =>
                  setDialog({
                    kind: item.status === 'OPEN' ? 'acknowledge' : 'resolve',
                    entry: item,
                  })
                }
              >
                {item.status === 'OPEN' ? 'Acknowledge' : 'Resolve'}
              </Button>
            )}
          </article>
        )}
      />
      {dialog?.kind === 'new' && <EscalationDialog residentId={resident?.id} onClose={close} />}
      {dialog?.kind === 'acknowledge' && (
        <EntityDialog
          title="Acknowledge escalation"
          description={dialog.entry.summary}
          submitLabel="Acknowledge"
          schema={acknowledgeEscalationSchema}
          fields={[{ name: 'response', label: 'Your response', type: 'textarea' }]}
          defaults={{ response: '', version: dialog.entry.version }}
          onSubmit={(body) =>
            save(
              'POST',
              `/clinical/escalations/${dialog.entry.id}/acknowledgement`,
              body,
              'Escalation acknowledged.',
            )
          }
          onClose={close}
        />
      )}
      {dialog?.kind === 'resolve' && (
        <EntityDialog
          title="Resolve escalation"
          description={dialog.entry.summary}
          submitLabel="Resolve"
          schema={resolveEscalationSchema}
          fields={[{ name: 'resolution', label: 'How was it resolved?', type: 'textarea' }]}
          defaults={{ resolution: '', version: dialog.entry.version }}
          onSubmit={(body) =>
            save(
              'POST',
              `/clinical/escalations/${dialog.entry.id}/resolution`,
              body,
              'Escalation resolved.',
            )
          }
          onClose={close}
        />
      )}
    </>
  );
}
