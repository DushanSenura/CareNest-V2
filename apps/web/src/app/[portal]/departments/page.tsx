'use client';

import type { DepartmentSummary, Named } from '@carenest/types';
import { Button } from '@carenest/ui';
import { createDepartmentSchema, updateDepartmentSchema } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { StatusBadge, useSave } from '@/features/organizations/shared';
import {
  choices,
  FilterSelect,
  placeName,
  usePlaceFields,
  usePlaces,
} from '@/features/residents/shared';
import { getData } from '@/lib/api';

function DepartmentDialog({
  department,
  onClose,
}: {
  department: DepartmentSummary | null;
  onClose: () => void;
}) {
  const save = useSave();
  const place = usePlaceFields();
  const [facilityId, setFacility] = useState(department?.facility.id ?? '');
  const chosen = facilityId || place.defaults.facilityId || '';
  const staff = useQuery({
    queryKey: ['operations', 'staff', chosen],
    enabled: !!chosen,
    queryFn: ({ signal }) => getData<Named[]>(`/operations/facilities/${chosen}/staff`, signal),
  });
  if (!place.ready) return null;
  const shared: FieldConfig[] = [
    { name: 'name', label: 'Name' },
    { name: 'description', label: 'Description' },
    {
      name: 'headUserId',
      label: 'Head of department',
      type: 'select',
      placeholder: 'Not appointed',
      options: (values) => {
        const selected = (values.facilityId as string | undefined) ?? '';
        if (selected && selected !== facilityId) queueMicrotask(() => setFacility(selected));
        return (staff.data ?? []).map((person) => ({ value: person.id, label: person.name }));
      },
    },
  ];
  return department ? (
    <EntityDialog
      title="Edit department"
      submitLabel="Save changes"
      schema={updateDepartmentSchema}
      fields={[
        ...shared,
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          options: choices(['ACTIVE', 'INACTIVE']),
        },
      ]}
      defaults={{
        name: department.name,
        description: department.description ?? '',
        headUserId: department.head?.id ?? null,
        status: department.status,
        version: department.version,
      }}
      onSubmit={(body) =>
        save('PATCH', `/operations/departments/${department.id}`, body, 'Department saved.')
      }
      onClose={onClose}
    />
  ) : (
    <EntityDialog
      title="New department"
      submitLabel="Create department"
      schema={createDepartmentSchema}
      fields={[...place.fields, { name: 'code', label: 'Code' }, ...shared]}
      defaults={{ ...place.defaults, code: '', name: '', description: '', headUserId: null }}
      onSubmit={(body) => save('POST', '/operations/departments', body, 'Department created.')}
      onClose={onClose}
    />
  );
}

function Departments() {
  const { can, user } = useUser();
  const places = usePlaces();
  const [facilityId, setFacility] = useState('');
  const [editing, setEditing] = useState<DepartmentSummary | 'new' | null>(null);
  const manage = can('facilities.manage');
  const ownBranch = user.assignment.branch?.id;
  return (
    <>
      <ResourceList<DepartmentSummary>
        title="Departments"
        path="operations/departments"
        searchLabel="Search departments"
        filters={{ facilityId }}
        filterControls={
          <FilterSelect
            label="Facility"
            all="All facilities"
            value={facilityId}
            onChange={setFacility}
            options={(places.data ?? []).map((f) => ({ value: f.id, label: f.name }))}
          />
        }
        create={manage ? { label: 'New department', onClick: () => setEditing('new') } : undefined}
        renderItem={(department) => (
          <>
            <div className="min-w-0 text-sm">
              <p className="font-medium">{department.name}</p>
              <p className="text-muted-foreground">
                {department.code} · {placeName(department)} ·{' '}
                {department.head ? `Head: ${department.head.name}` : 'No head appointed'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={department.status} />
              {manage && (!ownBranch || department.branch?.id === ownBranch) && (
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`Edit ${department.name}`}
                  onClick={() => setEditing(department)}
                >
                  Edit
                </Button>
              )}
            </div>
          </>
        )}
      />
      {editing && (
        <DepartmentDialog
          department={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

export default function DepartmentsPage() {
  return (
    <RequireAccess anyOf={['facilities.read', 'branches.read']}>
      <Departments />
    </RequireAccess>
  );
}
