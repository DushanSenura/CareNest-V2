'use client';

import type { RehabPlanSummary, TherapySessionEntry } from '@carenest/types';
import { Button } from '@carenest/ui';
import { createSessionSchema, sessionOutcomeSchema } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import {
  type ResidentRef,
  ResidentLink,
  State,
  useResidentField,
} from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { choices, FilterSelect, formatDay, today } from '@/features/residents/shared';
import { api } from '@/lib/api';

function BookDialog({ residentId, onClose }: { residentId?: string; onClose: () => void }) {
  const save = useSave();
  const resident = useResidentField(residentId, true);
  const [chosen, setChosen] = useState(residentId ?? '');
  const plans = useQuery({
    queryKey: ['rehab/plans', 'active', chosen],
    enabled: !!chosen,
    queryFn: async ({ signal }) =>
      (
        await api.request<RehabPlanSummary[]>(`/rehab/plans?residentId=${chosen}&status=ACTIVE`, {
          signal,
        })
      ).data,
  });
  if (!resident.ready) return null;
  return (
    <EntityDialog
      title="Book therapy session"
      description="You are recorded as the therapist."
      submitLabel="Book session"
      schema={createSessionSchema}
      fields={[
        ...resident.field,
        {
          name: 'planId',
          label: 'Rehabilitation plan',
          type: 'select',
          placeholder: 'Not part of a plan',
          options: (plans.data ?? []).map((plan) => ({ value: plan.id, label: plan.title })),
        },
        { name: 'sessionDate', label: 'Date', type: 'date' },
        { name: 'startTime', label: 'Start time', type: 'time' },
        { name: 'durationMinutes', label: 'Length in minutes', type: 'number' },
        { name: 'purpose', label: 'Purpose' },
      ]}
      defaults={{
        ...resident.defaults,
        planId: null,
        sessionDate: today(),
        startTime: '10:00',
        durationMinutes: 30,
        purpose: '',
      }}
      onValuesChange={(values) => setChosen((values.residentId as string | null) ?? '')}
      onSubmit={(body) => save('POST', '/rehab/sessions', body, 'Session booked.')}
      onClose={onClose}
    />
  );
}

/** The form keeps text; the shared schema turns pain scores into numbers. */
const outcomeSchema = z
  .object({
    status: z.string({ error: 'Choose one' }).min(1, 'Choose one'),
    notes: z.string(),
    painBefore: z.string().trim(),
    painAfter: z.string().trim(),
    version: z.number(),
  })
  .superRefine((values, context) => {
    for (const issue of sessionOutcomeSchema.safeParse(values).error?.issues ?? []) {
      context.addIssue({ code: 'custom', path: issue.path, message: issue.message });
    }
  });

export function SessionsList({
  resident,
  headingLevel,
}: {
  resident?: ResidentRef;
  headingLevel?: 'h1' | 'h2';
}) {
  const { can } = useUser();
  const save = useSave();
  const [when, setWhen] = useState('');
  const [dialog, setDialog] = useState<
    { kind: 'book' } | { kind: 'outcome'; entry: TherapySessionEntry } | null
  >(null);
  const close = () => setDialog(null);
  return (
    <>
      <ResourceList<TherapySessionEntry>
        title="Therapy sessions"
        headingLevel={headingLevel}
        path="rehab/sessions"
        searchLabel="Search by resident"
        filters={{ when, residentId: resident?.id }}
        filterControls={
          <FilterSelect
            label="When"
            value={when}
            onChange={setWhen}
            all="All dates"
            options={choices(['today', 'upcoming', 'past'])}
          />
        }
        create={
          can('rehabilitation.manage') && resident?.open !== false
            ? { label: 'Book session', onClick: () => setDialog({ kind: 'book' }) }
            : undefined
        }
        renderItem={(item) => (
          <article className="grid w-full gap-1.5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p>
                <span className="font-medium">
                  {formatDay(item.sessionDate)} {item.startTime}
                </span>{' '}
                · {item.durationMinutes} min
                {!resident && (
                  <>
                    {' '}
                    · <ResidentLink resident={item.resident} />
                  </>
                )}
              </p>
              <State value={item.status} />
            </div>
            <p>{item.purpose}</p>
            <p className="text-muted-foreground">
              {item.therapist}
              {item.plan && ` · ${item.plan.title}`}
            </p>
            {item.notes && <p className="whitespace-pre-line">{item.notes}</p>}
            {(item.painBefore !== null || item.painAfter !== null) && (
              <p className="text-muted-foreground">
                Pain before {item.painBefore ?? 'not recorded'}, after{' '}
                {item.painAfter ?? 'not recorded'}
              </p>
            )}
            {can('rehabilitation.manage') && item.status === 'SCHEDULED' && (
              <Button
                size="sm"
                className="justify-self-start"
                aria-label={`Record outcome: ${item.resident.name}, ${formatDay(item.sessionDate)} ${item.startTime}`}
                onClick={() => setDialog({ kind: 'outcome', entry: item })}
              >
                Record outcome
              </Button>
            )}
          </article>
        )}
      />
      {dialog?.kind === 'book' && <BookDialog residentId={resident?.id} onClose={close} />}
      {dialog?.kind === 'outcome' && (
        <EntityDialog
          title="Record session outcome"
          description="A recorded session cannot be changed."
          submitLabel="Save outcome"
          schema={outcomeSchema}
          fields={[
            {
              name: 'status',
              label: 'Outcome',
              type: 'select',
              placeholder: 'Choose one',
              options: choices(['ATTENDED', 'DECLINED', 'MISSED', 'CANCELLED']),
            },
            { name: 'notes', label: 'Session notes', type: 'textarea' },
            {
              name: 'painBefore',
              label: 'Pain before (0 to 10)',
              hidden: (values) => values.status !== 'ATTENDED',
            },
            {
              name: 'painAfter',
              label: 'Pain after (0 to 10)',
              hidden: (values) => values.status !== 'ATTENDED',
            },
          ]}
          defaults={{
            status: null,
            notes: '',
            painBefore: '',
            painAfter: '',
            version: dialog.entry.version,
          }}
          onSubmit={(body) =>
            save('POST', `/rehab/sessions/${dialog.entry.id}/outcome`, body, 'Outcome saved.')
          }
          onClose={close}
        />
      )}
    </>
  );
}
