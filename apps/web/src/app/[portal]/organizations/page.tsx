'use client';

import type { OrganizationSummary } from '@carenest/types';
import { Button } from '@carenest/ui';
import { createOrganizationSchema, updateOrganizationSchema } from '@carenest/validation';
import Link from 'next/link';
import { useState } from 'react';
import { usePageParams } from '@/hooks/use-new-param';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import {
  contactDefaults,
  contactFields,
  StatusBadge,
  statusField,
  useSave,
} from '@/features/organizations/shared';

export default function OrganizationsPage() {
  const save = useSave();
  const { href } = useUser();
  const params = usePageParams();
  const [selected, setEditing] = useState<OrganizationSummary | 'new' | null>(null);
  const editing = params.creating === 'organization' ? 'new' : selected;
  const close = () => {
    setEditing(null);
    if (params.creating) params.clear();
  };

  return (
    <RequireAccess anyOf={['organizations.manage']}>
      <ResourceList<OrganizationSummary>
        key={params.query}
        initialSearch={params.query}
        title="Organizations"
        path="organizations"
        searchLabel="Search organizations"
        create={{ label: 'New organization', onClick: () => setEditing('new') }}
        renderItem={(organization) => (
          <>
            <div className="min-w-0 text-sm">
              <p className="font-medium">{organization.name}</p>
              <p className="text-muted-foreground">
                {organization.slug} · {organization.facilityCount} facilities
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={organization.status} />
              <Button asChild variant="secondary" size="sm">
                <Link
                  href={`${href('organizations')}/${organization.id}`}
                  aria-label={`View ${organization.name}`}
                >
                  View
                </Link>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                aria-label={`Edit ${organization.name}`}
                onClick={() => setEditing(organization)}
              >
                Edit
              </Button>
            </div>
          </>
        )}
      />
      {editing === 'new' && (
        <EntityDialog
          title="New organization"
          submitLabel="Create"
          schema={createOrganizationSchema}
          fields={[
            { name: 'name', label: 'Name' },
            {
              name: 'slug',
              label: 'Short identifier',
              hint: 'Lower-case letters, digits and hyphens. Cannot be changed later.',
            },
            ...contactFields,
          ]}
          defaults={{ name: '', slug: '', ...contactDefaults() }}
          onSubmit={(body) => save('POST', '/organizations', body, 'Organization created.')}
          onClose={close}
        />
      )}
      {editing && editing !== 'new' && (
        <EntityDialog
          title="Edit organization"
          submitLabel="Save changes"
          schema={updateOrganizationSchema}
          fields={[{ name: 'name', label: 'Name' }, statusField, ...contactFields]}
          defaults={{
            name: editing.name,
            status: editing.status,
            version: editing.version,
            ...contactDefaults(editing),
          }}
          onSubmit={(body) =>
            save('PATCH', `/organizations/${editing.id}`, body, 'Organization saved.')
          }
          onClose={close}
        />
      )}
    </RequireAccess>
  );
}
