'use client';

import type { MaintenanceReport } from '@carenest/types';
import { Figures } from '@/components/dashboard/figures';
import { DateRangeReport } from '@/components/dashboard/date-range-report';
import { RequireAccess } from '@/features/auth/require-access';
import { Panel } from '@/features/platform/section';
import { humanise } from '@/lib/format';

export default function Page() {
  return (
    <RequireAccess anyOf={['maintenance.read', 'maintenance.manage']}>
      <DateRangeReport<MaintenanceReport>
        title="Maintenance reports"
        description="Requests, completed work and recorded costs for the period."
        endpoint="/maintenance/report"
        queryKey="maintenance"
      >
        {(data) => (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Panel title="Work">
              <Figures
                items={[
                  ['Problems reported', data.raised],
                  ['Work completed', data.completed],
                  ['Completed on time', data.onTime],
                  ...data.byKind.map((row): [string, number] => [humanise(row.kind), row.count]),
                ]}
              />
            </Panel>
            <Panel title="Recorded costs">
              <ul aria-label="Recorded costs" className="divide-y text-sm">
                {data.costs.map((row) => (
                  <li key={row.currency} className="flex justify-between gap-2 py-2">
                    <span>{row.currency}</span>
                    <span className="font-medium">{row.amount}</span>
                  </li>
                ))}
                {data.costs.length === 0 && <li className="py-2">No cost recorded.</li>}
              </ul>
            </Panel>
          </div>
        )}
      </DateRangeReport>
    </RequireAccess>
  );
}
