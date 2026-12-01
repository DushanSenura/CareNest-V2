'use client';

import type { DailyContent, DailyReportDetail } from '@carenest/types';
import { Badge, cn } from '@carenest/ui';
import {
  DAILY_CATEGORY_INFO,
  type DailyCategoryKey,
  describeDailyData,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useUser } from '@/features/auth/session';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';

export const reportKey = (id: string | undefined, revision?: number) =>
  ['daily-reports', id, revision ?? 'current'] as const;

export function useReport(id: string | undefined, revision?: number) {
  return useQuery({
    enabled: Boolean(id),
    queryKey: reportKey(id, revision),
    // Others write to the same report during the day.
    refetchInterval: revision === undefined ? 30_000 : false,
    queryFn: ({ signal }) =>
      getData<DailyReportDetail>(
        revision === undefined
          ? `/daily-reports/${id}`
          : `/daily-reports/${id}/revisions/${revision}`,
        signal,
      ),
  });
}

export const categoryTitle = (key: string) =>
  DAILY_CATEGORY_INFO.find((item) => item.key === key)?.title ?? humanise(key);

export const SHIFT_LABELS: Record<string, string> = {
  ALL: 'All day',
  MORNING: 'Morning',
  AFTERNOON: 'Afternoon',
  EVENING: 'Evening',
  NIGHT: 'Night',
};

type Tone = 'neutral' | 'success' | 'warning' | 'danger';
const TONES: Record<string, Tone> = {
  MISSING: 'danger',
  DRAFT: 'warning',
  FINALIZED: 'success',
  AMENDED: 'success',
  NOT_REVIEWED: 'neutral',
  REVIEW_REQUIRED: 'danger',
  REVIEWED: 'success',
  COMPLETED: 'success',
  PENDING: 'neutral',
  OVERDUE: 'warning',
  MISSED: 'danger',
  DECLINED: 'neutral',
  NOT_APPLICABLE: 'neutral',
  REQUIRES_REVIEW: 'danger',
  OPEN: 'warning',
  APPROVED: 'success',
  REJECTED: 'neutral',
  DENIED: 'neutral',
  REVOKED: 'neutral',
};

/** A state in words, with a colour that only repeats what the words say. */
export const ReportBadge = ({ value, label }: { value: string; label?: string }) => (
  <Badge tone={TONES[value] ?? 'neutral'}>{label ?? humanise(value)}</Badge>
);

export function ProgressBar({ percent, label }: { percent: number | null; label: string }) {
  if (percent === null) {
    return <p className="text-sm text-muted-foreground">{label}: nothing scheduled</p>;
  }
  const shown = Math.min(percent, 100);
  return (
    <div className="grid gap-1">
      <div className="flex justify-between gap-2 text-sm">
        <span>{label}</span>
        <span className="font-medium tabular-nums">{percent}%</span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shown}
        className="h-2 overflow-hidden rounded-full bg-foreground/10"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none"
          style={{ width: `${shown}%` }}
        />
      </div>
    </div>
  );
}

/** How long the day stays open. The server decides; this only informs. */
export function Countdown({ until, onEnd }: { until: string; onEnd: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  const minutes = Math.max(0, Math.ceil((Date.parse(until) - now) / 60_000));
  useEffect(() => {
    if (minutes === 0) onEnd();
  }, [minutes, onEnd]);
  return (
    <p className={cn('text-sm font-medium', minutes <= 60 && 'text-danger')}>
      {minutes === 0
        ? 'Locking now'
        : `Locks at midnight, in ${minutes >= 60 ? `${Math.floor(minutes / 60)} h ` : ''}${minutes % 60} min`}
    </p>
  );
}

/** One category as it was recorded. An empty category says so. */
export function categoryLines(content: DailyContent, category: string, shift = 'ALL') {
  const within = (value: string | null) => shift === 'ALL' || value === shift;
  return {
    entries: content.entries.filter((entry) => entry.category === category && within(entry.shift)),
    sources: content.sources.filter((item) => item.category === category && within(item.shift)),
    checks: content.checks.filter((check) => check.category === category && within(check.shift)),
  };
}

export const entryText = (category: string, data: Record<string, unknown>) =>
  describeDailyData(category as DailyCategoryKey, data);

/** The sections of the module the signed-in role may open. */
export function ReportSections() {
  const { user, can, href } = useUser();
  const pathname = usePathname();
  const caregiver = user.assignment.role === 'CAREGIVER';
  const links = [
    {
      path: caregiver ? href('daily-care') : href('daily-reports'),
      label: caregiver ? 'Daily care' : 'Reports',
      shown: true,
    },
    {
      path: href('daily-reports/overview'),
      label: 'Overview',
      shown: can('daily_reports.monitor'),
    },
    {
      path: href('daily-reports/corrections'),
      label: 'Corrections',
      shown: can('daily_reports.request_amendment') || can('daily_reports.amend_finalized'),
    },
    {
      path: href('daily-reports/access'),
      label: 'Exceptional access',
      shown: can('daily_reports.grant_access'),
    },
  ].filter((link) => link.shown);
  if (links.length < 2) return null;
  return (
    <nav
      aria-label="Daily report sections"
      className="flex flex-wrap gap-1 rounded-xl border bg-surface p-1 print:hidden"
    >
      {links.map((link) => (
        <Link
          key={link.path}
          href={link.path}
          aria-current={pathname === link.path ? 'page' : undefined}
          className={cn(
            'inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium',
            pathname === link.path
              ? 'bg-primary/10 text-primary'
              : 'text-muted-foreground hover:bg-primary/5',
          )}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
