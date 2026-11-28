'use client';

import type { DocumentSummary, LabEntry } from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import {
  createLabSchema,
  LAB_STATUSES,
  labCancelSchema,
  labResultSchema,
  labReviewSchema,
  URGENCIES,
} from '@carenest/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { choices, FilterSelect } from '@/features/residents/shared';
import { errorMessage, getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';
import { type ResidentRef, ResidentLink, State, useResidentField } from './shared';

function RequestDialog({ residentId, onClose }: { residentId?: string; onClose: () => void }) {
  const save = useSave();
  const resident = useResidentField(residentId, true);
  if (!resident.ready) return null;
  return (
    <EntityDialog
      title="New laboratory request"
      description="CareNest records the request. It is not sent to a laboratory."
      submitLabel="Save request"
      schema={createLabSchema}
      fields={[
        ...resident.field,
        { name: 'tests', label: 'Tests requested' },
        { name: 'reason', label: 'Clinical reason', type: 'textarea' },
        { name: 'priority', label: 'Priority', type: 'select', options: choices(URGENCIES) },
      ]}
      defaults={{ ...resident.defaults, tests: '', reason: '', priority: 'ROUTINE' }}
      onSubmit={(body) => save('POST', '/clinical/labs', body, 'Request saved.')}
      onClose={onClose}
    />
  );
}

function ResultDialog({ entry, onClose }: { entry: LabEntry; onClose: () => void }) {
  const { can } = useUser();
  const save = useSave();
  const documents = useQuery({
    queryKey: ['residents', entry.resident.id, 'documents'],
    enabled: can('documents.read'),
    queryFn: ({ signal }) =>
      getData<DocumentSummary[]>(`/residents/${entry.resident.id}/documents`, signal),
  });
  return (
    <EntityDialog
      title="Add laboratory result"
      description={`${entry.tests} · ${entry.resident.name}. Attach a report by first uploading it to the resident's documents.`}
      submitLabel="Save result"
      schema={labResultSchema}
      fields={[
        { name: 'summary', label: 'Result summary', type: 'textarea' },
        {
          name: 'abnormal',
          label: 'Abnormal result',
          type: 'boolean',
          options: [
            { value: 'false', label: 'No' },
            { value: 'true', label: 'Yes' },
          ],
        },
        {
          name: 'documentId',
          label: 'Attached document',
          type: 'select',
          placeholder: 'No attachment',
          options: (documents.data ?? [])
            .filter((document) => !document.archivedAt && !document.replaced)
            .map((document) => ({ value: document.id, label: document.title })),
        },
      ]}
      defaults={{ summary: '', abnormal: false, documentId: null, version: entry.version }}
      onSubmit={(body) => save('POST', `/clinical/labs/${entry.id}/results`, body, 'Result saved.')}
      onClose={onClose}
    />
  );
}

export function LabsList({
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
    { kind: 'new' } | { kind: 'result' | 'review' | 'cancel'; entry: LabEntry } | null
  >(null);
  const close = () => setDialog(null);
  const collect = useMutation({
    mutationFn: (entry: LabEntry) =>
      save(
        'POST',
        `/clinical/labs/${entry.id}/collection`,
        { version: entry.version },
        'Sample recorded.',
      ),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const manages = can('lab_requests.manage');
  const collects = manages || can('health_reports.create');
  return (
    <>
      <ResourceList<LabEntry>
        title="Laboratory records"
        headingLevel={headingLevel}
        path="clinical/labs"
        searchLabel="Search by test"
        filters={{ status, residentId: resident?.id }}
        filterControls={
          <FilterSelect
            label="Status"
            value={status}
            onChange={setStatus}
            all="Any status"
            options={choices(LAB_STATUSES)}
          />
        }
        create={
          manages && resident?.open !== false
            ? { label: 'New request', onClick: () => setDialog({ kind: 'new' }) }
            : undefined
        }
        renderItem={(item) => {
          const label = `${item.tests}, ${item.resident.name}`;
          const action = (
            name: string,
            onClick: () => void,
            variant: 'primary' | 'secondary' = 'secondary',
          ) => (
            <Button size="sm" variant={variant} aria-label={`${name}: ${label}`} onClick={onClick}>
              {name}
            </Button>
          );
          const waiting = item.status === 'REQUESTED' || item.status === 'SAMPLE_COLLECTED';
          return (
            <article className="grid w-full gap-1.5 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p>
                  <span className="font-medium">{item.tests}</span>
                  {!resident && (
                    <>
                      {' '}
                      · <ResidentLink resident={item.resident} />
                    </>
                  )}
                </p>
                <span className="flex gap-2">
                  {item.priority !== 'ROUTINE' && <State value={item.priority} />}
                  <State value={item.status} />
                </span>
              </div>
              <p className="text-muted-foreground">
                {item.reason} · {item.requestedBy} · {formatDateTime(item.requestedAt)}
              </p>
              {item.collected && (
                <p className="text-muted-foreground">
                  Sample taken by {item.collected.by} · {formatDateTime(item.collected.at)}
                </p>
              )}
              {item.results.map((result) => (
                <div key={result.id} className="rounded-lg bg-primary/5 p-2">
                  <p className="whitespace-pre-line">
                    {result.summary} {result.abnormal && <Badge tone="danger">Abnormal</Badge>}
                  </p>
                  {result.document && (
                    <a
                      className="inline-flex min-h-11 items-center font-medium text-primary underline"
                      href={`/api/v1/documents/${result.document.id}/download`}
                      download
                    >
                      Download {result.document.title}
                    </a>
                  )}
                  <p className="text-muted-foreground">
                    Entered by {result.recordedBy} · {formatDateTime(result.recordedAt)}
                  </p>
                </div>
              ))}
              {item.reviewed && (
                <p>
                  Reviewed by {item.reviewed.by}: {item.reviewed.note}
                </p>
              )}
              {item.cancelReason && (
                <p>
                  {humanise(item.status)}: {item.cancelReason}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {collects &&
                  item.status === 'REQUESTED' &&
                  action('Sample taken', () => collect.mutate(item))}
                {manages &&
                  item.status !== 'CANCELLED' &&
                  action('Add result', () => setDialog({ kind: 'result', entry: item }))}
                {manages &&
                  item.status === 'RESULTED' &&
                  action('Review', () => setDialog({ kind: 'review', entry: item }), 'primary')}
                {manages &&
                  waiting &&
                  action('Cancel request', () => setDialog({ kind: 'cancel', entry: item }))}
              </div>
            </article>
          );
        }}
      />
      {dialog?.kind === 'new' && <RequestDialog residentId={resident?.id} onClose={close} />}
      {dialog?.kind === 'result' && <ResultDialog entry={dialog.entry} onClose={close} />}
      {dialog?.kind === 'review' && (
        <EntityDialog
          title="Review results"
          description={`${dialog.entry.tests} · ${dialog.entry.resident.name}`}
          submitLabel="Sign review"
          schema={labReviewSchema}
          fields={[{ name: 'note', label: 'Review note', type: 'textarea' }]}
          defaults={{ note: '', version: dialog.entry.version }}
          onSubmit={(body) =>
            save('POST', `/clinical/labs/${dialog.entry.id}/review`, body, 'Review saved.')
          }
          onClose={close}
        />
      )}
      {dialog?.kind === 'cancel' && (
        <EntityDialog
          title="Cancel laboratory request"
          description={`${dialog.entry.tests} · ${dialog.entry.resident.name}`}
          submitLabel="Cancel request"
          schema={labCancelSchema}
          fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
          defaults={{ reason: '', version: dialog.entry.version }}
          onSubmit={(body) =>
            save('POST', `/clinical/labs/${dialog.entry.id}/cancellation`, body, 'Cancelled.')
          }
          onClose={close}
        />
      )}
    </>
  );
}
