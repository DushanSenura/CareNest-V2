'use client';

import type { ClinicalRecordDetail, ClinicalVersion } from '@carenest/types';
import { Alert, Badge, Button } from '@carenest/ui';
import { type ClinicalKind, RECORD_KINDS, reviewRecordSchema } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/forms/confirm-dialog';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { RecordDialog } from '@/features/clinical/record-dialog';
import { CLINICAL_READ, ResidentLink } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { Facts, formatDay } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

function Content({ kind, version }: { kind: ClinicalKind; version: ClinicalVersion }) {
  const definition = RECORD_KINDS[kind];
  return (
    <Facts
      items={[
        [definition.dateLabel, formatDay(version.occurredOn)],
        ...definition.fields.map((field): [string, string | null] => {
          const value = version.data[field.name];
          if (value === null || value === undefined || value === '') return [field.label, null];
          if (field.type === 'select') return [field.label, humanise(String(value))];
          if (field.type === 'date') return [field.label, formatDay(String(value))];
          return [field.label, String(value)];
        }),
        [definition.bodyLabel, version.body],
      ]}
    />
  );
}

function Record({ record }: { record: ClinicalRecordDetail }) {
  const save = useSave();
  const [dialog, setDialog] = useState<'edit' | 'sign' | 'amend' | 'review' | null>(null);
  const close = () => setDialog(null);
  const kind = record.kind as ClinicalKind;
  const { current, versions } = record;
  const earlier = versions.slice(1);
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle title={current.title} description={RECORD_KINDS[kind].label} />
        <div className="flex flex-wrap gap-2">
          {record.can.edit && (
            <Button variant="secondary" onClick={() => setDialog('edit')}>
              Edit draft
            </Button>
          )}
          {record.can.sign && <Button onClick={() => setDialog('sign')}>Sign record</Button>}
          {record.can.amend && (
            <Button variant="secondary" onClick={() => setDialog('amend')}>
              Amend
            </Button>
          )}
          {record.can.review && <Button onClick={() => setDialog('review')}>Review</Button>}
        </div>
      </div>
      {!record.signed && (
        <Alert>This is a draft. Only you can see it, and it is not part of the record yet.</Alert>
      )}
      <Panel
        title={current.number > 1 ? `Current version (${current.number})` : 'Record'}
        action={
          <span className="flex flex-wrap gap-2">
            {record.signed ? <Badge tone="success">Signed</Badge> : <Badge>Draft</Badge>}
            {record.signed && record.reviewRequested && !record.review && (
              <Badge tone="warning">Awaiting review</Badge>
            )}
          </span>
        }
      >
        <div className="grid gap-3">
          <p className="text-sm">
            <ResidentLink resident={record.resident} /> · {current.authoredBy}
            {current.signedAt && ` · signed ${formatDateTime(current.signedAt)}`}
          </p>
          {current.amendmentReason && (
            <p className="text-sm">Reason for amendment: {current.amendmentReason}</p>
          )}
          <Content kind={kind} version={current} />
          {record.review && (
            <p className="border-t pt-3 text-sm">
              Reviewed by {record.review.by} on {formatDateTime(record.review.at)}:{' '}
              {record.review.note}
            </p>
          )}
        </div>
      </Panel>
      {earlier.length > 0 && (
        <Panel title="Earlier versions">
          <ol aria-label="Earlier versions" className="divide-y">
            {earlier.map((version) => (
              <li key={version.number} className="grid gap-2 py-3">
                <h3 className="text-sm font-semibold">
                  Version {version.number}: {version.title} · {version.authoredBy}
                  {version.signedAt && ` · signed ${formatDateTime(version.signedAt)}`}
                </h3>
                {version.amendmentReason && (
                  <p className="text-sm">Reason for amendment: {version.amendmentReason}</p>
                )}
                <Content kind={kind} version={version} />
              </li>
            ))}
          </ol>
        </Panel>
      )}
      {(dialog === 'edit' || dialog === 'amend') && (
        <RecordDialog mode={dialog} record={record} onClose={close} />
      )}
      {dialog === 'sign' && (
        <ConfirmDialog
          title="Sign this record?"
          description="Once signed it cannot be changed or removed. Corrections are added as new versions."
          action="Sign"
          onConfirm={() =>
            save(
              'POST',
              `/clinical/records/${record.id}/sign`,
              { version: record.version },
              'Record signed.',
            )
          }
          onClose={close}
        />
      )}
      {dialog === 'review' && (
        <EntityDialog
          title="Review record"
          submitLabel="Sign review"
          schema={reviewRecordSchema}
          fields={[{ name: 'note', label: 'Review note', type: 'textarea' }]}
          defaults={{ note: '', version: record.version }}
          onSubmit={(body) =>
            save('POST', `/clinical/records/${record.id}/review`, body, 'Review saved.')
          }
          onClose={close}
        />
      )}
    </>
  );
}

function RecordView() {
  const { id } = useParams<{ id: string }>();
  const { href } = useUser();
  const record = useQuery({
    queryKey: ['clinical', 'record', id],
    queryFn: ({ signal }) => getData<ClinicalRecordDetail>(`/clinical/records/${id}`, signal),
  });
  return (
    <div className="grid gap-4">
      <Link
        href={href('records')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All clinical records
      </Link>
      <Loaded query={record}>{(data) => <Record record={data} />}</Loaded>
    </div>
  );
}

export default function RecordPage() {
  return (
    <RequireAccess anyOf={CLINICAL_READ}>
      <RecordView />
    </RequireAccess>
  );
}
