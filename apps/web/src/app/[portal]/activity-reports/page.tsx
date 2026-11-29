'use client';

import type { EngagementReport } from '@carenest/types';
import { Figures } from '@/components/dashboard/figures';
import { DateRangeReport } from '@/components/dashboard/date-range-report';
import { RequireAccess } from '@/features/auth/require-access';
import { Panel } from '@/features/platform/section';
import { humanise } from '@/lib/format';

export default function Page() {
  return (
    <RequireAccess anyOf={['activities.read', 'activities.manage']}>
      <DateRangeReport<EngagementReport>
        title="Activity reports"
        description="Participation for the period. No resident is named."
        endpoint="/activities/report"
        queryKey="activities"
      >
        {(data) => (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Panel title="Participation">
              <Figures
                items={[
                  ['Activities', data.activities],
                  ['Attendances', data.attendances],
                  ['Residents taking part', data.residentsInvolved],
                  ['Residents not yet involved', data.residentsWithout],
                ]}
              />
              <p className="mt-2 text-sm text-muted-foreground">
                {data.averageEnjoyment === null
                  ? 'No ratings recorded.'
                  : `Average rating ${data.averageEnjoyment} of 5.`}
              </p>
            </Panel>
            <Panel title="By kind">
              <ul aria-label="Participation by kind" className="divide-y text-sm">
                {data.byCategory.map((row) => (
                  <li key={row.category} className="flex flex-wrap justify-between gap-2 py-2">
                    <span className="font-medium">{humanise(row.category)}</span>
                    <span>
                      {row.held} held · {row.attended} attendances
                    </span>
                  </li>
                ))}
                {data.byCategory.length === 0 && <li className="py-2">Nothing in this period.</li>}
              </ul>
            </Panel>
          </div>
        )}
      </DateRangeReport>
    </RequireAccess>
  );
}
