'use client';

import type { BedCandidate } from '@carenest/types';
import { allocateSchema, reserveSchema } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { useSave } from '@/features/organizations/shared';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';

export interface BedTarget {
  bedId: string;
  /** For example "101, bed A". */
  name: string;
  /** Today at the facility. */
  today: string;
  /** Preselected resident, for example from a reservation. */
  residentId?: string;
}

function useResidentField(bedId: string, onlyPresent: boolean) {
  const candidates = useQuery({
    queryKey: ['accommodation', 'candidates', bedId],
    queryFn: ({ signal }) =>
      getData<BedCandidate[]>(`/accommodation/beds/${bedId}/candidates`, signal),
  });
  const field: FieldConfig = {
    name: 'residentId',
    label: 'Resident',
    type: 'select',
    placeholder: 'Choose a resident',
    options: (candidates.data ?? [])
      .filter((person) => !onlyPresent || person.status !== 'PENDING_ADMISSION')
      .map((person) => ({
        value: person.id,
        label: [
          person.name,
          person.currentBed ? `now in ${person.currentBed}` : 'no bed',
          ...(person.status === 'ACTIVE' ? [] : [humanise(person.status).toLowerCase()]),
        ].join(' · '),
      })),
  };
  return { field, ready: candidates.isSuccess };
}

export function AllocateDialog({ target, onClose }: { target: BedTarget; onClose: () => void }) {
  const save = useSave();
  const resident = useResidentField(target.bedId, true);
  // A preselected resident can only be shown once the choices have arrived.
  if (target.residentId && !resident.ready) return null;
  return (
    <EntityDialog
      title={`Allocate room ${target.name}`}
      description="A resident who already has a bed is moved. To hold a bed for later, reserve it."
      submitLabel="Allocate bed"
      schema={allocateSchema}
      fields={[
        resident.field,
        { name: 'startsOn', label: 'From', type: 'date' },
        {
          name: 'temporary',
          label: 'Kind of stay',
          type: 'boolean',
          options: [
            { value: 'false', label: 'Long-term' },
            { value: 'true', label: 'Temporary' },
          ],
        },
        {
          name: 'expectedEndOn',
          label: 'Expected to end',
          type: 'date',
          hidden: (values) => String(values.temporary) !== 'true',
        },
        { name: 'reason', label: 'Reason', hint: 'Required when moving from another bed.' },
      ]}
      defaults={{
        bedId: target.bedId,
        residentId: target.residentId ?? null,
        startsOn: target.today,
        temporary: false,
        expectedEndOn: '',
        reason: '',
      }}
      onSubmit={(body) => save('POST', '/accommodation/allocations', body, 'Bed allocated.')}
      onClose={onClose}
    />
  );
}

export function ReserveDialog({ target, onClose }: { target: BedTarget; onClose: () => void }) {
  const save = useSave();
  const resident = useResidentField(target.bedId, false);
  return (
    <EntityDialog
      title={`Reserve room ${target.name}`}
      description="The bed is held from the first to the last date, both included."
      submitLabel="Reserve bed"
      schema={reserveSchema}
      fields={[
        resident.field,
        { name: 'startsOn', label: 'First day', type: 'date' },
        { name: 'endsOn', label: 'Last day', type: 'date' },
        { name: 'note', label: 'Note' },
      ]}
      defaults={{
        bedId: target.bedId,
        residentId: null,
        startsOn: target.today,
        endsOn: '',
        note: '',
      }}
      onSubmit={(body) => save('POST', '/accommodation/reservations', body, 'Bed reserved.')}
      onClose={onClose}
    />
  );
}
