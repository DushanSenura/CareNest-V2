'use client';

import type { BuildingLayout, FacilityLayout, RoomTypeSummary } from '@carenest/types';
import { Button, EmptyState } from '@carenest/ui';
import {
  createBuildingSchema,
  createFloorSchema,
  createRoomTypeSchema,
  updateBuildingSchema,
  updateRoomTypeSchema,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { Building, Plus } from 'lucide-react';
import { useState } from 'react';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { useFacilityChoice } from '@/features/accommodation/shared';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { StatusBadge, useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { choices } from '@/features/residents/shared';
import { getData } from '@/lib/api';

const typeFields: FieldConfig[] = [
  { name: 'name', label: 'Name' },
  { name: 'description', label: 'Description' },
  { name: 'monthlyRate', label: 'Reference monthly rate' },
  { name: 'currency', label: 'Currency', hint: 'Three letters, for example LKR.' },
];

function Categories() {
  const { can, user } = useUser();
  const save = useSave();
  const [editing, setEditing] = useState<RoomTypeSummary | 'new' | null>(null);
  // Categories apply to the whole organization.
  const manage = can('rooms.manage') && !user.assignment.facility && !user.context.facility;
  const types = useQuery({
    queryKey: ['accommodation', 'room-types'],
    queryFn: ({ signal }) => getData<RoomTypeSummary[]>('/accommodation/room-types', signal),
  });
  return (
    <Panel
      title="Room categories"
      action={
        manage && (
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus aria-hidden />
            New category
          </Button>
        )
      }
    >
      <Loaded query={types}>
        {(items) =>
          items.length === 0 ? (
            <p className="text-sm text-muted-foreground">No categories yet.</p>
          ) : (
            <ul aria-label="Room categories" className="divide-y text-sm">
              {items.map((type) => (
                <li
                  key={type.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <div>
                    <p className="font-medium">{type.name}</p>
                    <p className="text-muted-foreground">
                      {type.rooms} rooms
                      {type.monthlyRate && ` · ${type.currency} ${type.monthlyRate} a month`}
                      {type.description && ` · ${type.description}`}
                    </p>
                  </div>
                  {manage && (
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Edit category ${type.name}`}
                      onClick={() => setEditing(type)}
                    >
                      Edit
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      <p className="mt-2 text-xs text-muted-foreground">
        Rates are for reference. Nothing is billed from them yet.
      </p>
      {editing && (
        <EntityDialog
          title={editing === 'new' ? 'New category' : 'Edit category'}
          submitLabel="Save category"
          schema={editing === 'new' ? createRoomTypeSchema : updateRoomTypeSchema}
          fields={typeFields}
          defaults={
            editing === 'new'
              ? { name: '', description: '', monthlyRate: '', currency: '' }
              : {
                  name: editing.name,
                  description: editing.description ?? '',
                  monthlyRate: editing.monthlyRate ?? '',
                  currency: editing.currency ?? '',
                  version: editing.version,
                }
          }
          onSubmit={(body) =>
            editing === 'new'
              ? save('POST', '/accommodation/room-types', body, 'Category created.')
              : save('PATCH', `/accommodation/room-types/${editing.id}`, body, 'Category saved.')
          }
          onClose={() => setEditing(null)}
        />
      )}
    </Panel>
  );
}

function Buildings() {
  const { can } = useUser();
  const save = useSave();
  const { facilityId, picker, places } = useFacilityChoice();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<BuildingLayout | null>(null);
  const [floorFor, setFloorFor] = useState<BuildingLayout | null>(null);
  const manage = can('rooms.manage');
  const branches = places.data?.find((f) => f.id === facilityId)?.branches ?? [];
  const layout = useQuery({
    queryKey: ['accommodation', 'layout', facilityId],
    enabled: !!facilityId,
    queryFn: ({ signal }) =>
      getData<FacilityLayout>(`/accommodation/layout?facilityId=${facilityId}`, signal),
  });
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageTitle title="Buildings and categories" />
        <div className="flex flex-wrap gap-3">
          {picker}
          {manage && facilityId && (
            <Button onClick={() => setCreating(true)}>
              <Plus aria-hidden />
              New building
            </Button>
          )}
        </div>
      </div>
      {facilityId && (
        <Loaded query={layout}>
          {(data) =>
            data.buildings.length === 0 ? (
              <EmptyState icon={Building} title="No buildings recorded" />
            ) : (
              <div className="grid items-start gap-4 lg:grid-cols-2">
                {data.buildings.map((building) => (
                  <Panel
                    key={building.id}
                    title={`${building.name} (${building.code})`}
                    action={<StatusBadge status={building.status} />}
                  >
                    <ul aria-label={`Floors of ${building.name}`} className="divide-y text-sm">
                      {building.floors.map((floor) => (
                        <li key={floor.id} className="flex justify-between gap-2 py-1.5">
                          <span>
                            {floor.name} · level {floor.level}
                          </span>
                          <span className="text-muted-foreground">{floor.rooms.length} rooms</span>
                        </li>
                      ))}
                    </ul>
                    {building.floors.length === 0 && (
                      <p className="text-sm text-muted-foreground">No floors yet.</p>
                    )}
                    {manage && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`Add floor to ${building.name}`}
                          onClick={() => setFloorFor(building)}
                        >
                          Add floor
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Edit ${building.name}`}
                          onClick={() => setEditing(building)}
                        >
                          Edit
                        </Button>
                      </div>
                    )}
                  </Panel>
                ))}
              </div>
            )
          }
        </Loaded>
      )}
      <Categories />
      {creating && (
        <EntityDialog
          title="New building"
          submitLabel="Create building"
          schema={createBuildingSchema}
          fields={[
            { name: 'code', label: 'Code' },
            { name: 'name', label: 'Name' },
            {
              name: 'branchId',
              label: 'Branch',
              type: 'select',
              placeholder: 'Whole facility',
              options: branches.map((branch) => ({ value: branch.id, label: branch.name })),
            },
          ]}
          defaults={{ facilityId, code: '', name: '', branchId: null }}
          onSubmit={(body) => save('POST', '/accommodation/buildings', body, 'Building created.')}
          onClose={() => setCreating(false)}
        />
      )}
      {editing && (
        <EntityDialog
          title="Edit building"
          submitLabel="Save changes"
          schema={updateBuildingSchema}
          fields={[
            { name: 'name', label: 'Name' },
            {
              name: 'status',
              label: 'Status',
              type: 'select',
              options: choices(['ACTIVE', 'INACTIVE']),
            },
          ]}
          defaults={{ name: editing.name, status: editing.status, version: editing.version }}
          onSubmit={(body) =>
            save('PATCH', `/accommodation/buildings/${editing.id}`, body, 'Building saved.')
          }
          onClose={() => setEditing(null)}
        />
      )}
      {floorFor && (
        <EntityDialog
          title={`New floor in ${floorFor.name}`}
          submitLabel="Add floor"
          schema={createFloorSchema}
          fields={[
            { name: 'name', label: 'Name' },
            { name: 'level', label: 'Level', type: 'number', hint: 'Ground floor is 0.' },
          ]}
          defaults={{
            buildingId: floorFor.id,
            name: '',
            level: floorFor.floors.length
              ? Math.max(...floorFor.floors.map((f) => f.level)) + 1
              : 0,
          }}
          onSubmit={(body) => save('POST', '/accommodation/floors', body, 'Floor added.')}
          onClose={() => setFloorFor(null)}
        />
      )}
    </div>
  );
}

export default function BuildingsPage() {
  return (
    <RequireAccess anyOf={['rooms.read']}>
      <Buildings />
    </RequireAccess>
  );
}
