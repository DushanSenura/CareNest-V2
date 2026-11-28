'use client';

import type { BedSummary, RoomDetail, RoomTypeSummary } from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import {
  addBedSchema,
  BED_CONDITIONS,
  bedConditionSchema,
  CLEANING_STATUSES,
  cleaningSchema,
  endAllocationSchema,
  INSPECTION_OUTCOMES,
  inspectionSchema,
  ROOM_FEATURES,
  updateRoomSchema,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/forms/confirm-dialog';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { AllocateDialog, ReserveDialog } from '@/features/accommodation/bed-dialogs';
import { BedStatusBadge, CleaningBadge, features, StayList } from '@/features/accommodation/shared';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { choices, Facts, formatDay } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';

type BedAction = 'allocate' | 'reserve' | 'end' | 'condition' | 'remove';

function Beds({ room }: { room: RoomDetail }) {
  const { can } = useUser();
  const save = useSave();
  const [open, setOpen] = useState<{ bed: BedSummary; action: BedAction } | null>(null);
  const [adding, setAdding] = useState(false);
  const close = () => setOpen(null);
  const allocate = can('rooms.allocate');
  const condition = can('rooms.manage') || can('maintenance.manage');
  const target = open && {
    bedId: open.bed.id,
    name: `${room.number}, bed ${open.bed.label}`,
    today: room.today,
  };
  return (
    <Panel
      title="Beds"
      action={
        can('rooms.manage') && (
          <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>
            Add bed
          </Button>
        )
      }
    >
      <ul aria-label="Beds" className="divide-y">
        {room.beds.map((bed) => {
          const usable = bed.condition === 'IN_SERVICE' && room.inService;
          const button = (action: BedAction, text: string) => (
            <Button
              variant="secondary"
              size="sm"
              aria-label={`${text}, bed ${bed.label}`}
              onClick={() => setOpen({ bed, action })}
            >
              {text}
            </Button>
          );
          return (
            <li key={bed.id} className="grid gap-2 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">Bed {bed.label}</span>
                <BedStatusBadge status={bed.status} />
              </div>
              <div className="text-sm text-muted-foreground">
                {bed.occupant && (
                  <p>
                    {bed.occupant.resident?.name ?? 'Occupied'} since{' '}
                    {formatDay(bed.occupant.since)}
                    {bed.occupant.temporary &&
                      bed.occupant.expectedEndOn &&
                      ` · temporary until ${formatDay(bed.occupant.expectedEndOn)}`}
                  </p>
                )}
                {bed.reservation && (
                  <p>
                    Reserved {formatDay(bed.reservation.startsOn)} to{' '}
                    {formatDay(bed.reservation.endsOn)}
                    {bed.reservation.resident && ` for ${bed.reservation.resident.name}`}
                  </p>
                )}
                {bed.conditionNote && <p>{bed.conditionNote}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {allocate && usable && !bed.occupant && button('allocate', 'Allocate')}
                {allocate && usable && button('reserve', 'Reserve')}
                {allocate && bed.occupant && button('end', 'End stay')}
                {condition && !bed.occupant && button('condition', 'Change condition')}
                {can('rooms.manage') && !bed.occupant && button('remove', 'Remove')}
              </div>
            </li>
          );
        })}
      </ul>
      {open?.action === 'allocate' && target && <AllocateDialog target={target} onClose={close} />}
      {open?.action === 'reserve' && target && <ReserveDialog target={target} onClose={close} />}
      {open?.action === 'end' && open.bed.occupant && (
        <EntityDialog
          title={`End the stay in bed ${open.bed.label}`}
          description="The room is marked for cleaning."
          submitLabel="End stay"
          schema={endAllocationSchema}
          fields={[
            { name: 'endedOn', label: 'Bed free from', type: 'date' },
            { name: 'reason', label: 'Reason' },
          ]}
          defaults={{ endedOn: room.today, reason: '' }}
          onSubmit={(body) =>
            save(
              'POST',
              `/accommodation/allocations/${open.bed.occupant!.allocationId}/end`,
              body,
              'Stay ended.',
            )
          }
          onClose={close}
        />
      )}
      {open?.action === 'condition' && (
        <EntityDialog
          title={`Condition of bed ${open.bed.label}`}
          submitLabel="Save condition"
          schema={bedConditionSchema}
          fields={[
            {
              name: 'condition',
              label: 'Condition',
              type: 'select',
              options: choices(BED_CONDITIONS),
            },
            { name: 'note', label: 'Note' },
          ]}
          defaults={{
            condition: open.bed.condition,
            note: open.bed.conditionNote ?? '',
            version: open.bed.version,
          }}
          onSubmit={(body) =>
            save('POST', `/accommodation/beds/${open.bed.id}/condition`, body, 'Condition saved.')
          }
          onClose={close}
        />
      )}
      {open?.action === 'remove' && (
        <ConfirmDialog
          title={`Remove bed ${open.bed.label}?`}
          description="Its history is kept."
          action="Remove bed"
          onConfirm={() =>
            save(
              'DELETE',
              `/accommodation/beds/${open.bed.id}?version=${open.bed.version}`,
              undefined,
              'Bed removed.',
            )
          }
          onClose={close}
        />
      )}
      {adding && (
        <EntityDialog
          title="Add bed"
          submitLabel="Add bed"
          schema={addBedSchema}
          fields={[{ name: 'label', label: 'Bed label', hint: 'For example C.' }]}
          defaults={{ label: '' }}
          onSubmit={(body) =>
            save('POST', `/accommodation/rooms/${room.id}/beds`, body, 'Bed added.')
          }
          onClose={() => setAdding(false)}
        />
      )}
    </Panel>
  );
}

function Room({ room }: { room: RoomDetail }) {
  const { can } = useUser();
  const save = useSave();
  const [open, setOpen] = useState<'edit' | 'cleaning' | 'inspect' | null>(null);
  const close = () => setOpen(null);
  const manage = can('rooms.manage');
  const clean = manage || can('rooms.allocate') || can('maintenance.manage');
  const inspect = manage || can('maintenance.manage');
  const types = useQuery({
    queryKey: ['accommodation', 'room-types'],
    enabled: manage,
    queryFn: ({ signal }) => getData<RoomTypeSummary[]>('/accommodation/room-types', signal),
  });
  const base = `/accommodation/rooms/${room.id}`;
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle
            title={`Room ${room.number}`}
            description={`${room.facility.name} · ${room.building.name} · ${room.floor}`}
          />
          <CleaningBadge status={room.cleaningStatus} />
          {!room.inService && <Badge tone="danger">Out of service</Badge>}
        </div>
        <div className="flex flex-wrap gap-2">
          {manage && (
            <Button variant="secondary" onClick={() => setOpen('edit')}>
              Edit room
            </Button>
          )}
          {clean && (
            <Button variant="secondary" onClick={() => setOpen('cleaning')}>
              Cleaning status
            </Button>
          )}
          {inspect && (
            <Button variant="secondary" onClick={() => setOpen('inspect')}>
              Record inspection
            </Button>
          )}
        </div>
      </div>
      <Panel title="Details">
        <Facts
          items={[
            ['Category', room.type?.name],
            ['Features', features(room.features)],
            ['Note', room.note],
          ]}
        />
      </Panel>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Beds room={room} />
        <div className="grid gap-4">
          <Panel title="Inspections">
            {room.inspections.length === 0 ? (
              <p className="text-sm text-muted-foreground">No inspections recorded.</p>
            ) : (
              <ul aria-label="Inspections" className="divide-y text-sm">
                {room.inspections.map((item) => (
                  <li key={item.id} className="py-2">
                    <p className="font-medium">
                      {humanise(item.outcome)} · {formatDay(item.inspectedOn)}
                    </p>
                    <p className="text-muted-foreground">
                      {item.inspectedBy}
                      {item.notes && ` · ${item.notes}`}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Stay history">
            <StayList stays={room.history} label="Stay history" showResident />
          </Panel>
        </div>
      </div>
      {open === 'edit' && (
        <EntityDialog
          title="Edit room"
          submitLabel="Save changes"
          schema={updateRoomSchema}
          fields={[
            { name: 'number', label: 'Room number' },
            {
              name: 'roomTypeId',
              label: 'Category',
              type: 'select',
              placeholder: 'No category',
              options: (types.data ?? []).map((type) => ({ value: type.id, label: type.name })),
            },
            {
              name: 'inService',
              label: 'In service',
              type: 'boolean',
              options: [
                { value: 'true', label: 'Yes' },
                { value: 'false', label: 'No' },
              ],
            },
            {
              name: 'features',
              label: 'Features',
              type: 'checks',
              options: choices(ROOM_FEATURES),
            },
            { name: 'note', label: 'Note' },
          ]}
          defaults={{
            number: room.number,
            roomTypeId: room.type?.id ?? null,
            inService: room.inService,
            features: room.features,
            note: room.note ?? '',
            version: room.version,
          }}
          onSubmit={(body) => save('PATCH', base, body, 'Room saved.')}
          onClose={close}
        />
      )}
      {open === 'cleaning' && (
        <EntityDialog
          title="Cleaning status"
          submitLabel="Save status"
          schema={cleaningSchema}
          fields={[
            {
              name: 'cleaningStatus',
              label: 'Status',
              type: 'select',
              options: choices(CLEANING_STATUSES),
            },
          ]}
          defaults={{ cleaningStatus: room.cleaningStatus, version: room.version }}
          onSubmit={(body) => save('POST', `${base}/cleaning`, body, 'Cleaning status saved.')}
          onClose={close}
        />
      )}
      {open === 'inspect' && (
        <EntityDialog
          title="Record inspection"
          description="Inspection records cannot be changed afterwards."
          submitLabel="Save inspection"
          schema={inspectionSchema}
          fields={[
            { name: 'inspectedOn', label: 'Date', type: 'date' },
            {
              name: 'outcome',
              label: 'Outcome',
              type: 'select',
              options: choices(INSPECTION_OUTCOMES),
            },
            { name: 'notes', label: 'Notes', type: 'textarea' },
          ]}
          defaults={{ inspectedOn: room.today, outcome: 'PASSED', notes: '' }}
          onSubmit={(body) => save('POST', `${base}/inspections`, body, 'Inspection recorded.')}
          onClose={close}
        />
      )}
    </>
  );
}

function RoomLoader() {
  const { id } = useParams<{ id: string }>();
  const { href } = useUser();
  const room = useQuery({
    queryKey: ['accommodation', 'room', id],
    queryFn: ({ signal }) => getData<RoomDetail>(`/accommodation/rooms/${id}`, signal),
  });
  return (
    <div className="grid gap-4">
      <Link
        href={href('rooms')}
        className="flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All rooms
      </Link>
      <Loaded query={room}>{(data) => <Room room={data} />}</Loaded>
    </div>
  );
}

export default function RoomPage() {
  return (
    <RequireAccess anyOf={['rooms.read']}>
      <RoomLoader />
    </RequireAccess>
  );
}
