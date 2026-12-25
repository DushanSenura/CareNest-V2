'use client';

import type { CalendarEvent } from '@carenest/types';
import { Button, Card, cn, EmptyState, SelectField } from '@carenest/ui';
import { CALENDAR_SOURCES } from '@carenest/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { Loaded, PageTitle } from '@/features/platform/section';
import { today } from '@/features/residents/shared';
import {
  addDaysTo,
  longDay,
  useScheduleOptions,
  WEEKDAY_NAMES,
  weekStart,
} from '@/features/schedule/shared';
import { errorMessage, getData, send } from '@/lib/api';
import { downloadText } from '@/lib/download';
import { humanise } from '@/lib/format';

type View = 'day' | 'week' | 'month' | 'agenda';
const VIEWS: View[] = ['day', 'week', 'month', 'agenda'];
const SOURCE_LABEL: Record<CalendarEvent['source'], string> = {
  APPOINTMENT: 'Appointment',
  SHIFT: 'Shift',
  THERAPY: 'Therapy',
  TASK: 'Task',
  LEAVE: 'Leave',
  ACTIVITY: 'Activity',
  TRIP: 'Transport',
  MAINTENANCE: 'Maintenance',
};

const monthOf = (day: string) => `${day.slice(0, 7)}-01`;
const addMonths = (day: string, count: number) => {
  const [year, month] = day.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, month - 1 + count, 1)).toISOString().slice(0, 10);
};

/** The days a view shows, and where the previous and next buttons lead. */
function rangeOf(view: View, anchor: string) {
  if (view === 'day') {
    return { from: anchor, to: anchor, step: (n: number) => addDaysTo(anchor, n) };
  }
  if (view === 'week') {
    const from = weekStart(anchor);
    return { from, to: addDaysTo(from, 6), step: (n: number) => addDaysTo(anchor, n * 7) };
  }
  if (view === 'month') {
    const first = monthOf(anchor);
    const from = weekStart(first);
    const last = addDaysTo(addMonths(first, 1), -1);
    return {
      from,
      to: addDaysTo(weekStart(last), 6),
      step: (n: number) => addMonths(first, n),
    };
  }
  return {
    from: anchor,
    to: addDaysTo(anchor, 29),
    step: (n: number) => addDaysTo(anchor, n * 30),
  };
}

function EventItem({ event, compact }: { event: CalendarEvent; compact?: boolean }) {
  const { href } = useUser();
  const time = event.startTime
    ? `${event.startTime}${event.endTime ? `–${event.endTime}` : ''} `
    : '';
  return (
    <li className={cn('min-w-0 text-sm', compact ? 'text-xs' : 'py-2')}>
      <Link
        href={href(event.path)}
        className="inline-flex min-h-11 flex-wrap items-center gap-x-1.5 break-words text-primary underline"
      >
        <span className="font-medium">
          {time}
          {SOURCE_LABEL[event.source]}: {event.title}
        </span>
      </Link>
      {!compact && (
        <p className="text-muted-foreground">
          {[event.detail, event.facility, humanise(event.status)].filter(Boolean).join(' · ')}
        </p>
      )}
    </li>
  );
}

