'use client';

import type { PlatformOverview } from '@carenest/types';
import { SelectField, Skeleton } from '@carenest/ui';
import {
  Building,
  Building2,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { motion } from 'motion/react';
import { type ReactNode, useState } from 'react';
import { ActivityFeed } from '@/components/dashboard/activity-feed';
import { DashboardSkeleton } from '@/components/dashboard/dashboard-skeleton';
import { FacilitiesOverview } from '@/components/dashboard/facilities-overview';
import { Figures } from '@/components/dashboard/figures';
import { QuickActionGrid, type Tile } from '@/components/dashboard/quick-action-grid';
import { StatCard } from '@/components/dashboard/stat-card';
import { SubscriptionOverview } from '@/components/dashboard/subscription-overview';
import { SystemHealthSummary } from '@/components/dashboard/system-health-card';
import { UserDistribution } from '@/components/dashboard/user-distribution';
import { useUser } from '@/features/auth/session';
import { useQuickActions } from '@/features/navigation/quick-actions';
import { GrowthChart, GrowthTable } from './charts';
import { useFacilityPreview, usePlatformHealth, usePlatformOverview } from './queries';
import { Loaded, Panel, PanelLink } from './section';

function Rise({
  index,
  className,
  children,
}: {
  index: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <motion.div
      className={className}
      // Only position animates, so figures are readable from the first frame.
      initial={{ y: 12 }}
      animate={{ y: 0 }}
      transition={{ duration: 0.3, delay: index * 0.05, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  );
}

const thisMonth = (count: number | undefined) => (count ? `+${count} added this month` : undefined);

function Statistics({ data }: { data: PlatformOverview }) {
  const { href } = useUser();
  const latest = data.growth.at(-1);
  const { denied24h, critical24h } = data.security;
  const { locked } = data.accounts;
  const inactive = data.organizations.total - data.organizations.active;
  const cards = [
    {
      label: 'Organizations',
      value: data.organizations.total,
      detail: `${data.organizations.active} active · ${inactive} not active`,
      trend: thisMonth(latest?.organizations),
      href: href('organizations'),
      icon: Building2,
      tone: 'teal',
    },
    {
      label: 'Facilities',
      value: data.facilities.total,
      detail: `${data.branches} ${data.branches === 1 ? 'branch' : 'branches'} · capacity ${data.facilities.capacity}`,
      href: href('facilities'),
      icon: Building,
      tone: 'blue',
    },
    {
      label: 'System users',
      value: data.accounts.total,
      detail: `${data.accounts.active} active · ${data.accounts.staff} staff`,
      trend: thisMonth(latest?.accounts),
      href: href('users'),
      icon: Users,
      tone: 'purple',
    },
    {
      label: 'Security events, 24 h',
      value: denied24h + critical24h,
      detail: `${denied24h} refused · ${critical24h} critical · ${locked} locked`,
      href: href('audit-logs'),
      icon: critical24h || denied24h || locked ? ShieldAlert : ShieldCheck,
      tone: critical24h ? 'danger' : denied24h || locked ? 'warning' : 'success',
    },
  ] as const;

  return (
    <section aria-label="Overview" className="grid gap-4 @sm:grid-cols-2 @4xl:grid-cols-4">
      {cards.map((card, index) => (
        <Rise key={card.label} index={index}>
          <StatCard {...card} />
        </Rise>
      ))}
    </section>
  );
}

function Growth({ growth }: { growth: PlatformOverview['growth'] }) {
  const [months, setMonths] = useState(12);
  const shown = growth.slice(-months);
  return (
    <Panel
      title="Platform growth"
      className="h-full"
      action={
        <SelectField
          label="Period"
          className="w-40 [&_label]:sr-only"
          value={String(months)}
          onChange={(event) => setMonths(Number(event.target.value))}
        >
          <option value="3">Last 3 months</option>
          <option value="6">Last 6 months</option>
          <option value="12">Last 12 months</option>
        </SelectField>
      }
    >
      <GrowthChart data={shown} />
      <GrowthTable data={shown} />
    </Panel>
  );
}

function Health() {
  const { href } = useUser();
  const health = usePlatformHealth();
  return (
    <Panel title="System health">
      <Loaded query={health}>
        {(data) => (
          <SystemHealthSummary
            health={data}
            detailsHref={href('system-health')}
            refreshing={health.isFetching}
            onRefresh={() => void health.refetch()}
          />
        )}
      </Loaded>
    </Panel>
  );
}

function QuickActions() {
  const { can, href } = useUser();
  const creating = useQuickActions();
  const destinations: (Tile | false)[] = [
    (can('staff.manage') || can('admin_accounts.manage')) && {
      label: 'Manage roles',
      href: href('roles'),
      icon: ShieldCheck,
    },
    can('audit_logs.read') && { label: 'Audit logs', href: href('audit-logs'), icon: ScrollText },
    can('platform_settings.manage') && {
      label: 'Platform settings',
      href: href('platform-settings'),
      icon: SlidersHorizontal,
    },
  ];
  return (
    <Panel title="Quick actions">
      <QuickActionGrid actions={[...creating, ...destinations.filter((tile) => !!tile)]} />
    </Panel>
  );
}

function Facilities() {
  const { href } = useUser();
  const facilities = useFacilityPreview();
  return (
    <Panel
      title="Facilities overview"
      action={<PanelLink href={href('facilities')}>View all</PanelLink>}
    >
      <Loaded query={facilities} pending={<Skeleton className="h-48" />}>
        {(data) => <FacilitiesOverview facilities={data} listHref={href('facilities')} />}
      </Loaded>
    </Panel>
  );
}

/** Rows respond to the space available beside the sidebar, not to the width of the window. */
export function PlatformDashboard() {
  const { can, href } = useUser();
  const overview = usePlatformOverview();

  return (
    <Loaded query={overview} pending={<DashboardSkeleton />}>
      {(data) => (
        <div className="@container grid gap-4">
          <Statistics data={data} />

          <div className="grid items-start gap-4 @2xl:grid-cols-2 @5xl:grid-cols-12">
            <Rise index={4} className="min-w-0 self-stretch @2xl:col-span-2 @5xl:col-span-6">
              <Growth growth={data.growth} />
            </Rise>
            <Rise index={5} className="min-w-0 @5xl:col-span-3">
              <Panel title="User distribution">
                <UserDistribution roles={data.roles} accounts={data.accounts.total} />
              </Panel>
            </Rise>
            <Rise index={6} className="min-w-0 @5xl:col-span-3">
              <Health />
            </Rise>
          </div>

          <div className="grid items-start gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
            <QuickActions />
            <Panel
              title="Recent platform activity"
              action={<PanelLink href={href('audit-logs')}>View all</PanelLink>}
            >
              <ActivityFeed entries={data.recentActivity} />
            </Panel>
            <Facilities />
          </div>

          <div className="grid items-start gap-4 @2xl:grid-cols-2">
            <Panel
              title="Subscriptions"
              action={<PanelLink href={href('subscriptions')}>Manage</PanelLink>}
            >
              <SubscriptionOverview
                summary={data.subscriptionSummary}
                plans={data.subscriptions}
                createHref={
                  can('subscriptions.manage') ? `${href('subscriptions')}?new=plan` : undefined
                }
              />
            </Panel>
            <Panel
              title="Security summary"
              action={<PanelLink href={href('sessions')}>Sessions</PanelLink>}
            >
              <Figures
                items={[
                  ['Active sessions', data.security.activeSessions],
                  ['Locked accounts', data.accounts.locked],
                  ['Refused, 24 h', data.security.denied24h],
                  ['Critical, 24 h', data.security.critical24h],
                ]}
              />
            </Panel>
          </div>
        </div>
      )}
    </Loaded>
  );
}
