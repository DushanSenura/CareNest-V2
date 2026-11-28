'use client';

import type { FacilityLayout, FloorLayout, RoomSummary, RoomTypeSummary } from '@carenest/types';
import { Badge, Button, Card, EmptyState, Input } from '@carenest/ui';
import { BED_STATUSES, createRoomSchema, ROOM_FEATURES } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { BedDouble, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { EntityDialog } from '@/components/forms/entity-dialog';
import {
  BED_LOOK,
  BedStatusBadge,
  CleaningBadge,
  features,
  useFacilityChoice,
} from '@/features/accommodation/shared';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle } from '@/features/platform/section';
import { choices, FilterSelect } from '@/features/residents/shared';
import { usePageParams } from '@/hooks/use-new-param';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';

function RoomCard({ room }: { room: RoomSummary }) {
  const { href } = useUser();
  return (
    <li>
      <Card className="grid h-full content-start gap-2 p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h4 className="font-semibold">
              <Link
                href={`${href('rooms')}/${room.id}`}
                className="inline-flex min-h-8 items-center text-primary underline"
              >
                Room {room.number}
              </Link>
            </h4>
            <p className="text-xs text-muted-foreground">
              {room.type?.name ?? 'No category'}
              {room.features.length > 0 && ` · ${features(room.features)}`}
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {!room.inService && <Badge tone="danger">Out of service</Badge>}
            {room.cleaningStatus !== 'CLEAN' && <CleaningBadge status={room.cleaningStatus} />}
          </div>
        </div>
        <ul aria-label={`Beds in room ${room.number}`} className="grid gap-1.5">
          {room.beds.map((bed) => (
            <li key={bed.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="min-w-0">
                <span className="font-medium">Bed {bed.label}</span>
                {bed.occupant && (
                  <span className="text-muted-foreground">
                    {' '}
                    · {bed.occupant.resident?.name ?? 'Resident'}
                  </span>
                )}
                {!bed.occupant && bed.reservation && (
                  <span className="text-muted-foreground">
                    {' '}
                    · held from {bed.reservation.startsOn}
                  </span>
                )}
              </span>
              <BedStatusBadge status={bed.status} />
            </li>
          ))}
        </ul>
      </Card>
    </li>
  );
}

function NewRoom({ floor, onClose }: { floor: FloorLayout; onClose: () => void }) {
  const save = useSave();
  const types = useQuery({
    queryKey: ['accommodation', 'room-types'],
    queryFn: ({ signal }) => getData<RoomTypeSummary[]>('/accommodation/room-types', signal),
  });
  return (
    <EntityDialog
      title={`New room on ${floor.name}`}
      submitLabel="Create room"
      schema={createRoomSchema}
      fields={[
        { name: 'number', label: 'Room number' },
        {
          name: 'roomTypeId',
          label: 'Category',
          type: 'select',
          placeholder: 'No category',
          options: (types.data ?? []).map((type) => ({ value: type.id, label: type.name })),
        },
        { name: 'beds', label: 'Number of beds', type: 'number' },
        { name: 'features', label: 'Features', type: 'checks', options: choices(ROOM_FEATURES) },
        { name: 'note', label: 'Note' },
      ]}
      defaults={{
        floorId: floor.id,
        number: '',
        roomTypeId: null,
        beds: 1,
        features: [],
        note: '',
      }}
      onSubmit={(body) => save('POST', '/accommodation/rooms', body, 'Room created.')}
      onClose={onClose}
    />
  );
}

function Rooms() {
  const { can, href } = useUser();
  const { facilityId, picker, places } = useFacilityChoice();
  const [status, setStatus] = useState('');
  const [feature, setFeature] = useState('');
  const params = usePageParams();
  const [typed, setSearch] = useState<string | null>(null);
  const search = typed ?? params.query;
  const [adding, setAdding] = useState<FloorLayout | null>(null);
  const layout = useQuery({
    queryKey: ['accommodation', 'layout', facilityId],
    enabled: !!facilityId,
    queryFn: ({ signal }) =>
      getData<FacilityLayout>(`/accommodation/layout?facilityId=${facilityId}`, signal),
  });
  const matches = (room: RoomSummary) =>
    room.number.toLowerCase().includes(search.trim().toLowerCase()) &&
    (!status || room.beds.some((bed) => bed.status === status)) &&
    (!feature || room.features.includes(feature as RoomSummary['features'][number]));

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageTitle title="Rooms and beds" description="By building and floor, as of today." />
        {can('rooms.manage') && (
          <Button asChild variant="secondary">
            <Link href={href('buildings')}>Buildings and categories</Link>
          </Button>
        )}
      </div>
      <div className="grid gap-3 sm:flex sm:flex-wrap">
        {picker}
        <Input
          type="search"
          className="sm:w-52"
          aria-label="Search by room number"
          placeholder="Search by room number"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <FilterSelect
          label="Bed status"
          all="Any bed status"
          value={status}
          onChange={setStatus}
          options={BED_STATUSES.map((value) => ({ value, label: BED_LOOK[value].label }))}
        />
        <FilterSelect
          label="Feature"
          all="Any feature"
          value={feature}
          onChange={setFeature}
          options={ROOM_FEATURES.map((value) => ({ value, label: humanise(value) }))}
        />
      </div>
      {places.isSuccess && !facilityId ? (
        <EmptyState icon={BedDouble} title="No facility to show" />
      ) : (
        <Loaded query={layout}>
          {(data) =>
            data.buildings.length === 0 ? (
              <EmptyState
                icon={BedDouble}
                title="No buildings recorded"
                description={
                  can('rooms.manage')
                    ? 'Start under Buildings and categories.'
                    : 'Rooms appear here once they are set up.'
                }
              />
            ) : (
              <div className="grid gap-6">
                {data.buildings.map((building) => (
                  <section key={building.id} aria-label={building.name} className="grid gap-3">
                    <h2 className="text-lg font-semibold">
                      {building.name}
                      {building.branch && (
                        <span className="text-sm font-normal text-muted-foreground">
                          {' '}
                          · {building.branch.name}
                        </span>
                      )}
                    </h2>
                    {building.floors.length === 0 && (
                      <p className="text-sm text-muted-foreground">No floors yet.</p>
                    )}
                    {building.floors.map((floor) => {
                      const shown = floor.rooms.filter(matches);
                      return (
                        <div key={floor.id} className="grid gap-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold">{floor.name}</h3>
                            {can('rooms.manage') && (
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`Add room to ${building.name}, ${floor.name}`}
                                onClick={() => setAdding(floor)}
                              >
                                <Plus aria-hidden />
                                Add room
                              </Button>
                            )}
                          </div>
                          {shown.length === 0 ? (
                            <p className="text-sm text-muted-foreground">
                              {floor.rooms.length ? 'No room matches.' : 'No rooms yet.'}
                            </p>
                          ) : (
                            <ul className="grid items-start gap-3 sm:grid-cols-[repeat(auto-fill,minmax(17rem,1fr))]">
                              {shown.map((room) => (
                                <RoomCard key={room.id} room={room} />
                              ))}
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </section>
                ))}
              </div>
            )
          }
        </Loaded>
      )}
      {adding && <NewRoom floor={adding} onClose={() => setAdding(null)} />}
    </div>
  );
}

export default function RoomsPage() {
  return (
    <RequireAccess anyOf={['rooms.read']}>
      <Rooms />
    </RequireAccess>
  );
}
