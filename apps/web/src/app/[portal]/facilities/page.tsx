'use client';

import type {
  BranchSummary,
  FacilitySummary,
  OrganizationSettingsView,
  OrganizationSummary,
} from '@carenest/types';
import { useQuery } from '@tanstack/react-query';
import { Button, SelectField } from '@carenest/ui';
import {
  createBranchSchema,
  createFacilitySchema,
  updateBranchSchema,
  updateFacilitySchema,
  FACILITY_KINDS,
} from '@carenest/validation';
import Link from 'next/link';
import { useState } from 'react';
import { usePageParams } from '@/hooks/use-new-param';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { ResourceList, useOptions } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import {
  contactDefaults,
  contactFields,
  StatusBadge,
  statusField,
  useSave,
} from '@/features/organizations/shared';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';

const facilityFields: FieldConfig[] = [
  { name: 'name', label: 'Name' },
  { name: 'timezone', label: 'Time zone', hint: 'For example Asia/Colombo.' },
  {
    name: 'kind',
    label: 'Type of facility',
    type: 'select',
    placeholder: 'Not stated',
    options: FACILITY_KINDS.map((value) => ({ value, label: humanise(value) })),
  },
  { name: 'capacity', label: 'Resident capacity', type: 'number' },
  ...contactFields,
];

export default function FacilitiesPage() {
  return (
    <RequireAccess anyOf={['facilities.read', 'branches.read']}>
      <Facilities />
    </RequireAccess>
  );
}

