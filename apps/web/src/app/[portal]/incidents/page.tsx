'use client';

import type { IncidentReport } from '@carenest/types';
import { Alert, Button, EmptyState, TextField } from '@carenest/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Figures } from '@/components/dashboard/figures';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { IncidentsList } from '@/features/incidents/incidents';
import { Loaded, Panel } from '@/features/platform/section';
import { today } from '@/features/residents/shared';
import { errorMessage, getData, send } from '@/lib/api';
import { downloadText } from '@/lib/download';
import { humanise } from '@/lib/format';

function Report() {
  const { can } = useUser();
  const [from, setFrom] = useState(() =>
    new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10),
  );
  const [to, setTo] = useState(today);
  const valid = !!from && !!to && from <= to;
  const report = useQuery({
    queryKey: ['incidents', 'report', from, to],
    enabled: valid,
    queryFn: ({ signal }) =>
      getData<IncidentReport>(`/incidents/report?from=${from}&to=${to}`, signal),
  });
  const exportCsv = useMutation({
    mutationFn: async () => {
      const file = await send<{ fileName: string; csv: string }>(
        'POST',
        '/incidents/report/export',
        { from, to },
      );
      downloadText(file.fileName, file.csv, 'text/csv;charset=utf-8');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <Panel
      title="Incident report"
      action={
        can('reports.export') && (
          <Button
            size="sm"
            variant="secondary"
            disabled={!valid}
            loading={exportCsv.isPending}
            onClick={() => exportCsv.mutate()}
          >
            <Download aria-hidden />
            Export CSV
          </Button>
        )
      }
    >
      <div className="grid gap-3">
        <div className="flex flex-wrap gap-3">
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
        </div>
        {!valid ? (
          <Alert>Choose a start date on or before the end date.</Alert>
        ) : (
          <Loaded query={report}>
            {(data) =>
              data.total === 0 ? (
                <EmptyState title="No incidents in this period" />
              ) : (
                <div className="grid gap-3">
                  <Figures
                    items={[
                      ['Incidents', data.total],
                      ['Still open', data.open],
                    ]}
                  />
                  <h3 className="text-sm font-semibold">By category</h3>
                  <Figures
                    items={data.byCategory.map((row) => [humanise(row.category), row.count])}
                  />
                  <h3 className="text-sm font-semibold">By severity</h3>
                  <Figures
                    items={data.bySeverity.map((row) => [humanise(row.severity), row.count])}
                  />
                </div>
              )
            }
          </Loaded>
        )}
      </div>
    </Panel>
  );
}

function Incidents() {
  const { can } = useUser();
  return (
    <div className="grid gap-6">
      <IncidentsList />
      {can('reports.read') && <Report />}
    </div>
  );
}

export default function IncidentsPage() {
  return (
    <RequireAccess anyOf={['incidents.read']}>
      <Incidents />
    </RequireAccess>
  );
}
