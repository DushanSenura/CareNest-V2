'use client';

import type { ResidentSummary } from '@carenest/types';
import { Button } from '@carenest/ui';
import { residentActivationSchema } from '@carenest/validation';
import Link from 'next/link';
import { useState } from 'react';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { formatDateTime } from '@/lib/format';
import { placeName } from './shared';

/** Deactivates a resident, or returns a deactivated one. The server decides what is allowed. */
export function ResidentActivation({
  resident,
  size = 'sm',
}: {
  resident: ResidentSummary;
  size?: 'sm' | 'md';
}) {
  const { can } = useUser();
  const save = useSave();
  const [asking, setAsking] = useState(false);
  const deactivated = !!resident.deactivatedAt;
  const allowed = deactivated || !['PENDING_ADMISSION', 'ARCHIVED'].includes(resident.status);
  const { version } = resident;
  if (!allowed || version === undefined || !can('residents.deactivate')) return null;
  const name = `${resident.firstName} ${resident.lastName}`;
  const label = deactivated ? 'Reactivate' : 'Deactivate and archive';
  return (
    <>
      <Button
        variant="secondary"
        size={size}
        aria-label={`${label} ${name}`}
        onClick={() => setAsking(true)}
      >
        {label}
      </Button>
      {asking && (
        <EntityDialog
          title={`${label}: ${name}`}
          description={
            deactivated
              ? 'The resident returns to the Residents page. Assign a room, staff and care again, because none of it is restored.'
              : 'The resident leaves the Residents page and is listed on Admissions. The bed is freed, and staff assignments, care, medication and meals stop. You can reactivate the resident, but these are not restored.'
          }
          submitLabel={label}
          schema={residentActivationSchema}
          fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
          defaults={{ reason: '', version }}
          onSubmit={(body) =>
            save(
              'POST',
              `/residents/${resident.id}/${deactivated ? 'reactivate' : 'deactivate'}`,
              body,
              deactivated ? 'Resident reactivated.' : 'Resident deactivated.',
            )
          }
          onClose={() => setAsking(false)}
        />
      )}
    </>
  );
}

export function DeactivatedResidents() {
  const { href } = useUser();
  return (
    <ResourceList<ResidentSummary>
      title="Deactivated residents"
      headingLevel="h2"
      path="residents"
      searchLabel="Search deactivated residents"
      filters={{ deactivated: 'true' }}
      renderItem={(resident) => (
        <>
          <div className="min-w-0 text-sm">
            <p className="font-medium">
              {resident.firstName} {resident.lastName}
            </p>
            <p className="text-muted-foreground">
              {resident.reference} · {placeName(resident)}
              {resident.deactivatedAt && ` · deactivated ${formatDateTime(resident.deactivatedAt)}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="secondary" size="sm">
              <Link
                href={`${href('residents')}/${resident.id}`}
                aria-label={`View ${resident.firstName} ${resident.lastName}`}
              >
                View
              </Link>
            </Button>
            <ResidentActivation resident={resident} />
          </div>
        </>
      )}
    />
  );
}
