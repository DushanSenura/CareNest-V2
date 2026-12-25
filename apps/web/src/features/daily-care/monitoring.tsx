'use client';

import type { ChartPoint, ChartSeries, ChartsView } from '@carenest/types';
import { Badge, Card, EmptyState, SelectMenuField } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { useReducedMotion } from 'motion/react';
import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Loaded } from '@/features/platform/section';
import { tooltipStyle } from '@/features/platform/charts';
import { getData } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ResidentChooser } from './resident-chooser';

const RANGES = [
  [7, 'Last 7 days'],
  [14, 'Last 14 days'],
  [30, 'Last 30 days'],
  [90, 'Last 90 days'],
] as const;
const GROUPS = ['Vital signs', 'Food and fluids', 'Elimination'] as const;
const COLORS = ['var(--chart-1)', 'var(--chart-2)'];

const day = (date: string) =>
  new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );
const when = (point: ChartPoint, timezone: string) =>
  point.at ? formatDateTime(point.at, timezone) : day(point.date);
/** The period shown, in the facility's time zone, whose days the readings are grouped by. */
type Period = Pick<ChartsView, 'startsAt' | 'endsAt' | 'timezone'>;
const shown = (point: ChartPoint) =>
  point.second === null ? `${point.value}` : `${point.value}/${point.second}`;
const hasData = (series: ChartSeries) => series.points.some((point) => point.value !== null);

const axis = {
  tick: { fill: 'var(--muted-foreground)', fontSize: 12 },
  tickLine: false,
} as const;

/** A reading outside approved limits is a diamond as well as a colour, so it never relies on hue. */
function Dot({
  cx,
  cy,
  payload,
  color,
}: {
  cx?: number;
  cy?: number;
  payload?: { flagged: boolean };
  color: string;
}) {
  if (cx === undefined || cy === undefined) return null;
  if (payload?.flagged) {
    return (
      <rect
        x={cx - 5}
        y={cy - 5}
        width={10}
        height={10}
        transform={`rotate(45 ${cx} ${cy})`}
        fill="var(--danger)"
        stroke="var(--surface)"
        strokeWidth={2}
      />
    );
  }
  return <circle cx={cx} cy={cy} r={4} fill={color} stroke="var(--surface)" strokeWidth={2} />;
}

function Readings({ series, period }: { series: ChartSeries; period: Period }) {
  const facilityDay = (value: number) =>
    new Intl.DateTimeFormat(undefined, {
      day: 'numeric',
      month: 'short',
      timeZone: period.timezone,
    }).format(value);
  const still = useReducedMotion();
  const data = series.points.flatMap((point) =>
    point.value === null || !point.at
      ? []
      : [
          {
            t: Date.parse(point.at),
            first: point.value,
            second: point.second,
            flagged: point.flagged,
          },
        ],
  );
  const paired = series.labels.length > 1;
  return (
    <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 1, height: 1 }}>
      <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey="t"
          type="number"
          scale="time"
          domain={[Date.parse(period.startsAt), Date.parse(period.endsAt)]}
          tickFormatter={facilityDay}
          axisLine={{ stroke: 'var(--border)' }}
          minTickGap={24}
          {...axis}
        />
        <YAxis
          domain={[
            (min: number) => Math.floor(min - Math.max(2, min * 0.05)),
            (max: number) => Math.ceil(max + Math.max(2, max * 0.05)),
          ]}
          axisLine={false}
          width={44}
          {...axis}
        />
        <Tooltip
          cursor={{ stroke: 'var(--border)' }}
          labelFormatter={(value) =>
            formatDateTime(new Date(Number(value)).toISOString(), period.timezone)
          }
          {...tooltipStyle}
        />
        <Line
          type="monotone"
          dataKey="first"
          name={series.labels[0]}
          stroke={COLORS[0]}
          strokeWidth={2}
          dot={(props) => <Dot key={props.index} {...props} color={COLORS[0]!} />}
          activeDot={{ r: 5 }}
          connectNulls
          isAnimationActive={!still}
        />
        {paired && (
          <Line
            type="monotone"
            dataKey="second"
            name={series.labels[1]}
            stroke={COLORS[1]}
            strokeWidth={2}
            dot={(props) => <Dot key={props.index} {...props} color={COLORS[1]!} />}
            activeDot={{ r: 5 }}
            connectNulls
            isAnimationActive={!still}
          />
        )}
      </LineChart>
    </ResponsiveContainer>
  );
}

function Daily({ series }: { series: ChartSeries }) {
  const still = useReducedMotion();
  return (
    <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 1, height: 1 }}>
      <BarChart data={series.points} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey="date"
          tickFormatter={day}
          axisLine={{ stroke: 'var(--border)' }}
          minTickGap={16}
          {...axis}
        />
        <YAxis allowDecimals={false} axisLine={false} width={44} {...axis} />
        <Tooltip
          cursor={{ fill: 'var(--border)', opacity: 0.4 }}
          labelFormatter={(value) => day(String(value))}
          formatter={(value) => [`${value} ${series.unit}`, series.labels[0]]}
          {...tooltipStyle}
        />
        {series.target !== null && (
          <ReferenceLine
            y={series.target}
            stroke="var(--muted-foreground)"
            strokeDasharray="4 4"
            label={{
              value: `Target ${series.target}`,
              position: 'insideTopRight',
              fill: 'var(--muted-foreground)',
              fontSize: 12,
            }}
          />
        )}
        <Bar
          dataKey="value"
          name={series.labels[0]}
          fill={COLORS[0]}
          radius={[4, 4, 0, 0]}
          maxBarSize={18}
          isAnimationActive={!still}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

