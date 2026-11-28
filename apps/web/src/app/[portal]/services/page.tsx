'use client';

import type { FacilityServiceSummary } from '@carenest/types';
import { Button } from '@carenest/ui';
import { createServiceSchema, SERVICE_CATEGORIES, updateServiceSchema } from '@carenest/validation';
import { useState } from 'react';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { StatusBadge, useSave } from '@/features/organizations/shared';
import { choices, FilterSelect, usePlaceFields, usePlaces } from '@/features/residents/shared';
import { humanise } from '@/lib/format';

const shared: FieldConfig[] = [
  { name: 'name', label: 'Name' },
  { name: 'category', label: 'Category', type: 'select', options: choices(SERVICE_CATEGORIES) },
  { name: 'description', label: 'Description' },
];

function Services() {
  const { can, user } = useUser();
  const save = useSave();
  const places = usePlaces();
  const place = usePlaceFields();
  const [facilityId, setFacility] = useState('');
  const [editing, setEditing] = useState<FacilityServiceSummary | 'new' | null>(null);
  // A service belongs to the whole facility, beyond a branch-scoped role.
  const manage = can('facilities.manage') && !user.assignment.branch;
  const [facilityField] = place.fields;
  return (
    <>
      <ResourceList<FacilityServiceSummary>
        title="Facility services"
        path="operations/services"
        searchLabel="Search services"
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
        create={manage ? { label: 'New service', onClick: () => setEditing('new') } : undefined}
        renderItem={(service) => (
          <>
            <div className="min-w-0 text-sm">
              <p className="font-medium">{service.name}</p>
              <p className="text-muted-foreground">
                {humanise(service.category)} · {service.facility.name}
                {service.description && ` · ${service.description}`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={service.status} />
              {manage && (
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`Edit ${service.name}`}
                  onClick={() => setEditing(service)}
                >
                  Edit
                </Button>
              )}
            </div>
          </>
        )}
      />
      {editing === 'new' && place.ready && facilityField && (
        <EntityDialog
          title="New service"
          submitLabel="Add service"
          schema={createServiceSchema}
          fields={[{ ...facilityField, resets: undefined }, ...shared]}
          defaults={{
            facilityId: place.defaults.facilityId,
            name: '',
            category: 'PERSONAL_CARE',
            description: '',
          }}
          onSubmit={(body) => save('POST', '/operations/services', body, 'Service added.')}
          onClose={() => setEditing(null)}
        />
      )}
      {editing && editing !== 'new' && (
        <EntityDialog
          title="Edit service"
          submitLabel="Save changes"
          schema={updateServiceSchema}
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
            name: editing.name,
            category: editing.category,
            description: editing.description ?? '',
            status: editing.status,
            version: editing.version,
          }}
          onSubmit={(body) =>
            save('PATCH', `/operations/services/${editing.id}`, body, 'Service saved.')
          }
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

export default function ServicesPage() {
  return (
    <RequireAccess anyOf={['facilities.read', 'branches.read']}>
      <Services />
    </RequireAccess>
  );
}
