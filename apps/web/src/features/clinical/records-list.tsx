'use client';

import type { ClinicalRecordSummary } from '@carenest/types';
import { Badge } from '@carenest/ui';
import { CLINICAL_KINDS, type ClinicalKind, RECORD_KINDS } from '@carenest/validation';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { z } from 'zod';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { FilterSelect, formatDay } from '@/features/residents/shared';
import { RecordDialog } from './record-dialog';
import { type ResidentRef, useKinds, useResidentField } from './shared';

const chooseSchema = z.object({
  residentId: z.string({ error: 'Choose a resident' }).min(1, 'Choose a resident'),
  kind: z.enum(CLINICAL_KINDS, 'Choose a type'),
});

/** Asks what to write and about whom before opening the matching form. */
function ChooseRecord({
  residentId,
  onChosen,
  onClose,
}: {
  residentId?: string;
  onChosen: (choice: { residentId: string; kind: ClinicalKind }) => void;
  onClose: () => void;
}) {
  const { writable } = useKinds();
  const resident = useResidentField(residentId);
  const chosen = useRef(false);
  if (!resident.ready) return null;
  return (
    <EntityDialog
      title="New clinical record"
      submitLabel="Continue"
      schema={chooseSchema}
      fields={[
        ...resident.field,
        {
          name: 'kind',
          label: 'Type of record',
          type: 'select',
          placeholder: 'Choose a type',
          options: writable.map((kind) => ({ value: kind, label: RECORD_KINDS[kind].label })),
        },
      ]}
      defaults={{ ...resident.defaults, kind: null }}
      onSubmit={async (values) => {
        chosen.current = true;
        onChosen(values as z.output<typeof chooseSchema>);
      }}
      // Closing after "Continue" must not discard the choice.
      onClose={() => !chosen.current && onClose()}
    />
  );
}

export function RecordsList({
  resident,
  headingLevel,
  initialKind = '',
  initialPending = false,
}: {
  resident?: ResidentRef;
  headingLevel?: 'h1' | 'h2';
  initialKind?: string;
  initialPending?: boolean;
}) {
  const { can, href } = useUser();
  const { readable, writable } = useKinds();
  const [kind, setKind] = useState(initialKind);
  const [pending, setPending] = useState(initialPending ? 'true' : '');
  const [step, setStep] = useState<'choose' | { residentId: string; kind: ClinicalKind } | null>(
    null,
  );
  const mayCreate = writable.length > 0 && resident?.open !== false;
  return (
    <>
      <ResourceList<ClinicalRecordSummary>
        title="Clinical records"
        headingLevel={headingLevel}
        path="clinical/records"
        searchLabel="Search record headings"
        filters={{ kind, pendingReview: pending, residentId: resident?.id }}
        filterControls={
          <div className="flex flex-wrap gap-2">
            <FilterSelect
              label="Record type"
              value={kind}
              onChange={setKind}
              all="Every type"
              options={readable.map((value) => ({ value, label: RECORD_KINDS[value].plural }))}
            />
            {can('medical_history.manage') && (
              <FilterSelect
                label="Review"
                value={pending}
                onChange={setPending}
                all="All records"
                options={[{ value: 'true', label: 'Awaiting review' }]}
              />
            )}
          </div>
        }
        create={mayCreate ? { label: 'New record', onClick: () => setStep('choose') } : undefined}
        renderItem={(item) => (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <Link
                href={`${href('records')}/${item.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {item.current.title}
              </Link>
              <p className="text-muted-foreground">
                {RECORD_KINDS[item.kind as ClinicalKind].label}
                {!resident && ` · ${item.resident.name}`} · {formatDay(item.current.occurredOn)} ·{' '}
                {item.current.authoredBy}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {!item.signed && <Badge tone="warning">Draft</Badge>}
              {item.current.number > 1 && <Badge tone="neutral">Amended</Badge>}
              {item.signed && item.reviewRequested && !item.review && (
                <Badge tone="warning">Awaiting review</Badge>
              )}
              {item.review && <Badge tone="success">Reviewed</Badge>}
            </div>
          </div>
        )}
      />
      {step === 'choose' && (
        <ChooseRecord residentId={resident?.id} onChosen={setStep} onClose={() => setStep(null)} />
      )}
      {step && step !== 'choose' && (
        <RecordDialog mode="create" {...step} onClose={() => setStep(null)} />
      )}
    </>
  );
}
