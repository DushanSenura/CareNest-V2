'use client';

import type { DailyScheduleEntry } from '@carenest/types';
import { Button, cn, EmptyState } from '@carenest/ui';
import { DAILY_CATEGORIES, DAILY_CATEGORY_INFO, dailyScheduleSchema } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Loaded, Panel } from '@/features/platform/section';
import { formatDay } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { categoryTitle, ReportBadge } from './shared';

interface HistoryRow {
  id: string;
  reference: string;
  date: string;
  status: string;
  reviewStatus: string;
  percent: number | null;
  missed: number | null;
  amendments: number;
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const iso = (date: Date) => date.toISOString().slice(0, 10);

/** The days of a month, preceded by blanks so that weeks start on Monday. */
export function monthDays(month: string): (string | null)[] {
  const first = new Date(`${month}-01T00:00:00Z`);
  const lead = (first.getUTCDay() + 6) % 7;
  const days: (string | null)[] = Array.from({ length: lead }, () => null);
  for (const day = first; iso(day).startsWith(month); day.setUTCDate(day.getUTCDate() + 1)) {
    days.push(iso(day));
  }
  return days;
}

const shiftMonth = (month: string, by: number) => {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + by);
  return iso(date).slice(0, 7);
};

function History({ residentId }: { residentId: string }) {
  const { href } = useUser();
  const [month, setMonth] = useState(() => iso(new Date()).slice(0, 7));
  const days = monthDays(month);
  const last = days.at(-1)!;
  const reports = useQuery({
    queryKey: ['daily-reports', 'history', residentId, month],
    queryFn: ({ signal }) =>
      getData<HistoryRow[]>(
        `/residents/${residentId}/daily-reports?from=${month}-01&to=${last}&pageSize=31`,
        signal,
      ),
  });
  const missing = useQuery({
    queryKey: ['daily-reports', 'missing', residentId],
    queryFn: ({ signal }) =>
      getData<string[]>(`/residents/${residentId}/daily-reports-missing`, signal),
  });
  const title = new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return (
    <Panel
      title={title}
      action={
        <div className="flex gap-2">
          <Button
            variant="secondary"
            size="icon"
            aria-label="Previous month"
            onClick={() => setMonth(shiftMonth(month, -1))}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button
            variant="secondary"
            size="icon"
            aria-label="Next month"
            onClick={() => setMonth(shiftMonth(month, 1))}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      }
    >
      <Loaded query={reports}>
        {(rows) => (
          <div className="grid gap-4">
            <div aria-hidden className="grid grid-cols-7 gap-1">
              {DAYS.map((day) => (
                <span key={day} className="text-center text-xs text-muted-foreground">
                  {day}
                </span>
              ))}
              {days.map((day, index) => {
                const report = rows.find((row) => row.date === day);
                const gone = !!day && !!missing.data?.includes(day);
                const cell = (
                  <span
                    className={cn(
                      'flex aspect-square min-h-9 flex-col items-center justify-center rounded-md border text-xs',
                      report?.status === 'DRAFT' && 'border-warning bg-warning/10',
                      report && report.status !== 'DRAFT' && 'border-success bg-success/10',
                      gone && 'border-danger bg-danger/10 text-danger',
                    )}
                  >
                    {day && Number(day.slice(8))}
                    {/* A letter as well as a colour. */}
                    <span className="font-semibold">
                      {report ? report.status[0] : gone ? '!' : ''}
                    </span>
                  </span>
                );
                if (!day) return <span key={`blank-${index}`} />;
                return report ? (
                  <Link key={day} href={`${href('daily-reports')}/${report.id}`} tabIndex={-1}>
                    {cell}
                  </Link>
                ) : (
                  <span key={day}>{cell}</span>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">
              D draft · F finalized · A amended · ! no report for a day the resident was present
            </p>
            {rows.length === 0 ? (
              <EmptyState title="No reports this month" />
            ) : (
              <ul aria-label={`Reports in ${title}`} className="divide-y">
                {rows.map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <Link
                      href={`${href('daily-reports')}/${row.id}`}
                      className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline"
                    >
                      {formatDay(row.date)}
                    </Link>
                    <span className="flex flex-wrap items-center gap-1.5 text-sm">
                      <ReportBadge value={row.status} />
                      {row.missed ? `${row.missed} missed` : null}
                      {row.amendments ? ` · ${row.amendments} amended` : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {!!missing.data?.length && (
              <p className="text-sm text-danger">
                No report in the last 14 days for: {missing.data.map(formatDay).join(', ')}
              </p>
            )}
          </div>
        )}
      </Loaded>
    </Panel>
  );
}

const WEEKDAYS = DAYS.map((label, index) => ({ value: String(index + 1), label }));

function Schedule({ residentId, closed }: { residentId: string; closed: boolean }) {
  const { can } = useUser();
  const save = useSave();
  const [adding, setAdding] = useState(false);
  const may = can('daily_reports.schedule');
  const schedule = useQuery({
    queryKey: ['daily-reports', 'schedule', residentId],
    queryFn: ({ signal }) =>
      getData<DailyScheduleEntry[]>(`/residents/${residentId}/daily-schedule`, signal),
  });
  const toBody = (v: Record<string, unknown>) => ({
    ...v,
    weekdays: ((v.weekdays ?? []) as string[]).map(Number),
  });
  return (
    <Panel
      title="Additional daily checks"
      action={
        may &&
        !closed && (
          <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>
            <Plus aria-hidden />
            Add check
          </Button>
        )
      }
    >
      <p className="mb-2 text-sm text-muted-foreground">
        Checks from the approved care plan appear in each report already.
      </p>
      <Loaded query={schedule}>
        {(rows) =>
          rows.filter((row) => !row.until).length === 0 ? (
            <p className="text-sm">No additional checks are set.</p>
          ) : (
            <ul className="divide-y">
              {rows
                .filter((row) => !row.until)
                .map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                  >
                    <div className="min-w-0">
                      <p>
                        <span className="font-medium tabular-nums">{row.time}</span> {row.title}
                      </p>
                      <p className="text-muted-foreground">
                        {categoryTitle(row.category)} ·{' '}
                        {row.weekdays.length === 7
                          ? 'every day'
                          : row.weekdays.map((day) => DAYS[day - 1]).join(', ')}
                      </p>
                    </div>
                    {may && (
                      <ActionButton
                        label="End"
                        name={`${row.title} at ${row.time}`}
                        path={`/daily-schedule/${row.id}/end`}
                        message="Check ended."
                      />
                    )}
                  </li>
                ))}
            </ul>
          )
        }
      </Loaded>
      {adding && (
        <EntityDialog
          systemControls
          title="Add a daily check"
          submitLabel="Add check"
          schema={formSchema(
            {
              category: z.string().nullable(),
              title: z.string(),
              time: z.string(),
              weekdays: z.array(z.string()),
            },
            dailyScheduleSchema,
            toBody,
          )}
          fields={[
            {
              name: 'category',
              label: 'Section',
              type: 'select',
              placeholder: 'Choose a section',
              options: DAILY_CATEGORIES.filter((key) => !['HANDOVER', 'MORNING'].includes(key)).map(
                (key) => ({
                  value: key,
                  label: DAILY_CATEGORY_INFO.find((item) => item.key === key)!.title,
                }),
              ),
            },
            { name: 'title', label: 'What to check' },
            { name: 'time', label: 'Time', type: 'time' },
            { name: 'weekdays', label: 'Days', type: 'checks', options: WEEKDAYS },
          ]}
          defaults={{
            category: null,
            title: '',
            time: '09:00',
            weekdays: WEEKDAYS.map((day) => day.value),
          }}
          onSubmit={(values) =>
            save(
              'POST',
              `/residents/${residentId}/daily-schedule`,
              toBody(values as Record<string, unknown>),
              'Check added.',
            )
          }
          onClose={() => setAdding(false)}
        />
      )}
    </Panel>
  );
}

/** A resident's reports over time, and the checks expected of each day. */
export function ResidentDailyReports({
  residentId,
  closed,
}: {
  residentId: string;
  closed: boolean;
}) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <History residentId={residentId} />
      <Schedule residentId={residentId} closed={closed} />
    </div>
  );
}
