'use client';

import type { DailyJobs, DailyStatistics } from '@carenest/types';
import { Button, SelectMenuField } from '@carenest/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { formatDay } from '@/features/residents/shared';
import { errorMessage, getData } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ReportSections } from './shared';

const COLUMNS = [
  ['residents', 'Residents'],
  ['created', 'Started'],
  ['missing', 'No report'],
  ['draft', 'Draft'],
  ['finalized', 'Finalized'],
  ['amended', 'Amended'],
  ['incomplete', 'Missed checks'],
  ['needingReview', 'To review'],
] as const;

function Days({ data }: { data: DailyStatistics }) {
  return (
    <Panel title="Reports by day">
      <ul aria-label="Share of residents with a report" className="mb-4 grid gap-1.5">
        {data.days.map((day) => {
          const started = day.residents - day.missing;
          const share = day.residents ? Math.round((started / day.residents) * 100) : 0;
          return (
            <li key={day.date} className="grid grid-cols-[6.5rem_1fr_5.5rem] items-center gap-2">
              <span className="text-xs text-muted-foreground">{formatDay(day.date)}</span>
              <span aria-hidden className="h-2.5 rounded-full bg-foreground/10">
                <span
                  className="block h-full rounded-full bg-primary"
                  style={{ width: `${share}%` }}
                />
              </span>
              <span className="text-right text-xs tabular-nums">
                {started} of {day.residents}
              </span>
            </li>
          );
        })}
      </ul>
      {/* Reachable by keyboard when it scrolls on a small screen. */}
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Daily counts">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              <th scope="col" className="py-2 pr-3 font-medium">
                Day
              </th>
              {COLUMNS.map(([key, label]) => (
                <th key={key} scope="col" className="px-2 py-2 text-right font-medium">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...data.days].reverse().map((day) => (
              <tr key={day.date} className="border-b last:border-0">
                <th scope="row" className="py-2 pr-3 text-left font-normal whitespace-nowrap">
                  {formatDay(day.date)}
                </th>
                {COLUMNS.map(([key]) => (
                  <td key={key} className="px-2 py-2 text-right tabular-nums">
                    {day[key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function Jobs() {
  const { can } = useUser();
  const save = useSave();
  const jobs = useQuery({
    queryKey: ['daily-reports', 'jobs'],
    refetchInterval: 30_000,
    queryFn: ({ signal }) => getData<DailyJobs>('/daily-reports/jobs', signal),
  });
  const recover = useMutation({
    mutationFn: () => save('POST', '/daily-reports/jobs/recovery', {}, 'Recovery run.'),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const manages = can('daily_reports.manage_jobs');
  return (
    <Panel title="Locking after midnight">
      <Loaded query={jobs}>
        {(data) => (
          <div className="grid gap-2 text-sm">
            <p>
              {data.overdueDrafts === 0
                ? 'Every report whose day has ended is finalized.'
                : `${data.overdueDrafts} ended report${data.overdueDrafts === 1 ? ' is' : 's are'} waiting to be finalized. They are already locked.`}
            </p>
            <p className="text-muted-foreground">
              Last finalization:{' '}
              {data.lastFinalizedAt ? formatDateTime(data.lastFinalizedAt) : 'none yet'}
            </p>
            {manages && (
              <>
                <p className="text-muted-foreground">
                  Jobs waiting: {data.waiting} · failed: {data.failed}
                </p>
                {data.failures.map((failure) => (
                  <p key={failure.id} className="break-all text-danger">
                    {failure.id}: {failure.reason}
                  </p>
                ))}
                <Button
                  variant="secondary"
                  className="justify-self-start"
                  loading={recover.isPending}
                  onClick={() => recover.mutate()}
                >
                  Retry and catch up
                </Button>
              </>
            )}
          </div>
        )}
      </Loaded>
    </Panel>
  );
}

export function DailyReportOverview() {
  const [days, setDays] = useState('7');
  const statistics = useQuery({
    queryKey: ['daily-reports', 'statistics', days],
    queryFn: ({ signal }) =>
      getData<DailyStatistics>(`/daily-reports/statistics?days=${days}`, signal),
  });
  return (
    <div className="grid gap-4">
      <PageTitle
        title="Report overview"
        description="Counted from the reports. A resident counts on each day they held a place."
      />
      <ReportSections />
      <SelectMenuField
        label="Period"
        className="max-w-48"
        value={days}
        onChange={(event) => setDays(event.target.value)}
      >
        <option value="7">Last 7 days</option>
        <option value="14">Last 14 days</option>
        <option value="31">Last 31 days</option>
      </SelectMenuField>
      <Loaded query={statistics}>
        {(data) => (
          <div className="grid gap-4">
            <Days data={data} />
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {data.byFacility.length > 0 && (
                <Panel title="Latest day by facility">
                  <ul className="grid gap-1 text-sm">
                    {data.byFacility.map((row) => (
                      <li key={row.facility} className="flex justify-between gap-2">
                        <span className="min-w-0 break-words">{row.facility}</span>
                        <span className="tabular-nums">
                          {row.created} of {row.residents} started
                        </span>
                      </li>
                    ))}
                  </ul>
                </Panel>
              )}
              {data.contributors.length > 0 && (
                <Panel title="Observations recorded">
                  <ul className="grid gap-1 text-sm">
                    {data.contributors.map((row) => (
                      <li key={row.name} className="flex justify-between gap-2">
                        <span className="min-w-0 break-words">{row.name}</span>
                        <span className="tabular-nums">{row.entries}</span>
                      </li>
                    ))}
                  </ul>
                </Panel>
              )}
              <Jobs />
            </div>
          </div>
        )}
      </Loaded>
    </div>
  );
}