function Table({ series, timezone }: { series: ChartSeries; timezone: string }) {
  const rows = series.points.filter((point) => point.value !== null);
  return (
    <details className="text-sm">
      <summary className="flex min-h-11 cursor-pointer items-center font-medium text-primary">
        View as table
      </summary>
      <div
        className="max-h-64 overflow-auto"
        tabIndex={0}
        role="region"
        aria-label={`${series.title} as a table`}
      >
        <table className="w-full text-left tabular-nums">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-1 font-medium">{series.kind === 'line' ? 'Time' : 'Day'}</th>
              <th className="py-1 text-right font-medium">
                {series.labels.join(' / ')} ({series.unit})
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((point, index) => (
              <tr key={index}>
                <th scope="row" className="py-1 font-normal">
                  {when(point, timezone)}
                </th>
                <td className="py-1 text-right">
                  {shown(point)}
                  {point.flagged && ' · outside limits'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function SeriesCard({ series, period }: { series: ChartSeries; period: Period }) {
  const values = series.points.filter((point) => point.value !== null);
  const latest = values.at(-1);
  const numbers = values.map((point) => point.value as number);
  const flagged = values.filter((point) => point.flagged).length;
  const summary = `${series.title}: ${
    latest ? `latest ${shown(latest)} ${series.unit}` : 'no readings'
  }${numbers.length ? `, range ${Math.min(...numbers)} to ${Math.max(...numbers)}` : ''}`;
  return (
    <Card className="grid min-w-0 content-start gap-2 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="font-medium">{series.title}</h4>
        {latest && (
          <p className="text-sm text-muted-foreground">
            <span className="font-semibold text-foreground tabular-nums">{shown(latest)}</span>{' '}
            {series.unit} · {when(latest, period.timezone)}
          </p>
        )}
      </div>
      {series.labels.length > 1 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Key">
          {series.labels.map((label, index) => (
            <li key={label} className="flex items-center gap-1.5">
              <span
                aria-hidden
                className="h-0.5 w-4 rounded"
                style={{ background: COLORS[index] }}
              />
              {label}
            </li>
          ))}
        </ul>
      )}
      <div className="h-48" role="img" aria-label={summary}>
        {series.kind === 'line' ? (
          <Readings series={series} period={period} />
        ) : (
          <Daily series={series} />
        )}
      </div>
      {flagged > 0 && (
        <p className="text-xs">
          <Badge tone="danger">◆ Outside approved limits</Badge> {flagged}{' '}
          {flagged === 1 ? 'reading' : 'readings'}
        </p>
      )}
      {series.note && <p className="text-xs text-muted-foreground">{series.note}</p>}
      <Table series={series} timezone={period.timezone} />
    </Card>
  );
}

function Charts({ id }: { id: string }) {
  const [days, setDays] = useState(14);
  const view = useQuery({
    queryKey: ['daily-reports', 'charts', id, days],
    refetchInterval: 120_000,
    queryFn: ({ signal }) =>
      getData<ChartsView>(`/daily-reports/charts/residents/${id}?days=${days}`, signal),
  });
  return (
    <Loaded query={view}>
      {(data) => {
        const empty = data.series.filter((series) => !hasData(series));
        return (
          <div className="grid min-w-0 gap-4">
            <Card className="flex flex-wrap items-end justify-between gap-3 p-4">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold break-words">{data.resident.name}</h2>
                <p className="text-sm text-muted-foreground">
                  {[data.resident.reference, data.resident.room && `Room ${data.resident.room}`]
                    .filter(Boolean)
                    .join(' · ')}
                  {' · '}
                  {day(data.from)} to {day(data.to)}
                </p>
              </div>
              <SelectMenuField
                label="Period"
                value={String(days)}
                onChange={(event) => setDays(Number(event.target.value))}
              >
                {RANGES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </SelectMenuField>
            </Card>
            {data.series.length === 0 ? (
              <Card className="p-4">
                <EmptyState
                  title="Your role has no measures to chart"
                  description="Vital signs, food, fluids and elimination are shown to roles that may read them."
                />
              </Card>
            ) : (
              GROUPS.map((group) => {
                const list = data.series.filter(
                  (series) => series.group === group && hasData(series),
                );
                if (list.length === 0) return null;
                return (
                  <section key={group} aria-label={group} className="grid gap-3">
                    <h3 className="font-medium">{group}</h3>
                    <div className="grid gap-3 lg:grid-cols-2">
                      {list.map((series) => (
                        <SeriesCard key={series.key} series={series} period={data} />
                      ))}
                    </div>
                  </section>
                );
              })
            )}
            {empty.length > 0 && data.series.length > 0 && (
              <p className="text-sm text-muted-foreground">
                Nothing recorded in this period for:{' '}
                {empty.map((series) => series.title).join(', ')}.
              </p>
            )}
          </div>
        );
      }}
    </Loaded>
  );
}

/** Measures recorded for a resident over time. Each has its own chart and its own scale. */
export function MonitoringCharts({ initial }: { initial: string | null }) {
  return <ResidentChooser initial={initial}>{(id) => <Charts id={id} />}</ResidentChooser>;
}