function Facilities() {
  const { user, can, href } = useUser();
  const save = useSave();
  const settings = useQuery({
    queryKey: ['organization-settings'],
    queryFn: ({ signal }) => getData<OrganizationSettingsView>('/organization-settings', signal),
    enabled: can('facilities.manage') && !!user.assignment.organization,
  });
  const params = usePageParams();
  const [selectedFacility, selectFacility] = useState<FacilitySummary | 'new' | null>(null);
  const [selectedBranch, selectBranch] = useState<BranchSummary | 'new' | null>(null);
  const facility = params.creating === 'facility' ? 'new' : selectedFacility;
  const branch = params.creating === 'branch' ? 'new' : selectedBranch;
  const setFacility = (value: FacilitySummary | 'new' | null) => {
    selectFacility(value);
    if (!value && params.creating) params.clear();
  };
  const setBranch = (value: BranchSummary | 'new' | null) => {
    selectBranch(value);
    if (!value && params.creating) params.clear();
  };
  const [facilityFilter, setFacilityFilter] = useState('');

  // Mirrors the API's rules so that unavailable actions are not offered.
  const organizationWide = !user.assignment.facility && !user.context.facility;
  const canAddFacility = can('facilities.manage') && organizationWide;
  const canAddBranch = can('branches.manage') && !user.assignment.branch && !user.context.branch;
  const ownOrganization = user.assignment.organization;
  const organizations = useOptions<OrganizationSummary>(
    'organizations',
    canAddFacility && !ownOrganization,
  );
  const facilities = useOptions<FacilitySummary>('facilities', can('facilities.read'));
  const facilityOptions = (facilities.data ?? []).map((f) => ({ value: f.id, label: f.name }));

  return (
    <div className="grid gap-8">
      {can('facilities.read') && (
        <ResourceList<FacilitySummary>
          key={params.query}
          initialSearch={params.query}
          title="Facilities"
          path="facilities"
          searchLabel="Search facilities"
          create={
            canAddFacility
              ? { label: 'New facility', onClick: () => setFacility('new') }
              : undefined
          }
          renderItem={(item) => (
            <>
              <div className="min-w-0 text-sm">
                <p className="font-medium">{item.name}</p>
                <p className="text-muted-foreground">
                  {item.code} · {item.organizationName} · {item.timezone}
                  {item.kind ? ` · ${humanise(item.kind)}` : ''}
                </p>
                <p className="text-muted-foreground">
                  {item.branchCount} branches · {item.userCount} role assignments
                  {item.capacity === null ? '' : ` · capacity ${item.capacity}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={item.status} />
                <Button asChild variant="secondary" size="sm">
                  <Link href={`${href('facilities')}/${item.id}`} aria-label={`View ${item.name}`}>
                    View
                  </Link>
                </Button>
                {can('facilities.manage') && (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={`Edit ${item.name}`}
                    onClick={() => setFacility(item)}
                  >
                    Edit
                  </Button>
                )}
              </div>
            </>
          )}
        />
      )}

      {can('branches.read') && (
        <ResourceList<BranchSummary>
          title="Branches"
          headingLevel={can('facilities.read') ? 'h2' : 'h1'}
          path="branches"
          searchLabel="Search branches"
          filters={{ facilityId: facilityFilter }}
          filterControls={
            <SelectField
              label="Facility"
              value={facilityFilter}
              onChange={(event) => setFacilityFilter(event.target.value)}
            >
              <option value="">All facilities</option>
              {facilityOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </SelectField>
          }
          create={
            canAddBranch ? { label: 'New branch', onClick: () => setBranch('new') } : undefined
          }
          renderItem={(item) => (
            <>
              <div className="min-w-0 text-sm">
                <p className="font-medium">{item.name}</p>
                <p className="text-muted-foreground">
                  {item.code} · {item.facilityName} · {item.userCount} role assignments
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={item.status} />
                {can('branches.manage') && (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={`Edit ${item.name}`}
                    onClick={() => setBranch(item)}
                  >
                    Edit
                  </Button>
                )}
              </div>
            </>
          )}
        />
      )}

      {facility === 'new' && (
        <EntityDialog
          title="New facility"
          submitLabel="Create"
          schema={createFacilitySchema}
          fields={[
            ...(ownOrganization
              ? []
              : [
                  {
                    name: 'organizationId',
                    label: 'Organization',
                    type: 'select' as const,
                    placeholder: 'Choose an organization',
                    options: (organizations.data ?? []).map((o) => ({
                      value: o.id,
                      label: o.name,
                    })),
                  },
                ]),
            { name: 'code', label: 'Code', hint: 'Short and unique, for example NORTH.' },
            ...facilityFields,
          ]}
          defaults={{
            organizationId: ownOrganization?.id ?? null,
            code: '',
            name: '',
            timezone:
              settings.data?.defaultTimezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
            kind: null,
            capacity: null,
            ...contactDefaults(),
          }}
          onSubmit={(body) => save('POST', '/facilities', body, 'Facility created.')}
          onClose={() => setFacility(null)}
        />
      )}
      {facility && facility !== 'new' && (
        <EntityDialog
          title="Edit facility"
          submitLabel="Save changes"
          schema={updateFacilitySchema}
          fields={[...(organizationWide ? [statusField] : []), ...facilityFields]}
          defaults={{
            name: facility.name,
            timezone: facility.timezone,
            capacity: facility.capacity,
            kind: facility.kind,
            ...(organizationWide ? { status: facility.status } : {}),
            version: facility.version,
            ...contactDefaults(facility),
          }}
          onSubmit={(body) => save('PATCH', `/facilities/${facility.id}`, body, 'Facility saved.')}
          onClose={() => setFacility(null)}
        />
      )}
      {branch === 'new' && (
        <EntityDialog
          title="New branch"
          submitLabel="Create"
          schema={createBranchSchema}
          fields={[
            {
              name: 'facilityId',
              label: 'Facility',
              type: 'select',
              placeholder: 'Choose a facility',
              options: facilityOptions,
            },
            { name: 'code', label: 'Code' },
            { name: 'name', label: 'Name' },
            ...contactFields,
          ]}
          defaults={{
            facilityId: facilityFilter || (user.assignment.facility?.id ?? null),
            code: '',
            name: '',
            ...contactDefaults(),
          }}
          onSubmit={(body) => save('POST', '/branches', body, 'Branch created.')}
          onClose={() => setBranch(null)}
        />
      )}
      {branch && branch !== 'new' && (
        <EntityDialog
          title="Edit branch"
          submitLabel="Save changes"
          schema={updateBranchSchema}
          fields={[
            { name: 'name', label: 'Name' },
            ...(user.assignment.branch ? [] : [statusField]),
            ...contactFields,
          ]}
          defaults={{
            name: branch.name,
            ...(user.assignment.branch ? {} : { status: branch.status }),
            version: branch.version,
            ...contactDefaults(branch),
          }}
          onSubmit={(body) => save('PATCH', `/branches/${branch.id}`, body, 'Branch saved.')}
          onClose={() => setBranch(null)}
        />
      )}
    </div>
  );
}
