'use client';

import { RequireAccess } from '@/features/auth/require-access';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { CapacityList, useOperationsSummary } from '@/features/residents/operations-panels';

function Capacity() {
  const summary = useOperationsSummary();
  return (
    <div className="grid gap-4">
      <PageTitle
        title="Capacity overview"
        description="A place is taken by residents who are active, temporarily absent or in hospital."
      />
      <Loaded query={summary}>
        {(data) => (
          <Panel title="Facilities">
            <CapacityList facilities={data.capacity} linked />
            <p className="mt-3 text-xs text-muted-foreground">
              Capacity is the figure entered for each facility, and admissions are limited by it.
              Bed-by-bed figures are under Occupancy.
            </p>
          </Panel>
        )}
      </Loaded>
    </div>
  );
}

export default function CapacityPage() {
  return (
    <RequireAccess anyOf={['facilities.read', 'branches.read']}>
      <Capacity />
    </RequireAccess>
  );
}
