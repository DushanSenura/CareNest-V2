'use client';

import type {
  ActivityEntry,
  MealSummary,
  ReceptionSummary,
  TransportSummary,
} from '@carenest/types';
import { EmptyState } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Figures } from '@/components/dashboard/figures';
import { useUser } from '@/features/auth/session';
import { Loaded, Panel, PanelLink } from '@/features/platform/section';
import { api, getData } from '@/lib/api';

const known = (items: [string, number | null | undefined][]) =>
  items.filter((item): item is [string, number] => typeof item[1] === 'number');

/** Meals, diets and kitchen tasks for the people who plan, cook and serve. */
export function MealPanels() {
  const { can, href } = useUser();
  const summary = useQuery({
    queryKey: ['meals', 'summary'],
    queryFn: ({ signal }) => getData<MealSummary>('/meals/summary', signal),
    refetchInterval: 60_000,
  });
  return (
    <Loaded query={summary}>
      {({ today, diets, warnings, stockLow, checksDue, menusToApprove }) => {
        const attention = known([
          ['Warnings to review', warnings],
          ['Menus to approve', menusToApprove],
          ['Low stock items', stockLow],
          ['Safety checks due', checksDue],
        ]);
        return (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {today && (
              <Panel
                title="Today’s meals"
                action={
                  can('meals.read') && <PanelLink href={href('meals')}>Meal orders</PanelLink>
                }
              >
                <Figures
                  items={[
                    ['Ordered', today.ordered],
                    ['Prepared', today.prepared],
                    ['Delivered', today.delivered],
                    ['Missed', today.missed],
                  ]}
                />
              </Panel>
            )}
            {diets && (
              <Panel
                title="Diets"
                action={<PanelLink href={href('diets')}>Diet requirements</PanelLink>}
              >
                <Figures
                  items={[
                    ['With a diet plan', diets.withPlan],
                    ['Without a plan', diets.withoutPlan],
                    ['Plan reviews due', diets.reviewDue],
                    ...(can('nutrition.read')
                      ? ([
                          ['Assessments due', diets.assessmentsDue],
                          ['High nutritional risk', diets.highRisk],
                        ] as [string, number][])
                      : []),
                  ]}
                />
              </Panel>
            )}
            {attention.length > 0 && (
              <Panel title="Kitchen and menu attention">
                <Figures items={attention} />
              </Panel>
            )}
          </div>
        );
      }}
    </Loaded>
  );
}

export function ActivityPanel() {
  const { href } = useUser();
  const upcoming = useQuery({
    queryKey: ['activities', 'home'],
    queryFn: async ({ signal }) =>
      (
        await api.request<ActivityEntry[]>('/activities?when=upcoming&status=PLANNED&pageSize=5', {
          signal,
        })
      ).data,
  });
  return (
    <Panel
      title="Coming activities"
      action={<PanelLink href={href('activities')}>All activities</PanelLink>}
    >
      <Loaded query={upcoming}>
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState title="No activities planned" />
          ) : (
            <ul aria-label="Coming activities" className="divide-y text-sm">
              {rows.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    href={`${href('activities')}/${row.id}`}
                    className="inline-flex min-h-11 items-center font-medium text-primary underline"
                  >
                    {row.title}
                  </Link>
                  <span className="text-muted-foreground">
                    {row.activityDate} {row.startTime} · {row.enrolled} on the list
                  </span>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </Panel>
  );
}

export function ReceptionPanel() {
  const { href } = useUser();
  const summary = useQuery({
    queryKey: ['reception', 'summary'],
    queryFn: ({ signal }) => getData<ReceptionSummary>('/reception/summary', signal),
    refetchInterval: 60_000,
  });
  return (
    <Panel title="Visitors today" action={<PanelLink href={href('visits')}>Visits</PanelLink>}>
      <Loaded query={summary}>
        {({ today, awaitingApproval, callsToFollowUp, deliveriesWaiting, visitingHours }) => (
          <div className="grid gap-3">
            <Figures
              items={known([
                ['Expected', today?.expected],
                ['On site', today?.onSite],
                ['Departed', today?.departed],
                ['Awaiting approval', awaitingApproval],
                ['Calls to follow up', callsToFollowUp],
                ['Deliveries waiting', deliveriesWaiting],
              ])}
            />
            <ul aria-label="Visiting hours" className="text-sm text-muted-foreground">
              {visitingHours.map((row) => (
                <li key={row.facility}>
                  {row.facility}:{' '}
                  {row.from ? `visiting ${row.from} to ${row.to}` : 'no visiting hours set'}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Loaded>
    </Panel>
  );
}

export function TransportPanel() {
  const { href } = useUser();
  const summary = useQuery({
    queryKey: ['transport', 'summary'],
    queryFn: ({ signal }) => getData<TransportSummary>('/transport/summary', signal),
    refetchInterval: 60_000,
  });
  return (
    <Panel title="Transport" action={<PanelLink href={href('trips')}>Trips</PanelLink>}>
      <Loaded query={summary}>
        {(data) => (
          <Figures
            items={known([
              ['Trips today', data.tripsToday],
              ['Requests waiting', data.requestsWaiting],
              ['Vehicles available', data.vehiclesAvailable],
              ['Drivers available', data.driversActive],
              ['Appointments needing transport', data.appointmentsNeedingTransport],
              ['Vehicle alerts', data.vehicleAlerts],
            ])}
          />
        )}
      </Loaded>
    </Panel>
  );
}
