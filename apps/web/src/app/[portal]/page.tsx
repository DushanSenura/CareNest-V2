'use client';

import type { LoginHistoryEntry } from '@carenest/types';
import { Card, CardContent, CardHeader, CardTitle, ErrorState, Skeleton } from '@carenest/ui';
import type { Permission } from '@carenest/permissions';
import { useQuery } from '@tanstack/react-query';
import {
  Building,
  Building2,
  ClipboardList,
  Contact,
  type LucideIcon,
  MapPin,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { StatCard, type StatTone } from '@/components/dashboard/stat-card';
import { WelcomeBanner } from '@/components/dashboard/welcome-banner';
import Link from 'next/link';
import { useUser } from '@/features/auth/session';
import { roleLabel } from '@/features/navigation/config';
import { placeOf } from '@/features/navigation/context-dialog';
import { CarePanels } from '@/features/care/care-panels';
import { FamilyPanel } from '@/features/family/portal';
import { ClinicalPanels, RehabPanels } from '@/features/clinical/clinical-panels';
import { MedicationPanels } from '@/features/medication/medication-panels';
import { PlatformDashboard } from '@/features/platform/dashboard';
import { OperationsPanels, useOperationsSummary } from '@/features/residents/operations-panels';
import { useQuickActions } from '@/features/navigation/quick-actions';
import {
  ActivityPanel,
  MealPanels,
  ReceptionPanel,
  TransportPanel,
} from '@/features/engagement/panels';
import { FinancePanels, InventoryPanel, MaintenancePanel } from '@/features/finance/panels';
import { RemindersPanel, WorkforcePanels } from '@/features/schedule/work-panels';
import { TrendPanels } from '@/features/reporting/trends';
import { api, errorMessage, getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

const SUMMARY_PERMISSIONS: Permission[] = [
  'facilities.read',
  'branches.read',
  'residents.read',
  'residents.read_directory',
  'admissions.read',
];

const TREND_PERMISSIONS: Permission[] = [
  'residents.read',
  'incidents.read',
  'daily_care.read',
  'vitals.read',
  'staff.read',
  'billing.read',
  'maintenance.read',
];

const STATISTICS: {
  label: string;
  path: string;
  segment: string;
  icon: LucideIcon;
  anyOf: Permission[];
  tone: StatTone;
}[] = [
  {
    label: 'Organizations',
    path: 'organizations',
    segment: 'organizations',
    icon: Building2,
    tone: 'teal',
    anyOf: ['organizations.manage'],
  },
  {
    label: 'Facilities',
    path: 'facilities',
    segment: 'facilities',
    icon: Building,
    tone: 'blue',
    anyOf: ['facilities.read'],
  },
  {
    label: 'Branches',
    path: 'branches',
    segment: 'facilities',
    icon: MapPin,
    tone: 'teal',
    anyOf: ['branches.read'],
  },
  {
    label: 'Residents',
    path: 'residents',
    segment: 'residents',
    icon: Contact,
    tone: 'teal',
    anyOf: ['residents.read', 'residents.read_directory'],
  },
  {
    label: 'Applications',
    path: 'admissions/applications',
    segment: 'admissions',
    icon: ClipboardList,
    tone: 'blue',
    anyOf: ['admissions.read'],
  },
  {
    label: 'Accounts',
    path: 'users',
    segment: 'users',
    icon: Users,
    tone: 'purple',
    anyOf: ['staff.manage', 'admin_accounts.manage'],
  },
];

/** A live count from the server, limited to the caller's scope. */
function Statistic({ label, path, segment, icon, tone }: (typeof STATISTICS)[number]) {
  const { href } = useUser();
  const count = useQuery({
    queryKey: [path, 'count'],
    queryFn: async ({ signal }) =>
      (await api.request<unknown[]>(`/${path}?pageSize=1`, { signal })).meta.pagination!.totalItems,
  });
  return (
    <StatCard
      label={label}
      href={href(segment)}
      icon={icon}
      tone={tone}
      value={
        count.isPending ? (
          <Skeleton className="mt-1 h-7 w-12" />
        ) : count.error ? (
          <span className="text-sm font-medium text-danger">Unavailable</span>
        ) : (
          count.data
        )
      }
    />
  );
}

function RecentActivity() {
  const history = useQuery({
    queryKey: ['auth', 'history'],
    queryFn: ({ signal }) => getData<LoginHistoryEntry[]>('/auth/history', signal),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your recent security activity</CardTitle>
      </CardHeader>
      <CardContent>
        {history.isPending ? (
          <Skeleton className="h-32" />
        ) : history.error ? (
          <ErrorState
            title="Could not load activity"
            description={errorMessage(history.error)}
            onRetry={() => history.refetch()}
          />
        ) : (
          <ul className="divide-y">
            {history.data.slice(0, 6).map((entry) => (
              <li key={entry.id} className="flex justify-between gap-3 py-2.5 text-sm">
                <span className="font-medium">{humanise(entry.action)}</span>
                <span className="text-right text-muted-foreground">
                  {formatDateTime(entry.occurredAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export default function PortalHomePage() {
  const { user, can, href } = useUser();
  const actions = useQuickActions();
  const statistics = STATISTICS.filter((item) => item.anyOf.some(can));
  const place = user.context.branch?.name ?? user.context.facility?.name;
  const summary = useOperationsSummary(!can('platform.monitor') && SUMMARY_PERMISSIONS.some(can));

  return (
    <div className="grid gap-4">
      <WelcomeBanner
        name={user.firstName}
        context={`${roleLabel(user.assignment.role)} · ${place ?? placeOf(user.assignment)}`}
        description={
          can('platform.monitor')
            ? 'You are managing the entire CareNest platform.'
            : 'Here is what your role can see today.'
        }
      />

      {can('platform.monitor') ? (
        <PlatformDashboard />
      ) : (
        <>
          {can('linked_resident.read') && <FamilyPanel />}
          {statistics.length > 0 && (
            <section
              aria-label="Overview"
              className="grid gap-4 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]"
            >
              {statistics.map((item) => (
                <Statistic key={item.label} {...item} />
              ))}
            </section>
          )}

          {(can('staff.read') || can('payroll.read') || can('leave.approve')) && (
            <WorkforcePanels />
          )}
          {can('shifts.read_own') && <RemindersPanel />}
          {can('vitals.read') && <ClinicalPanels />}
          {(can('medications.read') || can('medication_stock.read')) && <MedicationPanels />}
          {can('rehabilitation.manage') && <RehabPanels />}

          {(can('care_plans.read') || can('daily_care.read') || can('tasks.read')) && (
            <CarePanels />
          )}
          {(can('meals.read') || can('kitchen.manage')) && <MealPanels />}
          {(can('visitors.read') || can('activities.read') || can('transportation.read')) && (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {can('visitors.read') && <ReceptionPanel />}
              {can('activities.read') && <ActivityPanel />}
              {can('transportation.read') && <TransportPanel />}
            </div>
          )}
          {can('billing.read') && <FinancePanels />}
          {(can('inventory.manage') || can('maintenance.manage')) && (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {can('inventory.manage') && <InventoryPanel />}
              {can('maintenance.manage') && <MaintenancePanel />}
            </div>
          )}
          {summary.data && <OperationsPanels data={summary.data} />}
          {TREND_PERMISSIONS.some(can) && <TrendPanels />}

          <div className="grid items-start gap-4 lg:grid-cols-[2fr_1fr]">
            <RecentActivity />
            <Card className="self-start">
              <CardHeader>
                <CardTitle>Quick actions</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2">
                {[
                  ...actions,
                  { label: 'Review account security', href: href('account'), icon: ShieldCheck },
                ].map((action) => (
                  <Link
                    key={action.label}
                    href={action.href}
                    className="flex min-h-12 items-center gap-3 rounded-lg border px-3 text-sm font-medium hover:bg-primary/10"
                  >
                    <action.icon aria-hidden className="size-5 text-primary" />
                    {action.label}
                  </Link>
                ))}
                {actions.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    Tools for your role are added as their modules are completed.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
