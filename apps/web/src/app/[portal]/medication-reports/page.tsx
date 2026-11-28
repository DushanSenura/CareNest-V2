'use client';

import type { MedicationReport } from '@carenest/types';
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
    queryKey: ['medication', 'report', from, to],
    enabled: valid,
    queryFn: ({ signal }) =>
      getData<MedicationReport>(`/medication/reports?from=${from}&to=${to}`, signal),
  });
  const exportCsv = useMutation({
    mutationFn: async () => {
      const file = await send<{ fileName: string; csv: string }>(
        'POST',
        '/medication/reports/export',
        { from, to },
      );
      downloadText(file.fileName, file.csv, 'text/csv;charset=utf-8');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <div className="grid gap-4">
      <PageTitle title="Medication reports" description="Counts only. No resident is named." />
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
        {can('reports.export') && can('medication_stock.read') && (
          <Button
            variant="secondary"
            disabled={!valid}
            loading={exportCsv.isPending}
            onClick={() => exportCsv.mutate()}
          >
            <Download aria-hidden />
            Export stock movements
          </Button>
        )}
      </div>
      {!valid ? (
        <Alert>Choose a start date on or before the end date.</Alert>
      ) : (
        <Loaded query={report}>
          {(data) => (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {data.administrations && (
                <Panel title="Administration outcomes">
                  {data.administrations.length === 0 ? (
                    <EmptyState title="No doses recorded in this period" />
                  ) : (
                    <Figures
                      items={data.administrations.map((row) => [humanise(row.outcome), row.count])}
                    />
                  )}
                </Panel>
              )}
              {data.movements && (
                <Panel title="Stock movements">
                  {data.movements.length === 0 ? (
                    <EmptyState title="No stock moved in this period" />
                  ) : (
                    <ul aria-label="Movements by type" className="divide-y text-sm">
                      {data.movements.map((row) => (
                        <li key={row.kind} className="flex justify-between gap-3 py-2">
                          <span className="font-medium">{humanise(row.kind)}</span>
                          <span className="text-muted-foreground">
                            {row.count} movements · net quantity {row.quantity}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              )}
            </div>
          )}
        </Loaded>
      )}
    </div>
  );
}

export default function MedicationReportsPage() {
  return (
    <RequireAccess anyOf={['reports.read']}>
      <Reports />
    </RequireAccess>
  );
}
