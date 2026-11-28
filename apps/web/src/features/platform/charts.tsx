'use client';

import type { MonthlyCount } from '@carenest/types';
import { EmptyState } from '@carenest/ui';
import { ChartColumn } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export function monthLabel(month: string, long = false): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    ...(long ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));
}

export const tooltipStyle = {
  contentStyle: {
    background: 'var(--surface-elevated)',
    border: '1px solid var(--border)',
    borderRadius: 8,
    color: 'var(--foreground)',
    fontSize: 12,
  },
  itemStyle: { color: 'var(--foreground)' },
};

const SERIES = [
  { key: 'organizations', name: 'New organizations', color: 'var(--chart-1)' },
  { key: 'accounts', name: 'New accounts', color: 'var(--chart-2)' },
] as const;

/** Both series count new records, so they share one honest axis. */
export function GrowthChart({ data }: { data: MonthlyCount[] }) {
  const still = useReducedMotion();
  const totals = SERIES.map((series) => ({
    ...series,
    total: data.reduce((sum, row) => sum + row[series.key], 0),
  }));
  const active = data.filter((row) => row.organizations + row.accounts > 0);

  if (active.length === 0) {
    return <EmptyState icon={ChartColumn} title="Nothing was added in this period" />;
  }
  return (
    <figure className="min-w-0">
      <figcaption>
        <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {totals.map((series) => (
            <li key={series.key} className="flex items-center gap-1.5">
              <span
                aria-hidden
                className="size-2.5 rounded-sm"
                style={{ background: series.color }}
              />
              {series.name}
              <span className="font-semibold tabular-nums">{series.total}</span>
            </li>
          ))}
        </ul>
      </figcaption>
      <div
        className="h-56 @5xl:h-64"
        role="img"
        aria-label={`${totals.map((s) => `${s.name}: ${s.total}`).join(', ')} in the last ${data.length} months`}
      >
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 1, height: 1 }}>
          <BarChart data={data} barGap={2} margin={{ top: 4, right: 4, bottom: 0, left: -28 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="month"
              tickFormatter={(value: string) => monthLabel(value)}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: 'var(--border)' }}
              minTickGap={8}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              cursor={{ fill: 'var(--border)', opacity: 0.4 }}
              labelFormatter={(value) => monthLabel(String(value), true)}
              {...tooltipStyle}
            />
            {SERIES.map((series) => (
              <Bar
                key={series.key}
                dataKey={series.key}
                name={series.name}
                fill={series.color}
                radius={[4, 4, 0, 0]}
                maxBarSize={18}
                isAnimationActive={!still}
                animationDuration={350}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      {active.length === 1 && data.length > 1 && (
        <p className="mt-2 text-xs text-muted-foreground">
          Only {monthLabel(active[0]!.month, true)} has records so far. A trend appears as history
          builds up.
        </p>
      )}
    </figure>
  );
}

export function GrowthTable({ data }: { data: MonthlyCount[] }) {
  return (
    <details className="text-sm">
      <summary className="flex min-h-11 cursor-pointer items-center font-medium text-primary">
        View as table
      </summary>
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Growth by month">
        <table className="w-full text-left tabular-nums">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-1 font-medium">Month</th>
              <th className="py-1 text-right font-medium">Organizations</th>
              <th className="py-1 text-right font-medium">Accounts</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {data.map((row) => (
              <tr key={row.month}>
                <th scope="row" className="py-1 font-normal">
                  {monthLabel(row.month, true)}
                </th>
                <td className="py-1 text-right">{row.organizations}</td>
                <td className="py-1 text-right">{row.accounts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
