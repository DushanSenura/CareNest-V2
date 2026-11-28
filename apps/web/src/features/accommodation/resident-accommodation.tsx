'use client';

import type { ResidentAccommodation } from '@carenest/types';
import { Badge } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { useUser } from '@/features/auth/session';
import { Loaded, Panel, PanelLink } from '@/features/platform/section';
import { formatDay } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';
import { StayList } from './shared';

export function ResidentAccommodationPanel({ residentId }: { residentId: string }) {
  const { can, href } = useUser();
  const query = useQuery({
    queryKey: ['accommodation', 'resident', residentId],
    queryFn: ({ signal }) =>
      getData<ResidentAccommodation>(`/accommodation/residents/${residentId}`, signal),
  });
  return (
    <Panel
      title="Accommodation"
      action={can('rooms.read') && <PanelLink href={href('rooms')}>Rooms and beds</PanelLink>}
    >
      <Loaded query={query}>
        {({ current, history, reservations }) => (
          <div className="grid gap-4">
            <p className="text-sm font-medium">
              {current
                ? `Room ${current.room}, bed ${current.bed} since ${formatDay(current.startsOn)}`
                : 'No bed allocated'}
            </p>
            {reservations.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold">Reservations</h3>
                <ul aria-label="Reservations" className="divide-y text-sm">
                  {reservations.map((item) => (
                    <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2">
                      <span>
                        Room {item.room}, bed {item.bed} · {formatDay(item.startsOn)} to{' '}
                        {formatDay(item.endsOn)}
                      </span>
                      <Badge tone={item.lapsed ? 'danger' : 'neutral'}>
                        {item.lapsed ? 'Lapsed' : humanise(item.status)}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div>
              <h3 className="text-sm font-semibold">Stays</h3>
              <StayList stays={history} label="Stays" />
            </div>
          </div>
        )}
      </Loaded>
    </Panel>
  );
}
