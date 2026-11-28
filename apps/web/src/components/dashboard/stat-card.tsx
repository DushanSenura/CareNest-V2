import { cn } from '@carenest/ui';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

const TONES = {
  teal: 'text-tone-teal',
  blue: 'text-tone-blue',
  purple: 'text-tone-purple',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
} as const;

export type StatTone = keyof typeof TONES;

export function StatCard({
  label,
  value,
  detail,
  trend,
  href,
  icon: Icon,
  tone,
}: {
  label: string;
  value: ReactNode;
  detail?: string;
  /** Only for figures that really are compared over time. */
  trend?: string;
  href: string;
  icon: LucideIcon;
  tone: StatTone;
}) {
  return (
    <Link
      href={href}
      className="group relative flex h-full min-w-0 items-start gap-3 overflow-hidden rounded-xl border bg-surface p-4 shadow-card transition duration-150 hover:-translate-y-0.5 hover:shadow-lg"
    >
      <svg
        aria-hidden
        focusable="false"
        viewBox="0 0 120 60"
        preserveAspectRatio="none"
        className={cn(
          'pointer-events-none absolute right-0 bottom-0 h-14 w-32 opacity-10 transition-opacity group-hover:opacity-20',
          TONES[tone],
        )}
      >
        <path d="M120 0C88 8 92 40 56 44 32 47 20 52 0 60h120Z" fill="currentColor" />
      </svg>
      <span
        className={cn(
          'relative flex size-11 shrink-0 items-center justify-center rounded-xl',
          TONES[tone],
        )}
      >
        {/* A tint of the icon's own colour. */}
        <span aria-hidden className="absolute inset-0 rounded-xl bg-current opacity-12" />
        <Icon aria-hidden className="relative size-5" />
      </span>
      <span className="relative min-w-0">
        <span className="block text-sm font-medium text-muted-foreground">{label}</span>
        <span className="block text-3xl leading-tight font-bold tabular-nums">{value}</span>
        {detail && <span className="block text-xs text-muted-foreground">{detail}</span>}
        {trend && <span className="mt-0.5 block text-xs font-medium text-primary">{trend}</span>}
      </span>
    </Link>
  );
}
