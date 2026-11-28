'use client';

import type { EmergencyInstructionEntry, EmergencySummary } from '@carenest/types';
import { Alert, Badge, Button, EmptyState } from '@carenest/ui';
import {
  EMERGENCY_CATEGORIES,
  EMERGENCY_STATUSES,
  emergencyInstructionSchema,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { Siren } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { alertTitle, NOT_DISPATCH, RaiseAlertDialog } from '@/features/incidents/emergencies';
import { useSafetyOptions } from '@/features/incidents/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, Panel } from '@/features/platform/section';
import { choices, FilterSelect } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

function InstructionsDialog({ onClose }: { onClose: () => void }) {
  const save = useSave();
  const options = useSafetyOptions();
  if (!options.data) return null;
  const { facilities } = options.data;
  return (
    <EntityDialog
      title="Response instructions"
      description="Shown on every alert of this category at the facility. Saving replaces earlier text."
      submitLabel="Save instructions"
      schema={emergencyInstructionSchema}
      fields={[
        {
          name: 'facilityId',
          label: 'Facility',
          type: 'select',
          placeholder: 'Choose a facility',
          options: facilities.map((facility) => ({ value: facility.id, label: facility.name })),
        },
        {
          name: 'category',
          label: 'Category',
          type: 'select',
          options: choices(EMERGENCY_CATEGORIES),
        },
        { name: 'instructions', label: 'Instructions', type: 'textarea' },
      ]}
      defaults={{
        facilityId: facilities.length === 1 ? facilities[0]!.id : null,
        category: 'MEDICAL',
        instructions: '',
      }}
      onSubmit={(body) => save('PUT', '/emergencies/instructions', body, 'Instructions saved.')}
      onClose={onClose}
    />
  );
}

function Instructions() {
  const { can } = useUser();
  const [editing, setEditing] = useState(false);
  const instructions = useQuery({
    queryKey: ['emergencies', 'instructions'],
    queryFn: ({ signal }) =>
      getData<EmergencyInstructionEntry[]>('/emergencies/instructions', signal),
  });
  return (
    <Panel
      title="Response instructions"
      action={
        can('emergencies.manage') && (
          <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
            Edit instructions
          </Button>
        )
      }
    >
      <Loaded query={instructions}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="No instructions written yet" />
          ) : (
            <ul aria-label="Response instructions" className="divide-y text-sm">
              {items.map((item) => (
                <li key={`${item.facility.id}:${item.category}`} className="py-2">
                  <p className="font-medium">
                    {humanise(item.category)} · {item.facility.name}
                  </p>
                  <p className="whitespace-pre-line">{item.instructions}</p>
                  <p className="text-muted-foreground">
                    {item.updatedBy} · {formatDateTime(item.updatedAt)}
                  </p>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {editing && <InstructionsDialog onClose={() => setEditing(false)} />}
    </Panel>
  );
}

function Emergencies() {
  const { href } = useUser();
  const [status, setStatus] = useState('');
  const [raising, setRaising] = useState(false);
  return (
    <div className="grid gap-4">
      <Alert>{NOT_DISPATCH}</Alert>
      <Button variant="danger" className="justify-self-start" onClick={() => setRaising(true)}>
        <Siren aria-hidden />
        Raise emergency alert
      </Button>
      <ResourceList<EmergencySummary>
        title="Emergency alerts"
        path="emergencies"
        searchLabel="Search by location"
        filters={{ status }}
        filterControls={
          <FilterSelect
            label="Status"
            value={status}
            onChange={setStatus}
            all="Any status"
            options={choices(EMERGENCY_STATUSES)}
          />
        }
        renderItem={(item) => (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <Link
                href={`${href('emergencies')}/${item.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {alertTitle(item)}
              </Link>
              <p className="text-muted-foreground">
                {item.resident ? `${item.resident.name} · ` : ''}
                {item.facility.name} · raised by {item.raisedBy}, {formatDateTime(item.raisedAt)}
              </p>
            </div>
            <span className="flex flex-wrap gap-2">
              {item.level > 1 && <Badge tone="danger">Level {item.level}</Badge>}
              <State value={item.status} />
            </span>
          </div>
        )}
      />
      <Instructions />
      {raising && <RaiseAlertDialog onClose={() => setRaising(false)} />}
    </div>
  );
}

export default function EmergenciesPage() {
  return (
    <RequireAccess anyOf={['emergencies.raise']}>
      <Emergencies />
    </RequireAccess>
  );
}
