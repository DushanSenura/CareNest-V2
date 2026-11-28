'use client';

import type { AuditExport, CareReport, CareReportRow } from '@carenest/types';
import { Button, TextField } from '@carenest/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Figures } from '@/components/dashboard/figures';
import { useFacilityChoice } from '@/features/accommodation/shared';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { formatDay, today } from '@/features/residents/shared';
import { errorMessage, getData, send } from '@/lib/api';
import { downloadText } from '@/lib/download';
import { humanise } from '@/lib/format';

const share = (row: CareReportRow) =>
  row.scheduled ? `${Math.round((row.done / row.scheduled) * 100)}%` : '—';

function Table({ label, rows }: { label: string; rows: (CareReportRow & { name: string })[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing was due in this period.</p>;
  }
  return (
    // Positioned, so nothing inside can widen the page.
    <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label={label}>
      <table className="w-full text-left text-sm tabular-nums">
        <thead className="text-muted-foreground">
          <tr>
            {[
              label.replace('By ', ''),
              'Due',
              'Done',
              'Partly',
              'Refused',
              'Not done',
              'No entry',
              'Completed',
            ].map((heading, index) => (
              <th
                key={heading}
                className={
                  index ? 'px-2 py-1 text-right font-medium' : 'py-1 font-medium capitalize'
                }
              >
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row) => (
            <tr key={row.name}>
              <th scope="row" className="py-1.5 font-normal">
                {row.name}
              </th>
              {[
                row.scheduled,
                row.done,
                row.partly,
                row.refused,
                row.notDone,
                row.unrecorded,
                share(row),
              ].map((value, index) => (
                <td key={index} className="px-2 py-1.5 text-right">
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Reports() {
  const { can } = useUser();
  const { facilityId, picker } = useFacilityChoice();
  const [from, setFrom] = useState(() =>
    new Date(Date.now() - 13 * 86_400_000).toISOString().slice(0, 10),
  );
  const [to, setTo] = useState(today);
  const valid = !!from && !!to && from <= to;
  const report = useQuery({
    queryKey: ['care', 'report', facilityId, from, to],
    enabled: !!facilityId && valid,
    queryFn: ({ signal }) =>
      getData<CareReport>(`/care/reports?from=${from}&to=${to}&facilityId=${facilityId}`, signal),
  });
  const exportReport = useMutation({
    mutationFn: () => send<AuditExport>('POST', '/care/reports/export', { from, to, facilityId }),
    onSuccess: (file) => {
      downloadText(file.filename, file.csv, 'text/csv;charset=utf-8');
      toast.success('Report exported.');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageTitle
          title="Care reports"
          description="Scheduled care that was due, and what was recorded."
        />
        <div className="flex flex-wrap items-end gap-3">
          {picker}
          <TextField
            label="From"
            type="date"
            className="w-40"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
          <TextField
            label="To"
            type="date"
            className="w-40"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
          {can('reports.export') && (
            <Button
              variant="secondary"
              disabled={!facilityId || !valid}
              loading={exportReport.isPending}
              onClick={() => exportReport.mutate()}
            >
              <Download aria-hidden />
              Export CSV
            </Button>
          )}
        </div>
      </div>
      {!valid ? (
        <p role="alert" className="text-sm text-danger">
          Choose a start date on or before the end date.
        </p>
      ) : (
        <Loaded query={report}>
          {(data) => (
            <>
              <Panel title="Totals">
                <Figures
                  items={[
                    ['Due', data.totals.scheduled],
                    ['Done', data.totals.done],
                    ['Partly done', data.totals.partly],
                    ['Refused', data.totals.refused],
                    ['Not done', data.totals.notDone],
                    ['No entry', data.totals.unrecorded],
                  ]}
                />
                <p className="mt-3 text-sm">
                  <span className="font-semibold">{share(data.totals)}</span> of due care was fully
                  done.
                </p>
              </Panel>
              <Panel title="By care category">
                <Table
                  label="By category"
                  rows={data.byCategory.map((row) => ({ ...row, name: humanise(row.category) }))}
                />
              </Panel>
              <Panel title="By resident">
                <Table
                  label="By resident"
                  rows={data.byResident.map((row) => ({ ...row, name: row.resident.name }))}
                />
              </Panel>
              <Panel title="Care not fully done">
                {data.exceptions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nothing to follow up.</p>
                ) : (
                  <ul aria-label="Care not fully done" className="divide-y text-sm">
                    {data.exceptions.map((item) => (
                      <li
                        key={`${item.resident.id}-${item.careDate}-${item.title}`}
                        className="py-2"
                      >
                        <p className="font-medium">
                          {item.resident.name} · {item.title} · {formatDay(item.careDate)}
                        </p>
                        <p className="text-muted-foreground">
                          {humanise(item.outcome)}
                          {item.note && ` · ${item.note}`}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </>
          )}
        </Loaded>
      )}
    </div>
  );
}

export default function CareReportsPage() {
  return (
    <RequireAccess anyOf={['reports.read']}>
      <RequireAccess anyOf={['care_plans.read']}>
        <Reports />
      </RequireAccess>
    </RequireAccess>
  );
}
