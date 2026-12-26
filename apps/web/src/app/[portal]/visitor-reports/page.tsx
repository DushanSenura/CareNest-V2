'use client';

import type { VisitReport } from '@carenest/types';
import { DateRangeReport } from '@/components/dashboard/date-range-report';
import { Figures } from '@/components/dashboard/figures';
import { RequireAccess } from '@/features/auth/require-access';
import { Panel } from '@/features/platform/section';
import { humanise } from '@/lib/format';

export default function Page() {
  return (
    <RequireAccess anyOf={['visitors.read', 'visitors.manage']}>
      <DateRangeReport<VisitReport>
        title="Visitor reports"
        description="Counts for the period. No visitor or resident is named."
        endpoint="/visits/report"
        queryKey="visits"
      >
        {(data) => (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Panel title="Visits">
              <Figures
                items={[
                  ['Visits', data.visits],
                  ['Checked in', data.checkedIn],
                  ['Different visitors', data.visitors],
                  ['Outside visiting hours', data.outsideHours],
                  ['Restrictions added', data.restrictionsAdded],
                ]}
              />
            </Panel>
            <Panel title="By outcome">
              {data.byStatus.length === 0 ? (
                <p className="text-sm text-muted-foreground">No visits in this period.</p>
              ) : (
                <Figures items={data.byStatus.map((row) => [humanise(row.status), row.count])} />
              )}
            </Panel>
          </div>
        )}
      </DateRangeReport>
    </RequireAccess>
  );
}
