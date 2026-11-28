import type { AuditEntry } from '@carenest/types';
import { cn, EmptyState } from '@carenest/ui';
import {
  Building,
  Building2,
  CreditCard,
  History,
  type LucideIcon,
  Settings,
  ShieldAlert,
  UserRound,
} from 'lucide-react';
import { describeAction, formatDateTime, formatRelative, humanise } from '@/lib/format';

function look(entry: AuditEntry): { icon: LucideIcon; tint: string } {
  if (entry.severity === 'CRITICAL') return { icon: ShieldAlert, tint: 'text-danger' };
  if (/subscription|plan/.test(entry.action)) return { icon: CreditCard, tint: 'text-tone-purple' };
  if (entry.category === 'ACCOUNT') return { icon: UserRound, tint: 'text-tone-purple' };
  if (entry.resourceType === 'organization') return { icon: Building2, tint: 'text-tone-teal' };
  if (entry.category === 'ORGANIZATION') return { icon: Building, tint: 'text-tone-blue' };
  return { icon: Settings, tint: 'text-tone-teal' };
}

export function ActivityFeed({ entries }: { entries: AuditEntry[] }) {
  if (entries.length === 0) {
    return <EmptyState icon={History} title="No administrative activity yet" />;
  }
  return (
    <ul aria-label="Recent activity" className="divide-y">
      {entries.map((entry) => {
        const { icon: Icon, tint } = look(entry);
        return (
          <li key={entry.id} className="flex items-start gap-2.5 py-2">
            <span className={cn('relative flex size-8 shrink-0 items-center justify-center', tint)}>
              <span aria-hidden className="absolute inset-0 rounded-full bg-current opacity-12" />
              <Icon aria-hidden className="relative size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm leading-snug font-medium">{describeAction(entry.action)}</p>
              <p className="truncate text-xs text-muted-foreground">
                {humanise(entry.resourceType)} · {entry.actor?.name ?? 'System'}
              </p>
            </div>
            <time
              dateTime={entry.occurredAt}
              title={formatDateTime(entry.occurredAt)}
              className="shrink-0 text-xs text-muted-foreground"
            >
              {formatRelative(entry.occurredAt)}
            </time>
          </li>
        );
      })}
    </ul>
  );
}