function Month({
  days,
  month,
  events,
  onOpen,
}: {
  days: string[];
  month: string;
  events: CalendarEvent[];
  onOpen: (day: string) => void;
}) {
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  return (
    <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Month">
      <table className="w-full min-w-[44rem] table-fixed border-collapse text-sm">
        <thead>
          <tr>
            {WEEKDAY_NAMES.map((name) => (
              <th key={name} scope="col" className="border p-2 text-left">
                {name.slice(0, 3)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((day) => {
                const own = events.filter((event) => event.date === day);
                const outside = day.slice(0, 7) !== month.slice(0, 7);
                return (
                  <td key={day} className={cn('border p-1 align-top', outside && 'bg-primary/5')}>
                    <button
                      type="button"
                      onClick={() => onOpen(day)}
                      className={cn(
                        'flex min-h-11 w-full items-center justify-between rounded-md px-1 hover:bg-primary/10',
                        day === today() && 'font-bold text-primary',
                      )}
                    >
                      <span>
                        <span className="sr-only">{longDay(day)}, day </span>
                        {Number(day.slice(8))}
                      </span>
                      {own.length > 0 && (
                        <span className="text-xs text-muted-foreground">
                          {own.length} {own.length === 1 ? 'item' : 'items'}
                        </span>
                      )}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Calendar() {
  const options = useScheduleOptions();
  const [view, setView] = useState<View>('week');
  const [anchor, setAnchor] = useState(today);
  const [facilityId, setFacility] = useState('');
  const [source, setSource] = useState('');
  const [branchId, setBranch] = useState('');
  const [mine, setMine] = useState(false);
  const { from, to, step } = rangeOf(view, anchor);
  const filters = {
    from,
    to,
    ...(facilityId ? { facilityId } : {}),
    ...(branchId ? { branchId } : {}),
    ...(source ? { source } : {}),
    mine: String(mine) as 'true' | 'false',
  };
  const events = useQuery({
    queryKey: ['calendar', filters],
    queryFn: ({ signal }) =>
      getData<CalendarEvent[]>(`/calendar?${new URLSearchParams(filters)}`, signal),
  });
  const exportFile = useMutation({
    mutationFn: async () => {
      const file = await send<{ fileName: string; ics: string }>(
        'POST',
        '/calendar/export',
        filters,
      );
      downloadText(file.fileName, file.ics, 'text/calendar;charset=utf-8');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const days: string[] = [];
  for (let day = from; day <= to; day = addDaysTo(day, 1)) days.push(day);
  const facilities = options.data?.facilities ?? [];
  const branches = facilities
    .filter((facility) => !facilityId || facility.id === facilityId)
    .flatMap((facility) => facility.branches);
  const select = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    items: { value: string; label: string }[],
  ) => (
    <SelectField
      label={label}
      className="sm:w-48 [&_label]:sr-only"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {items.map((item) => (
        <option key={item.value} value={item.value}>
          {item.label}
        </option>
      ))}
    </SelectField>
  );
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle
          title="Calendar"
          description={from === to ? longDay(from) : `${longDay(from)} to ${longDay(to)}`}
        />
        <Button
          variant="secondary"
          loading={exportFile.isPending}
          onClick={() => exportFile.mutate()}
        >
          <Download aria-hidden />
          Export my events
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        The export contains your own events by kind and time only, without names or notes.
      </p>
      <div role="group" aria-label="View" className="flex flex-wrap gap-2">
        {VIEWS.map((value) => (
          <Button
            key={value}
            size="sm"
            variant={view === value ? 'primary' : 'secondary'}
            aria-pressed={view === value}
            onClick={() => setView(value)}
          >
            {humanise(value.toUpperCase())}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Button
          variant="secondary"
          size="icon"
          aria-label="Earlier"
          onClick={() => setAnchor(step(-1))}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <Button variant="secondary" onClick={() => setAnchor(today())}>
          Today
        </Button>
        <Button
          variant="secondary"
          size="icon"
          aria-label="Later"
          onClick={() => setAnchor(step(1))}
        >
          <ChevronRight aria-hidden />
        </Button>
        {facilities.length > 1 &&
          select(
            'Facility',
            facilityId,
            (value) => {
              setFacility(value);
              setBranch('');
            },
            [
              { value: '', label: 'Every facility' },
              ...facilities.map((f) => ({ value: f.id, label: f.name })),
            ],
          )}
        {branches.length > 1 &&
          select('Branch', branchId, setBranch, [
            { value: '', label: 'Every branch' },
            ...branches.map((b) => ({ value: b.id, label: b.name })),
          ])}
        {select('Kind of event', source, setSource, [
          { value: '', label: 'Every kind' },
          ...CALENDAR_SOURCES.map((value) => ({ value, label: SOURCE_LABEL[value] })),
        ])}
        {select('Whose events', mine ? 'mine' : 'all', (value) => setMine(value === 'mine'), [
          { value: 'all', label: 'All I can see' },
          { value: 'mine', label: 'Mine only' },
        ])}
      </div>
      <Loaded query={events}>
        {(data) => {
          if (view === 'month') {
            return (
              <Month
                days={days}
                month={monthOf(anchor)}
                events={data}
                onOpen={(day) => {
                  setAnchor(day);
                  setView('day');
                }}
              />
            );
          }
          const shown =
            view === 'agenda' ? days.filter((d) => data.some((e) => e.date === d)) : days;
          if (shown.length === 0 || (view === 'day' && data.length === 0)) {
            return (
              <Card>
                <EmptyState title="Nothing scheduled" />
              </Card>
            );
          }
          return (
            <div
              className={cn(
                'grid items-start gap-3',
                view === 'week' && 'md:grid-cols-2 xl:grid-cols-4',
              )}
            >
              {shown.map((day) => {
                const own = data.filter((event) => event.date === day);
                return (
                  <Card key={day} className="grid min-w-0 gap-1 p-3">
                    <h2 className="font-semibold">{longDay(day)}</h2>
                    {own.length === 0 ? (
                      <p className="text-sm text-muted-foreground">Nothing scheduled.</p>
                    ) : (
                      <ul aria-label={`Events on ${longDay(day)}`} className="divide-y">
                        {own.map((event) => (
                          <EventItem
                            key={`${event.source}:${event.id}`}
                            event={event}
                            compact={view === 'week'}
                          />
                        ))}
                      </ul>
                    )}
                  </Card>
                );
              })}
            </div>
          );
        }}
      </Loaded>
    </div>
  );
}

export default function CalendarPage() {
  return (
    <RequireAccess anyOf={['shifts.read_own', 'schedule.read']}>
      <Calendar />
    </RequireAccess>
  );
}
