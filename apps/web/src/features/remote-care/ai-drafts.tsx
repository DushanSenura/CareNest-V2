'use client';

import type { AiDraftEntry, AiOptions } from '@carenest/types';
import { Alert, Badge, Button } from '@carenest/ui';
import { aiDraftSchema, aiReviewSchema } from '@carenest/validation';
import { useState } from 'react';
import { z } from 'zod';
import { formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useRecords } from '@/components/forms/record-list';
import { ResourceList } from '@/components/tables/resource-list';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, Panel } from '@/features/platform/section';
import { today } from '@/features/residents/shared';
import { formatDateTime, humanise } from '@/lib/format';

function Request({ options, onClose }: { options: AiOptions; onClose: () => void }) {
  const save = useSave();
  const kinds = options.kinds.filter((k) => k.available);
  const toBody = (v: Record<string, unknown>) => ({
    kind: v.kind,
    from: v.from,
    to: v.to,
    residentId: v.kind === 'CARE_SUMMARY' ? v.residentId : null,
    incidentId: v.kind === 'INCIDENT_SUMMARY' ? v.incidentId : null,
    reportKey: v.kind === 'REPORT_SUMMARY' ? v.reportKey : null,
  });
  const named = (rows: { id: string; name: string }[]) =>
    rows.map((row) => ({ value: row.id, label: row.name }));
  return (
    <EntityDialog
      title="Ask for a draft"
      description="The draft is not a record. Read it against the source before approving it."
      submitLabel="Ask"
      schema={formSchema(
        {
          kind: z.string().nullable(),
          residentId: z.string().nullable(),
          incidentId: z.string().nullable(),
          reportKey: z.string().nullable(),
          from: z.string(),
          to: z.string(),
        },
        aiDraftSchema,
        toBody,
      )}
      fields={[
        {
          name: 'kind',
          label: 'Kind of draft',
          type: 'select',
          options: kinds.map((k) => ({ value: k.kind, label: humanise(k.kind) })),
        },
        {
          name: 'residentId',
          label: 'Resident',
          type: 'select',
          placeholder: 'Choose a resident',
          options: named(options.residents),
          hidden: (v) => v.kind !== 'CARE_SUMMARY',
        },
        {
          name: 'incidentId',
          label: 'Incident',
          type: 'select',
          placeholder: 'Choose an incident',
          options: named(options.incidents),
          hidden: (v) => v.kind !== 'INCIDENT_SUMMARY',
        },
        {
          name: 'reportKey',
          label: 'Report',
          type: 'select',
          placeholder: 'Choose a report',
          options: options.reports.map((r) => ({ value: r.key, label: r.title })),
          hidden: (v) => v.kind !== 'REPORT_SUMMARY',
        },
        { name: 'from', label: 'From', type: 'date' },
        { name: 'to', label: 'To', type: 'date' },
      ]}
      defaults={{
        kind: kinds[0]?.kind ?? null,
        residentId: null,
        incidentId: null,
        reportKey: null,
        from: today(),
        to: today(),
      }}
      onSubmit={(values) =>
        save('POST', '/ai/drafts', toBody(values as Record<string, unknown>), 'Draft ready.')
      }
      onClose={onClose}
    />
  );
}

function Review({
  draft,
  decision,
  onClose,
}: {
  draft: AiDraftEntry;
  decision: 'APPROVE' | 'REJECT';
  onClose: () => void;
}) {
  const save = useSave();
  const approve = decision === 'APPROVE';
  const toBody = (v: Record<string, unknown>) => ({
    decision,
    text: approve ? v.text : '',
    note: v.note,
    version: draft.version,
  });
  return (
    <EntityDialog
      title={approve ? 'Approve the draft' : 'Reject the draft'}
      description={draft.title}
      submitLabel={approve ? 'Approve' : 'Reject'}
      schema={formSchema({ text: z.string(), note: z.string() }, aiReviewSchema, toBody)}
      fields={[
        ...(approve
          ? [
              {
                name: 'text',
                label: 'Text you approve (correct it first)',
                type: 'textarea' as const,
              },
            ]
          : []),
        {
          name: 'note',
          label: approve ? 'Note (optional)' : 'Why it is rejected',
          type: 'textarea' as const,
        },
      ]}
      defaults={{ text: draft.output, note: '' }}
      onSubmit={(values) =>
        save(
          'POST',
          `/ai/drafts/${draft.id}/review`,
          toBody(values as Record<string, unknown>),
          approve ? 'Draft approved.' : 'Draft rejected.',
        )
      }
      onClose={onClose}
    />
  );
}

export function AiDrafts() {
  const options = useRecords<AiOptions>('ai/options');
  const [asking, setAsking] = useState(false);
  const [review, setReview] = useState<{
    draft: AiDraftEntry;
    decision: 'APPROVE' | 'REJECT';
  } | null>(null);
  const available = !!options.data?.kinds.some((k) => k.available);
  return (
    <div className="grid gap-4">
      <Panel title="Availability">
        <Loaded query={options}>
          {(data) => (
            <div className="grid gap-2 text-sm">
              <p>
                {data.provider
                  ? `Provider ${data.provider}, model ${data.model}.`
                  : 'No AI provider is connected, so no draft can be requested. Everything else works as usual.'}
              </p>
              <ul aria-label="AI availability" className="divide-y">
                {data.kinds.map((kind) => (
                  <li key={kind.kind} className="flex flex-wrap justify-between gap-2 py-2">
                    <span>{humanise(kind.kind)}</span>
                    <span className="text-muted-foreground">
                      {kind.available ? 'Available' : kind.reason}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Loaded>
      </Panel>
      <ResourceList<AiDraftEntry>
        title="AI drafts"
        path="ai/drafts"
        searchLabel="Search by title"
        create={
          available ? { label: 'Ask for a draft', onClick: () => setAsking(true) } : undefined
        }
        renderItem={(draft) => (
          <article className="grid w-full gap-2 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-medium">{draft.title}</h2>
                <p className="text-muted-foreground">
                  Written by AI ({draft.model}) from {draft.sources.count}{' '}
                  {humanise(draft.sources.type).toLowerCase()} source
                  {draft.sources.count === 1 ? '' : 's'} · asked by {draft.requestedBy},{' '}
                  {formatDateTime(draft.createdAt)}
                </p>
              </div>
              <div className="flex gap-2">
                <Badge tone="warning">AI generated</Badge>
                <State value={draft.status} />
              </div>
            </div>
            <p className="whitespace-pre-line">{draft.reviewedText ?? draft.output}</p>
            {draft.reviewedBy ? (
              <p className="text-muted-foreground">
                Reviewed by {draft.reviewedBy}
                {draft.reviewNote ? `: ${draft.reviewNote}` : ''}
              </p>
            ) : (
              <div className="flex gap-2">
                {(['APPROVE', 'REJECT'] as const).map((decision) => (
                  <Button
                    key={decision}
                    variant="secondary"
                    size="sm"
                    aria-label={`${humanise(decision)}: ${draft.title}`}
                    onClick={() => setReview({ draft, decision })}
                  >
                    {humanise(decision)}
                  </Button>
                ))}
              </div>
            )}
          </article>
        )}
      />
      {!options.data?.provider && options.data && (
        <Alert>Drafts appear here once a provider is connected and approved.</Alert>
      )}
      {asking && options.data && (
        <Request options={options.data} onClose={() => setAsking(false)} />
      )}
      {review && <Review {...review} onClose={() => setReview(null)} />}
    </div>
  );
}
