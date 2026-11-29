'use client';

import type { TransportReport } from '@carenest/types';
import { Figures } from '@/components/dashboard/figures';
import { DateRangeReport } from '@/components/dashboard/date-range-report';
import { RequireAccess } from '@/features/auth/require-access';
import { Panel } from '@/features/platform/section';
import { humanise } from '@/lib/format';

export default function Page() {
  return (
    <RequireAccess anyOf={['transportation.read', 'transportation.manage']}>
      <DateRangeReport<TransportReport>
        title="Transport reports"
        description="Trips, distance and running costs for the period."
        endpoint="/transport/report"
        queryKey="transport"
      >
        {(data) => (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Panel title="Trips">
              {data.trips.length === 0 ? (
                <p className="text-sm">No trips in this period.</p>
              ) : (
                <Figures items={data.trips.map((row) => [humanise(row.status), row.count])} />
              )}
            </Panel>
            <Panel title="Distance and cost">
              <dl className="grid grid-cols-3 gap-3 text-sm">
                <div>
                  <dt className="text-muted-foreground">Distance recorded</dt>
                  <dd className="text-xl font-semibold">{data.distance}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Fuel (litres)</dt>
                  <dd className="text-xl font-semibold">{data.litres}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Costs logged</dt>
                  <dd className="text-xl font-semibold">{data.cost}</dd>
                </div>
              </dl>
            </Panel>
          </div>
        )}
      </DateRangeReport>
    </RequireAccess>
  );
}
