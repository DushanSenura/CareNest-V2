'use client';

import type { OrganizationSummary } from '@carenest/types';
import { Button } from '@carenest/ui';
import { organizationProfileSchema } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import {
  contactDefaults,
  contactFields,
  StatusBadge,
  useSave,
} from '@/features/organizations/shared';
import { OrganizationSettingsPanel } from '@/features/organizations/settings';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { Facts } from '@/features/residents/shared';
import { getData } from '@/lib/api';

function Profile() {
  const { user, can } = useUser();
  const save = useSave();
  const [editing, setEditing] = useState(false);
  const organization = useQuery({
    queryKey: ['organizations', 'profile'],
    queryFn: ({ signal }) => getData<OrganizationSummary>('/operations/organization', signal),
  });
  return (
    <div className="grid gap-4">
      <PageTitle title="Organization profile" />
      <Loaded query={organization}>
        {(data) => (
          <Panel
            title={data.name}
            action={
              !user.assignment.facility && (
                <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                  Edit profile
                </Button>
              )
            }
          >
            <div className="mb-3">
              <StatusBadge status={data.status} />
            </div>
            <Facts
              items={[
                ['Identifier', data.slug],
                ['Facilities', data.facilityCount.toString()],
                ['Address', data.addressLine],
                ['Contact email', data.contactEmail],
                ['Contact phone', data.contactPhone],
              ]}
            />
            {editing && (
              <EntityDialog
                title="Edit organization profile"
                submitLabel="Save profile"
                schema={organizationProfileSchema}
                fields={[{ name: 'name', label: 'Name' }, ...contactFields]}
                defaults={{ name: data.name, ...contactDefaults(data), version: data.version }}
                onSubmit={(body) =>
                  save('PATCH', '/operations/organization', body, 'Organization saved.')
                }
                onClose={() => setEditing(false)}
              />
            )}
          </Panel>
        )}
      </Loaded>
      {can('facilities.manage') && !user.assignment.facility && <OrganizationSettingsPanel />}
    </div>
  );
}

export default function OrganizationProfilePage() {
  return (
    <RequireAccess anyOf={['organization_profile.manage']}>
      <Profile />
    </RequireAccess>
  );
}
