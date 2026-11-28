'use client';

import type { ReservationSummary } from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import { cancelReservationSchema, RESERVATION_STATUSES } from '@carenest/validation';
import Link from 'next/link';
import { useState } from 'react';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { choices, FilterSelect, formatDay } from '@/features/residents/shared';
import { humanise } from '@/lib/format';

function Reservations() {
  const { can, href } = useUser();
  const save = useSave();
  const [status, setStatus] = useState('ACTIVE');
  const [cancelling, setCancelling] = useState<ReservationSummary | null>(null);
  return (
    <div className="grid gap-3">
      <ResourceList<ReservationSummary>
        title="Bed reservations"
        path="accommodation/reservations"
        searchLabel="Search by room number"
        filters={{ status }}
        filterControls={
          <FilterSelect
            label="Status"
            all="All statuses"
            value={status}
            onChange={setStatus}
            options={choices(RESERVATION_STATUSES)}
          />
        }
        renderItem={(item) => {
          const who = item.resident?.name ?? 'Resident';
          return (
            <>
              <div className="min-w-0 text-sm">
                <p className="font-medium">
                  Room {item.room}, bed {item.bed} · {who}
                </p>
                <p className="text-muted-foreground">
                  {item.facility.name} · {formatDay(item.startsOn)} to {formatDay(item.endsOn)}
                  {item.closedReason && ` · ${item.closedReason}`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {item.lapsed ? (
                  <Badge tone="danger">Lapsed</Badge>
                ) : (
                  <Badge tone={item.status === 'ACTIVE' ? 'warning' : 'neutral'}>
                    {humanise(item.status)}
                  </Badge>
                )}
                <Button asChild variant="secondary" size="sm">
                  <Link
                    href={`${href('rooms')}?q=${encodeURIComponent(item.room)}`}
                    aria-label={`Show room ${item.room}`}
                  >
                    Show room
                  </Link>
                </Button>
                {can('rooms.allocate') && item.status === 'ACTIVE' && (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Cancel reservation of room ${item.room}, bed ${item.bed}`}
                    onClick={() => setCancelling(item)}
                  >
                    Cancel
                  </Button>
                )}
              </div>
            </>
          );
        }}
      />
      <p className="text-sm text-muted-foreground">
        Reserve a bed from its room. A reservation is fulfilled when its resident is given the bed.
      </p>
      {cancelling && (
        <EntityDialog
          title="Cancel reservation"
          description={`Room ${cancelling.room}, bed ${cancelling.bed}`}
          submitLabel="Cancel reservation"
          schema={cancelReservationSchema}
          fields={[{ name: 'reason', label: 'Reason' }]}
          defaults={{ reason: '' }}
          onSubmit={(body) =>
            save(
              'POST',
              `/accommodation/reservations/${cancelling.id}/cancel`,
              body,
              'Reservation cancelled.',
            )
          }
          onClose={() => setCancelling(null)}
        />
      )}
    </div>
  );
}

export default function ReservationsPage() {
  return (
    <RequireAccess anyOf={['rooms.read']}>
      <Reservations />
    </RequireAccess>
  );
}
