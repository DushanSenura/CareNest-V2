'use client';

import type { ApplicationSummary } from '@carenest/types';
import { Button } from '@carenest/ui';
import { APPLICATION_STATUSES } from '@carenest/validation';
import Link from 'next/link';
import { useState } from 'react';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { DeactivatedResidents } from '@/features/residents/activation';
import { NewApplicationDialog } from '@/features/residents/application-form';
import {
  ApplicationBadge,
  choices,
  FilterSelect,
  formatDay,
  placeName,
} from '@/features/residents/shared';
import { usePageParams } from '@/hooks/use-new-param';

function Applications() {
  const { can, href } = useUser();
  const params = usePageParams();
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  const open = creating || params.creating === 'application';
  return (
    <div className="grid gap-8">
      <ResourceList<ApplicationSummary>
        title="Admission applications"
        path="admissions/applications"
        searchLabel="Search by name or reference"
        filters={{ status }}
        filterControls={
          <FilterSelect
            label="Status"
            all="All statuses"
            value={status}
            onChange={setStatus}
            options={choices(APPLICATION_STATUSES)}
          />
        }
        create={
          can('admissions.create')
            ? { label: 'New application', onClick: () => setCreating(true) }
            : undefined
        }
        renderItem={(application) => (
          <>
            <div className="min-w-0 text-sm">
              <p className="font-medium">
                {application.firstName} {application.lastName}
              </p>
              <p className="text-muted-foreground">
                {application.reference} · {placeName(application)}
                {application.requestedStartOn &&
                  ` · from ${formatDay(application.requestedStartOn)}`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <ApplicationBadge status={application.status} />
              <Button asChild variant="secondary" size="sm">
                <Link
                  href={`${href('admissions')}/${application.id}`}
                  aria-label={`Open ${application.reference}`}
                >
                  Open
                </Link>
              </Button>
            </div>
          </>
        )}
      />
      {can('residents.read') && <DeactivatedResidents />}
      {open && can('admissions.create') && (
        <NewApplicationDialog
          onClose={() => {
            setCreating(false);
            if (params.creating) params.clear();
          }}
        />
      )}
    </div>
  );
}

export default function AdmissionsPage() {
  return (
    <RequireAccess anyOf={['admissions.read']}>
      <Applications />
    </RequireAccess>
  );
}
