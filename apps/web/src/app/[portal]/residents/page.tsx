'use client';

import type { ResidentSummary } from '@carenest/types';
import { Button } from '@carenest/ui';
import { RESIDENT_STATUSES } from '@carenest/validation';
import { UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { ResidentActivation } from '@/features/residents/activation';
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
  const [mine, setMine] = useState('');
  const profiles = can('residents.read');
  const caregiver = user.assignment.role === 'CAREGIVER';
  return (
    <div className="grid gap-3">
      {can('residents.register') && (
        <Button asChild className="justify-self-start">
          <Link href={`${href('residents')}/register`}>
            <UserPlus aria-hidden />
            Register resident
          </Link>
        </Button>
      )}
      <ResourceList<ResidentSummary>
        key={params.query}
        initialSearch={params.query}
        title="Residents"
        path="residents"
        searchLabel="Search by name or reference"
        filters={{ facilityId, status, reach: caregiver && !mine ? 'all' : undefined }}
        filterControls={
          <div className="grid gap-3 sm:flex">
            {caregiver && (
              <FilterSelect
                label="Assignment"
                all="All residents"
                value={mine}
                onChange={setMine}
                options={[{ value: 'mine', label: 'Assigned to me' }]}
              />
            )}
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
                {resident.room && ` · Room ${resident.room}`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ResidentBadge status={resident.status} />
              {resident.assigned === false && (
                <span className="text-sm text-muted-foreground">View only · not assigned</span>
              )}
              {profiles && resident.assigned !== false && (
                <Button asChild variant="secondary" size="sm">
                  <Link
                    href={`${href('residents')}/${resident.id}`}
                    aria-label={`View ${resident.firstName} ${resident.lastName}`}
                  >
                    View
                  </Link>
                </Button>
              )}
              {profiles && resident.assigned !== false && (
                <ResidentActivation resident={resident} />
              )}
            </div>
          </>
        )}
      />
      <p className="text-sm text-muted-foreground">
        {!profiles
          ? 'Your role sees the directory of current residents only.'
          : caregiver
            ? 'You can open records only for residents assigned to you. Others show basic details.'
            : 'Residents appear here once a registration or admission application is submitted. Drafts are on the Admissions page.'}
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
