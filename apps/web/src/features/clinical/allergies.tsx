'use client';

import type { AllergyEntry, AllergyRecord } from '@carenest/types';
import { Alert, Button, EmptyState } from '@carenest/ui';
import {
  ALLERGY_CATEGORIES,
  ALLERGY_SEVERITIES,
  createAllergySchema,
  noKnownAllergiesSchema,
  updateAllergySchema,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Loaded, Panel } from '@/features/platform/section';
import { choices } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';
import { AllergyNotice, State } from './shared';

const fields: FieldConfig[] = [
  { name: 'category', label: 'Category', type: 'select', options: choices(ALLERGY_CATEGORIES) },
  { name: 'severity', label: 'Severity', type: 'select', options: choices(ALLERGY_SEVERITIES) },
  { name: 'reaction', label: 'Reaction', type: 'textarea' },
];

function useAllergies(residentId: string) {
  return useQuery({
    queryKey: ['clinical', 'allergies', residentId],
    queryFn: ({ signal }) =>
      getData<AllergyRecord>(`/clinical/residents/${residentId}/allergies`, signal),
  });
}

/** The allergy statement for a profile's front page. */
export function ResidentAllergyNotice({ residentId }: { residentId: string }) {
  const { data, error } = useAllergies(residentId);
  if (!data) {
    return (
      <p className="mt-3 text-xs text-muted-foreground">
        {error ? 'Allergies could not be loaded.' : 'Loading allergies…'}
      </p>
    );
  }
  return (
    <div className="mt-3">
      <AllergyNotice
        warning={{
          state: data.state,
          items: data.allergies.filter((item) => item.status === 'ACTIVE'),
        }}
      />
    </div>
  );
}

export function AllergiesPanel({ residentId, closed }: { residentId: string; closed: boolean }) {
  const { can } = useUser();
  const save = useSave();
  const [dialog, setDialog] = useState<
    { kind: 'add' } | { kind: 'none' } | { kind: 'change'; entry: AllergyEntry } | null
  >(null);
  const close = () => setDialog(null);
  const record = useAllergies(residentId);
  const manages = can('allergies.manage');
  const base = `/clinical/residents/${residentId}/allergies`;
  return (
    <Panel
      title="Allergies"
      action={
        manages &&
        !closed && (
          <Button size="sm" onClick={() => setDialog({ kind: 'add' })}>
            <Plus aria-hidden />
            Add allergy
          </Button>
        )
      }
    >
      <Loaded query={record}>
        {({ state, noneKnown, allergies, history }) => (
          <div className="grid gap-3 text-sm">
            {state === 'NOT_RECORDED' && (
              <Alert>Allergies have not been recorded. This does not mean there are none.</Alert>
            )}
            {noneKnown && (
              <Alert tone="success">
                No known allergies, confirmed by {noneKnown.by} on {formatDateTime(noneKnown.at)}.
              </Alert>
            )}
            {manages && !closed && state === 'NOT_RECORDED' && (
              <Button
                size="sm"
                variant="secondary"
                className="justify-self-start"
                onClick={() => setDialog({ kind: 'none' })}
              >
                Confirm no known allergies
              </Button>
            )}
            {allergies.length === 0 ? (
              <EmptyState title="No allergy entries" />
            ) : (
              <ul aria-label="Allergies" className="divide-y">
                {allergies.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <div className="min-w-0">
                      <p className="font-medium">
                        {item.substance} · {humanise(item.severity)}
                      </p>
                      <p className="text-muted-foreground">
                        {humanise(item.category)}
                        {item.reaction && ` · ${item.reaction}`} · {item.recordedBy}
                      </p>
                    </div>
                    <span className="flex items-center gap-2">
                      <State value={item.status} />
                      {manages && (
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={`Change: ${item.substance}`}
                          onClick={() => setDialog({ kind: 'change', entry: item })}
                        >
                          Change
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {history.length > 0 && (
              <details>
                <summary className="min-h-11 cursor-pointer py-2 font-medium">History</summary>
                <ul aria-label="Allergy history" className="grid gap-1 text-muted-foreground">
                  {history.map((item) => (
                    <li key={item.id}>
                      {formatDateTime(item.at)} · {humanise(item.kind)}
                      {item.substance && `: ${item.substance}`} · {item.by}
                      {item.note && ` · ${item.note}`}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
      </Loaded>
      {dialog?.kind === 'add' && (
        <EntityDialog
          title="Add allergy"
          submitLabel="Save allergy"
          schema={createAllergySchema}
          fields={[{ name: 'substance', label: 'Substance' }, ...fields]}
          defaults={{ substance: '', category: 'MEDICATION', severity: 'MODERATE', reaction: '' }}
          onSubmit={(body) => save('POST', base, body, 'Allergy saved.')}
          onClose={close}
        />
      )}
      {dialog?.kind === 'none' && (
        <EntityDialog
          title="Confirm no known allergies"
          description="Record this only after checking."
          submitLabel="Confirm"
          schema={noKnownAllergiesSchema}
          fields={[{ name: 'note', label: 'How was this checked?', type: 'textarea' }]}
          defaults={{ note: '' }}
          onSubmit={(body) => save('POST', `${base}/none-known`, body, 'Confirmation saved.')}
          onClose={close}
        />
      )}
      {dialog?.kind === 'change' && (
        <EntityDialog
          title={`Change allergy: ${dialog.entry.substance}`}
          description="The earlier details stay in the history."
          submitLabel="Save change"
          schema={updateAllergySchema}
          fields={[
            ...fields,
            {
              name: 'status',
              label: 'Status',
              type: 'select',
              options: choices(['ACTIVE', 'INACTIVE']),
            },
            { name: 'note', label: 'Reason for the change', type: 'textarea' },
          ]}
          defaults={{
            category: dialog.entry.category,
            severity: dialog.entry.severity,
            reaction: dialog.entry.reaction ?? '',
            status: dialog.entry.status,
            note: '',
            version: dialog.entry.version,
          }}
          onSubmit={(body) =>
            save('PATCH', `/clinical/allergies/${dialog.entry.id}`, body, 'Allergy updated.')
          }
          onClose={close}
        />
      )}
    </Panel>
  );
}
