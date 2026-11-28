'use client';

import type { ClinicalReport } from '@carenest/types';
import { Alert, EmptyState, TextField } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Figures } from '@/components/dashboard/figures';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { today } from '@/features/residents/shared';
import { getData } from '@/lib/api';

function Reports() {
  const [from, setFrom] = useState(() =>
    new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10),
  );
  const [to, setTo] = useState(today);
  const valid = !!from && !!to && from <= to;
  const report = useQuery({
    queryKey: ['clinical', 'report', from, to],
    enabled: valid,
    queryFn: ({ signal }) =>
      getData<ClinicalReport>(`/clinical/reports?from=${from}&to=${to}`, signal),
  });
  return (
    <div className="grid gap-4">
      <PageTitle
        title="Clinical reports"
        description="Counts of clinical activity for the residents you can reach. No resident is named."
      />
      <div className="flex flex-wrap gap-3">
        <TextField
          label="From"
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <TextField label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      {!valid ? (
        <Alert>Choose a start date on or before the end date.</Alert>
      ) : (
        <Loaded query={report}>
          {(data) => (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <Panel title="Signed records">
                {data.records.length === 0 ? (
                  <EmptyState title="No records signed in this period" />
                ) : (
                  <Figures items={data.records.map((row) => [row.kind, row.signed])} />
                )}
              </Panel>
              <Panel title="Vital signs">
                <Figures
                  items={[
                    ['Measurement sets', data.vitals.recorded],
                    ['Outside limits', data.vitals.flagged],
                  ]}
                />
              </Panel>
              <Panel title="Escalations">
                <Figures
                  items={[
                    ['Raised', data.escalations.raised],
                    ['Resolved', data.escalations.resolved],
                    ['Open now', data.escalations.stillOpen],
                  ]}
                />
              </Panel>
              <Panel title="Laboratory requests">
                <Figures
                  items={[
                    ['Requested', data.labs.requested],
                    ['Reviewed', data.labs.reviewed],
                  ]}
                />
              </Panel>
            </div>
          )}
        </Loaded>
      )}
    </div>
  );
}

function Gate() {
  const { can } = useUser();
  // A clinical report needs reporting and clinical access.
  if (!can('vitals.read')) {
    return <EmptyState title="You do not have access to this page" />;
  }
  return <Reports />;
}

export default function ClinicalReportsPage() {
  return (
    <RequireAccess anyOf={['reports.read']}>
      <Gate />
    </RequireAccess>
  );
}
