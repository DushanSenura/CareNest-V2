'use client';

import type { ResidentSummary } from '@carenest/types';
import { Button } from '@carenest/ui';
import { RESIDENT_STATUSES } from '@carenest/validation';
import Link from 'next/link';
import { useState } from 'react';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import {
  choices,
  FilterSelect,
  placeName,
  ResidentBadge,
  usePlaces,
} from '@/features/residents/shared';
import { usePageParams } from '@/hooks/use-new-param';

function Residents() {
  const { user, can, href } = useUser();
  const params = usePageParams();
  const places = usePlaces();
  const [facilityId, setFacility] = useState('');
  const [status, setStatus] = useState('');
  const profiles = can('residents.read');
  return (
    <div className="grid gap-3">
      <ResourceList<ResidentSummary>
        key={params.query}
        initialSearch={params.query}
        title={user.assignment.role === 'CAREGIVER' ? 'My residents' : 'Residents'}
        path="residents"
        searchLabel="Search by name or reference"
        filters={{ facilityId, status }}
        filterControls={
          <div className="grid gap-3 sm:flex">
            <FilterSelect
              label="Facility"
              all="All facilities"
              value={facilityId}
              onChange={setFacility}
              options={(places.data ?? []).map((f) => ({ value: f.id, label: f.name }))}
            />
            {profiles && (
              <FilterSelect
                label="Status"
                all="All statuses"
                value={status}
                onChange={setStatus}
                options={choices(RESIDENT_STATUSES)}
              />
            )}
          </div>
        }
        renderItem={(resident) => (
          <>
            <div className="min-w-0 text-sm">
              <p className="font-medium">
                {resident.firstName} {resident.lastName}
                {resident.preferredName && ` (${resident.preferredName})`}
              </p>
              <p className="text-muted-foreground">
                {resident.reference} · {placeName(resident)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <ResidentBadge status={resident.status} />
              {profiles && (
                <Button asChild variant="secondary" size="sm">
                  <Link
                    href={`${href('residents')}/${resident.id}`}
                    aria-label={`View ${resident.firstName} ${resident.lastName}`}
                  >
                    View
                  </Link>
                </Button>
              )}
            </div>
          </>
        )}
      />
      <p className="text-sm text-muted-foreground">
        {!profiles
          ? 'Your role sees the directory of current residents only.'
          : user.assignment.role === 'CAREGIVER'
            ? 'You see the residents currently assigned to you.'
            : 'Residents are added when an admission application is approved.'}
      </p>
    </div>
  );
}

export default function ResidentsPage() {
  return (
    <RequireAccess anyOf={['residents.read', 'residents.read_directory']}>
      <Residents />
    </RequireAccess>
  );
}
