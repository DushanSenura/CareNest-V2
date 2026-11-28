'use client';

import type { AuditExport, OccupancyCalendar, OccupancyReport } from '@carenest/types';
import { Button, cn, TextField } from '@carenest/ui';
import { BED_STATUSES } from '@carenest/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Figures } from '@/components/dashboard/figures';
import { BED_LOOK, useFacilityChoice } from '@/features/accommodation/shared';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { monthLabel } from '@/features/platform/charts';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { formatDay, today } from '@/features/residents/shared';
import { errorMessage, getData, send } from '@/lib/api';
import { downloadText } from '@/lib/download';

const share = (part: number, whole: number) =>
  whole ? `${Math.round((part / whole) * 100)}%` : '—';

function Report({ data }: { data: OccupancyReport['facilities'][number] }) {
  const { totals } = data;
  const inService = totals.beds - totals.unavailable - totals.maintenance;
  const largest = Math.max(1, ...data.monthly.map((row) => row.occupied));
  return (
    <>
      <Panel title="Today">
        <Figures
          items={[
            ['Beds', totals.beds],
            ['Occupied', totals.occupied],
            ['Reserved', totals.reserved],
            ['Available', totals.available],
            ['Out of use', totals.unavailable + totals.maintenance],
            ['Rooms to clean', data.roomsToClean],
          ]}
        />
        <p className="mt-3 text-sm">
          <span className="font-semibold">{share(totals.occupied, inService)}</span> of beds in
          service are occupied.
        </p>
      </Panel>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="By room category">
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="By room category">
            <table className="w-full text-left text-sm tabular-nums">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="py-1 font-medium">Category</th>
                  <th className="py-1 text-right font-medium">Beds</th>
                  <th className="py-1 text-right font-medium">Occupied</th>
                  <th className="py-1 text-right font-medium">Free</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.byType.map((row) => (
                  <tr key={row.type}>
                    <th scope="row" className="py-1.5 font-normal">
                      {row.type}
                    </th>
                    <td className="py-1.5 text-right">{row.totals.beds}</td>
                    <td className="py-1.5 text-right">{row.totals.occupied}</td>
                    <td className="py-1.5 text-right">{row.totals.available}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="Occupied beds at month end">
          <ul aria-label="Occupied beds at month end" className="grid gap-2 text-sm">
            {data.monthly.map((row) => (
              <li key={row.month} className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-2">
                <span>{monthLabel(row.month, true)}</span>
                <span aria-hidden className="h-2.5">
                  <span
                    className="block h-full rounded-r bg-primary"
                    style={{ width: `${(row.occupied / largest) * 100}%` }}
                  />
                </span>
                <span className="text-right tabular-nums">{row.occupied}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">
            From recorded stays. The current month shows today.
          </p>
        </Panel>
      </div>
    </>
  );
}

function Calendar({ facilityId }: { facilityId: string }) {
  const [from, setFrom] = useState(today);
  const calendar = useQuery({
    queryKey: ['accommodation', 'calendar', facilityId, from],
    enabled: !!from,
    queryFn: ({ signal }) =>
      getData<OccupancyCalendar>(
        `/accommodation/calendar?facilityId=${facilityId}&from=${from}&days=14`,
        signal,
      ),
  });
  return (
    <Panel
      title="Availability, 14 days"
      action={
        <TextField
          label="From"
          type="date"
          className="w-44 [&_label]:sr-only"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
        />
      }
    >
      <ul aria-label="Key" className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {BED_STATUSES.map((status) => (
          <li key={status} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className={cn(
                'flex size-5 items-center justify-center rounded border font-semibold',
                BED_LOOK[status].className,
              )}
            >
              {BED_LOOK[status].letter}
            </span>
            {BED_LOOK[status].label}
          </li>
        ))}
      </ul>
      <Loaded query={calendar}>
        {(data) =>
          data.beds.length === 0 ? (
            <p className="text-sm text-muted-foreground">No beds recorded.</p>
          ) : (
            <div
              // Positioned, so the screen-reader text stays inside the scrolling area.
              className="relative overflow-x-auto"
              tabIndex={0}
              role="region"
              aria-label="Availability calendar"
            >
              <table className="w-full border-separate border-spacing-0.5 text-xs">
                <thead>
                  <tr>
                    <th className="sticky left-0 bg-surface pr-2 text-left font-medium">Bed</th>
                    {data.days.map((day) => (
                      <th key={day} className="min-w-8 font-medium text-muted-foreground">
                        <abbr title={formatDay(day)} className="no-underline">
                          {Number(day.slice(8))}
                        </abbr>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.beds.map((bed) => (
                    <tr key={bed.id}>
                      <th
                        scope="row"
                        className="sticky left-0 bg-surface pr-2 text-left font-medium whitespace-nowrap"
                      >
                        {bed.room} {bed.bed}
                      </th>
                      {bed.cells.map((cell, index) => {
                        const look = BED_LOOK[cell.status];
                        const text = [look.label, cell.resident].filter(Boolean).join(', ');
                        return (
                          <td
                            key={data.days[index]}
                            title={text}
                            className={cn(
                              'h-7 rounded border text-center font-semibold',
                              look.className,
                            )}
                          >
                            <span aria-hidden>{look.letter}</span>
                            <span className="sr-only">{text}</span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </Loaded>
    </Panel>
  );
}

function Occupancy() {
  const { can } = useUser();
  const { facilityId, picker } = useFacilityChoice();
  const report = useQuery({
    queryKey: ['accommodation', 'occupancy', facilityId],
    enabled: !!facilityId,
    queryFn: ({ signal }) =>
      getData<OccupancyReport>(`/accommodation/occupancy?facilityId=${facilityId}`, signal),
  });
  const exportReport = useMutation({
    mutationFn: () => send<AuditExport>('POST', '/accommodation/occupancy/export', { facilityId }),
    onSuccess: (file) => {
      downloadText(file.filename, file.csv, 'text/csv;charset=utf-8');
      toast.success('Report exported.');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  // One shrinkable column: the calendar scrolls inside its panel, never the page.
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageTitle title="Occupancy" />
        <div className="flex flex-wrap gap-3">
          {picker}
          {can('reports.export') && (
            <Button
              variant="secondary"
              disabled={!facilityId}
              loading={exportReport.isPending}
              onClick={() => exportReport.mutate()}
            >
              <Download aria-hidden />
              Export CSV
            </Button>
          )}
        </div>
      </div>
      {facilityId && (
        <>
          <Loaded query={report}>
            {(data) => (data.facilities[0] ? <Report data={data.facilities[0]} /> : null)}
          </Loaded>
          <Calendar facilityId={facilityId} />
        </>
      )}
    </div>
  );
}

export default function OccupancyPage() {
  return (
    <RequireAccess anyOf={['rooms.read']}>
      <Occupancy />
    </RequireAccess>
  );
}
