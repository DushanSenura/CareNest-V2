'use client';

import type { TrendSeries } from '@carenest/types';
import { Card, CardContent, CardHeader, CardTitle } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useUser } from '@/features/auth/session';
import { getData } from '@/lib/api';

const monthName = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString(undefined, {
    month: 'short',
    timeZone: 'UTC',
  });

function Series({ series }: { series: TrendSeries }) {
  const { href } = useUser();
  const most = Math.max(...series.points.map((p) => p.value), 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{series.title}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        {most === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing recorded in these months.</p>
        ) : (
          <ul aria-label={`${series.title} by month`} className="grid grid-cols-6 gap-1">
            {series.points.map((point) => (
              <li
                key={point.month}
                title={`${point.month}: ${point.value.toLocaleString()}`}
                className="grid justify-items-center gap-1 text-xs"
              >
                <span className="tabular-nums">{point.value.toLocaleString()}</span>
                <span aria-hidden className="flex h-16 w-full items-end justify-center">
                  <span
                    className="block w-4 rounded-t bg-primary"
                    style={{ height: `${(point.value / most) * 100}%` }}
                  />
                </span>
                <span className="text-muted-foreground">{monthName(point.month)}</span>
              </li>
            ))}
          </ul>
        )}
        {series.report && (
          <Link
            href={`${href('reports')}?report=${series.report}`}
            aria-label={`View report: ${series.title}`}
            className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline"
          >
            View report
          </Link>
        )}
      </CardContent>
    </Card>
  );
}

/** The last six months, for whatever the role may read. */
export function TrendPanels() {
  const trends = useQuery({
    queryKey: ['dashboard', 'trends'],
    queryFn: ({ signal }) => getData<TrendSeries[]>('/dashboard/trends', signal),
  });
  if (!trends.data?.length) return null;
  return (
    <section
      aria-label="Trends over six months"
      className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3"
    >
      {trends.data.map((series) => (
        <Series key={series.key} series={series} />
      ))}
    </section>
  );
}
