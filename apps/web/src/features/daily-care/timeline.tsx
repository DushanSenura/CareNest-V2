'use client';

import type { TimelineEvent, TimelineView } from '@carenest/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  cn,
  EmptyState,
  SelectMenuField,
  TextField,
} from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, ClipboardList, FileText, Link2 } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { Loaded } from '@/features/platform/section';
import { formatDay } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';
import { ResidentChooser } from './resident-chooser';

const SOURCES = [
  ['', 'Everything'],
  ['ENTRY', 'Report entries'],
  ['RECORD', 'Records from other modules'],
  ['ROUND', 'Care rounds'],
] as const;

const STATUS_TONES: Record<string, 'warning' | 'danger'> = {
  DECLINED: 'warning',
  PARTIALLY_COMPLETED: 'warning',
  UNABLE: 'danger',
  MISSED: 'danger',
  REQUIRES_REVIEW: 'danger',
};
const SOURCE_ICONS = { ENTRY: FileText, RECORD: Link2, ROUND: ClipboardList } as const;

const addDays = (date: string, count: number) => {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + count);
  return next.toISOString().slice(0, 10);
};

function Event({ event }: { event: TimelineEvent }) {
  const Icon = SOURCE_ICONS[event.source];
  return (
    <li
      aria-label={`${event.time} ${event.title}`}
      className={cn(
        'relative grid gap-1 rounded-xl border bg-surface p-3 pl-4 sm:p-4',
        event.replaced && 'opacity-60',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
            <Icon aria-hidden className="size-4" />
          </span>
          <div className="min-w-0">
            <h3 className="font-medium break-words">
              <time className="tabular-nums">{event.time}</time> · {event.title}
            </h3>
            <p className="text-xs text-muted-foreground">
              {event.group}
              {event.by && ` · ${event.by}`}
              {event.role && ` (${humanise(event.role)})`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {event.status && (
            <Badge tone={STATUS_TONES[event.status] ?? 'neutral'}>{humanise(event.status)}</Badge>
          )}
          {event.replaced && <Badge tone="neutral">Replaced</Badge>}
          {event.amendment && <Badge tone="neutral">Amendment</Badge>}
        </div>
      </div>
      {event.detail && <p className="text-sm break-words">{event.detail}</p>}
      {event.note && <p className="text-sm break-words text-muted-foreground">{event.note}</p>}
      {event.alert && event.alert !== event.note && (
        <p className="text-sm font-medium text-danger break-words">{event.alert}</p>
      )}
    </li>
  );
}

function Timeline({ id }: { id: string }) {
  const [date, setDate] = useState('');
  const [source, setSource] = useState('');
  const [staff, setStaff] = useState('');
  const [category, setCategory] = useState('');
  const [attention, setAttention] = useState(false);
  const [search, setSearch] = useState('');
  const term = useDeferredValue(search).trim().toLowerCase();
  const view = useQuery({
    queryKey: ['daily-reports', 'timeline', id, date],
    refetchInterval: 60_000,
    queryFn: ({ signal }) =>
      getData<TimelineView>(
        `/daily-reports/timeline/residents/${id}${date ? `?date=${date}` : ''}`,
        signal,
      ),
  });
  return (
    <Loaded query={view}>
      {(data) => {
        const categories = [...new Set(data.events.map((event) => event.group))].sort();
        const shown = data.events.filter(
          (event) =>
            (!source || event.source === source) &&
            (!category || event.group === category) &&
            (!staff || event.by === data.staff.find((person) => person.id === staff)?.name) &&
            (!attention || !!event.alert || !!event.status) &&
            (!term ||
              `${event.title} ${event.detail ?? ''} ${event.note ?? ''}`
                .toLowerCase()
                .includes(term)),
        );
        return (
          <div className="grid min-w-0 gap-4">
            <Card className="grid gap-1 p-4">
              <h2 className="text-lg font-semibold break-words">{data.resident.name}</h2>
              <p className="text-sm text-muted-foreground">
                {[data.resident.reference, data.resident.room && `Room ${data.resident.room}`]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </Card>
            <div className="flex flex-wrap items-end gap-2">
              <Button
                variant="secondary"
                size="icon"
                aria-label="Previous day"
                onClick={() => setDate(addDays(data.date, -1))}
              >
                <ChevronLeft aria-hidden />
              </Button>
              <TextField
                label="Day"
                type="date"
                max={data.today}
                value={data.date}
                onChange={(event) => setDate(event.target.value)}
              />
              <Button
                variant="secondary"
                size="icon"
                aria-label="Next day"
                disabled={data.date >= data.today}
                onClick={() => setDate(addDays(data.date, 1))}
              >
                <ChevronRight aria-hidden />
              </Button>
              {data.date !== data.today && (
                <Button variant="ghost" onClick={() => setDate('')}>
                  Today
                </Button>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <SelectMenuField
                label="Show"
                value={source}
                onChange={(event) => setSource(event.target.value)}
              >
                {SOURCES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </SelectMenuField>
              <SelectMenuField
                label="Section"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                <option value="">All sections</option>
                {categories.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </SelectMenuField>
              <SelectMenuField
                label="Recorded by"
                value={staff}
                onChange={(event) => setStaff(event.target.value)}
              >
                <option value="">Everyone</option>
                {data.staff.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
              </SelectMenuField>
              <TextField
                label="Search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={attention}
                onChange={(event) => setAttention(event.target.checked)}
              />
              Only items needing attention
            </label>
            {data.locked !== null && (
              <Alert tone="info">
                {data.locked
                  ? `The report for ${formatDay(data.date)} is locked.`
                  : `The report for ${formatDay(data.date)} is still open.`}
              </Alert>
            )}
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {shown.length} of {data.events.length} items on {formatDay(data.date)}
            </p>
            {shown.length === 0 ? (
              <Card className="p-4">
                <EmptyState
                  title={data.events.length ? 'Nothing matches' : 'Nothing was recorded this day'}
                />
              </Card>
            ) : (
              <ol aria-label="Care timeline" className="grid gap-2">
                {shown.map((event) => (
                  <Event key={`${event.source}-${event.id}`} event={event} />
                ))}
              </ol>
            )}
          </div>
        );
      }}
    </Loaded>
  );
}

/** A resident's day, in the order it happened, from every place care is recorded. */
export function CareTimeline({ initial }: { initial: string | null }) {
  return <ResidentChooser initial={initial}>{(id) => <Timeline id={id} />}</ResidentChooser>;
}
