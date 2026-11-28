'use client';

import type { ThresholdEntry } from '@carenest/types';
import { Button, EmptyState } from '@carenest/ui';
import { createThresholdSchema, THRESHOLD_SEVERITIES, VITAL_MEASURES } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { z } from 'zod';
import { ConfirmDialog } from '@/components/forms/confirm-dialog';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { State, useResidentField } from '@/features/clinical/shared';
import { limitText } from '@/features/clinical/vitals';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { choices } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

/** The form keeps text; the shared schema turns it into numbers and checks them. */
const formSchema = z
  .object({
    residentId: z.string().nullable(),
    measure: z.string(),
    severity: z.string(),
    low: z.string().trim(),
    high: z.string().trim(),
    basis: z.string(),
  })
  .superRefine((values, context) => {
    for (const issue of createThresholdSchema.safeParse(values).error?.issues ?? []) {
      context.addIssue({ code: 'custom', path: issue.path, message: issue.message });
    }
  });

function ProposeDialog({ onClose }: { onClose: () => void }) {
  const save = useSave();
  const resident = useResidentField();
  if (!resident.ready) return null;
  return (
    <EntityDialog
      title="Propose an alert limit"
      description="It applies only after a doctor approves it."
      submitLabel="Propose limit"
      schema={formSchema}
      fields={[
        { ...resident.field[0]!, label: 'Applies to', placeholder: 'Every resident' },
        { name: 'measure', label: 'Measurement', type: 'select', options: choices(VITAL_MEASURES) },
        {
          name: 'severity',
          label: 'Level',
          type: 'select',
          options: choices(THRESHOLD_SEVERITIES),
        },
        { name: 'low', label: 'Flag below' },
        { name: 'high', label: 'Flag above' },
        { name: 'basis', label: 'Clinical basis', type: 'textarea' },
      ]}
      defaults={{
        residentId: null,
        measure: 'SYSTOLIC',
        severity: 'ALERT',
        low: '',
        high: '',
        basis: '',
      }}
      onSubmit={(body) => save('POST', '/clinical/thresholds', body, 'Limit proposed.')}
      onClose={onClose}
    />
  );
}

function Limits() {
  const { can } = useUser();
  const save = useSave();
  const [dialog, setDialog] = useState<
    { kind: 'propose' } | { kind: 'approve' | 'retire'; entry: ThresholdEntry } | null
  >(null);
  const close = () => setDialog(null);
  const limits = useQuery({
    queryKey: ['clinical', 'thresholds'],
    queryFn: ({ signal }) => getData<ThresholdEntry[]>('/clinical/thresholds', signal),
  });
  const describe = (item: ThresholdEntry) =>
    `${humanise(item.measure)}, ${humanise(item.severity).toLowerCase()} outside ${limitText(item)}`;
  return (
    <div className="grid gap-4">
      <PageTitle
        title="Alert limits"
        description="Ranges a clinician has approved for flagging vital signs. CareNest supplies none of its own."
      />
      <Panel
        title="Limits"
        action={
          can('vitals.create') && (
            <Button size="sm" onClick={() => setDialog({ kind: 'propose' })}>
              <Plus aria-hidden />
              Propose limit
            </Button>
          )
        }
      >
        <Loaded query={limits}>
          {(items) =>
            items.length === 0 ? (
              <EmptyState
                title="No limits yet"
                description="Until a limit is approved, measurements are recorded but not flagged."
              />
            ) : (
              <ul aria-label="Alert limits" className="divide-y text-sm">
                {items.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                  >
                    <div className="min-w-0">
                      <p className="font-medium">{describe(item)}</p>
                      <p className="text-muted-foreground">
                        {item.resident?.name ?? 'Every resident'} · {item.basis}
                      </p>
                      <p className="text-muted-foreground">
                        Proposed by {item.proposedBy}
                        {item.approvedBy &&
                          ` · approved by ${item.approvedBy} ${formatDateTime(item.approvedAt!)}`}
                      </p>
                    </div>
                    <span className="flex flex-wrap items-center gap-2">
                      <State value={item.status} />
                      {can('clinical_thresholds.approve') && item.status === 'PROPOSED' && (
                        <Button
                          size="sm"
                          aria-label={`Approve: ${describe(item)}`}
                          onClick={() => setDialog({ kind: 'approve', entry: item })}
                        >
                          Approve
                        </Button>
                      )}
                      {can('clinical_thresholds.approve') && item.status !== 'RETIRED' && (
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={`Retire: ${describe(item)}`}
                          onClick={() => setDialog({ kind: 'retire', entry: item })}
                        >
                          Retire
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
      </Panel>
      {dialog?.kind === 'propose' && <ProposeDialog onClose={close} />}
      {dialog && dialog.kind !== 'propose' && (
        <ConfirmDialog
          title={dialog.kind === 'approve' ? 'Approve this limit?' : 'Retire this limit?'}
          description={`${describe(dialog.entry)}, for ${dialog.entry.resident?.name ?? 'every resident'}. ${
            dialog.kind === 'approve'
              ? 'It replaces any limit now approved for the same measurement and level.'
              : 'New measurements will no longer be checked against it.'
          }`}
          action={dialog.kind === 'approve' ? 'Approve limit' : 'Retire limit'}
          onConfirm={() =>
            save(
              'POST',
              `/clinical/thresholds/${dialog.entry.id}/${dialog.kind}`,
              undefined,
              dialog.kind === 'approve' ? 'Limit approved.' : 'Limit retired.',
            )
          }
          onClose={close}
        />
      )}
    </div>
  );
}

export default function AlertLimitsPage() {
  return (
    <RequireAccess anyOf={['vitals.read']}>
      <Limits />
    </RequireAccess>
  );
}
