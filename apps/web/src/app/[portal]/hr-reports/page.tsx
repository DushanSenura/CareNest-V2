'use client';

import type { HrReport } from '@carenest/types';
import { Alert, Button, EmptyState, TextField } from '@carenest/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Figures } from '@/components/dashboard/figures';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { today } from '@/features/residents/shared';
import { errorMessage, getData, send } from '@/lib/api';
import { downloadText } from '@/lib/download';
import { humanise } from '@/lib/format';

function Reports() {
  const { can } = useUser();
  const [from, setFrom] = useState(() =>
    new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10),
  );
  const [to, setTo] = useState(today);
  const valid = !!from && !!to && from <= to;
  const report = useQuery({
    queryKey: ['hr', 'report', from, to],
    enabled: valid,
    queryFn: ({ signal }) => getData<HrReport>(`/hr/reports?from=${from}&to=${to}`, signal),
  });
  const exportCsv = useMutation({
    mutationFn: async () => {
      const file = await send<{ fileName: string; csv: string }>('POST', '/hr/reports/export', {
        from,
        to,
      });
      downloadText(file.fileName, file.csv, 'text/csv;charset=utf-8');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <div className="grid gap-4">
      <PageTitle
        title="Workforce reports"
        description="Counts name nobody. The attendance export names employees and is audited."
      />
      <div className="flex flex-wrap items-end gap-3">
        <TextField
          label="From"
          type="date"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
        />
        <TextField
          label="To"
          type="date"
          value={to}
          onChange={(event) => setTo(event.target.value)}
        />
        {can('reports.export') && (can('attendance.read') || can('attendance.manage')) && (
          <Button
            variant="secondary"
            disabled={!valid}
            loading={exportCsv.isPending}
            onClick={() => exportCsv.mutate()}
          >
            <Download aria-hidden />
            Export attendance
          </Button>
        )}
      </div>
      {!valid ? (
        <Alert>Choose a start date on or before the end date.</Alert>
      ) : (
        <Loaded query={report}>
          {(data) => (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <Panel title="Headcount by category">
                {data.headcount.length === 0 ? (
                  <EmptyState title="No employees yet" />
                ) : (
                  <Figures
                    items={data.headcount.map((row) => [humanise(row.category), row.count])}
                  />
                )}
              </Panel>
              <Panel title="Headcount by department">
                {data.departments.length === 0 ? (
                  <EmptyState title="No employees yet" />
                ) : (
                  <Figures items={data.departments.map((row) => [row.name, row.count])} />
                )}
              </Panel>
              <Panel title="Attendance">
                <Figures
                  items={[
                    ['Entries', data.attendance.entries],
                    ['Hours', data.attendance.hours],
                    ['Not clocked out', data.attendance.open],
                  ]}
                />
              </Panel>
              <Panel title="Approved leave starting in the period">
                {data.leave.length === 0 ? (
                  <EmptyState title="No approved leave" />
                ) : (
                  <Figures
                    items={data.leave.map((row) => [`${humanise(row.type)} days`, row.days])}
                  />
                )}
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
  if (!can('staff.read')) return <EmptyState title="You do not have access to this page" />;
  return <Reports />;
}

export default function HrReportsPage() {
  return (
    <RequireAccess anyOf={['reports.read']}>
      <Gate />
    </RequireAccess>
  );
}
