import type { PlatformHealth, ServiceState } from '@carenest/types';
import { Button, cn } from '@carenest/ui';
import {
  Cog,
  CircleCheck,
  CircleHelp,
  CircleX,
  Database,
  HardDrive,
  Layers,
  type LucideIcon,
  RefreshCw,
  Server,
} from 'lucide-react';
import { PanelLink } from '@/features/platform/section';

const SERVICE_ICONS: Record<string, LucideIcon> = {
  API: Server,
  Database,
  'Cache and job queue': Layers,
  'Private file storage': HardDrive,
  'Background worker': Cog,
};

const STATES: Record<ServiceState, { label: string; icon: LucideIcon; className: string }> = {
  up: { label: 'Operational', icon: CircleCheck, className: 'text-success' },
  down: { label: 'Unavailable', icon: CircleX, className: 'text-danger' },
  unknown: { label: 'Unknown', icon: CircleHelp, className: 'text-muted-foreground' },
};

export function ServiceStatusRow({ name, state }: { name: string; state: ServiceState }) {
  const Icon = SERVICE_ICONS[name] ?? Server;
  const status = STATES[state];
  return (
    <li className="flex items-center gap-2.5 py-2 text-sm">
      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      {/* Name and status share a line only where the card is wide enough for both. */}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 @[18rem]:flex-row @[18rem]:items-center @[18rem]:justify-between @[18rem]:gap-2">
        <span className="font-medium">{name}</span>
        <span
          className={cn('flex shrink-0 items-center gap-1 text-xs font-medium', status.className)}
        >
          <status.icon aria-hidden className="size-4" />
          {status.label}
        </span>
      </span>
    </li>
  );
}

export function SystemHealthSummary({
  health,
  refreshing,
  onRefresh,
  detailsHref,
}: {
  health: PlatformHealth;
  refreshing: boolean;
  onRefresh: () => void;
  detailsHref: string;
}) {
  return (
    <div className="@container">
      <ul aria-label="Service status" className="divide-y">
        {health.services.map((service) => (
          <ServiceStatusRow key={service.name} {...service} />
        ))}
      </ul>
      <div className="mt-1 border-t pt-2">
        <p className="text-xs text-muted-foreground">
          Last checked{' '}
          <time dateTime={health.checkedAt}>
            {new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' }).format(
              new Date(health.checkedAt),
            )}
          </time>
        </p>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2">
          <Button
            variant="ghost"
            size="sm"
            className="-ml-3"
            aria-label="Refresh system health"
            loading={refreshing}
            onClick={onRefresh}
          >
            {!refreshing && <RefreshCw aria-hidden />}
            Refresh
          </Button>
          <PanelLink href={detailsHref}>View details</PanelLink>
        </div>
      </div>
    </div>
  );
}
