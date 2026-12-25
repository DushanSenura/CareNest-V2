'use client';

import type { HrSummary, Reminder } from '@carenest/types';
import { Badge, EmptyState } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Figures } from '@/components/dashboard/figures';
import { useUser } from '@/features/auth/session';
import { Loaded, Panel, PanelLink } from '@/features/platform/section';
import { getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

/** What is coming up for the signed-in person. */
export function RemindersPanel() {
  const { href } = useUser();
  const reminders = useQuery({
    queryKey: ['reminders'],
    queryFn: ({ signal }) => getData<Reminder[]>('/reminders', signal),
    refetchInterval: 60_000,
  });
  return (
    <Panel title="Reminders" action={<PanelLink href={href('calendar')}>Open calendar</PanelLink>}>
      <Loaded query={reminders}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="Nothing due soon" />
          ) : (
            <ul aria-label="Reminders" className="divide-y text-sm">
              {items.slice(0, 8).map((item) => (
                <li
                  key={`${item.kind}:${item.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 py-1"
                >
                  <div className="min-w-0">
                    <Link
                      href={href(item.path)}
                      className="inline-flex min-h-11 items-center font-medium text-primary underline"
                    >
                      {humanise(item.kind)}: {item.title}
                    </Link>
                    <p className="text-muted-foreground">
                      {item.at ? formatDateTime(item.at) : item.detail}
                    </p>
                  </div>
                  {item.overdue && <Badge tone="danger">Overdue</Badge>}
                </li>
              ))}
              {items.length > 8 && <li className="py-2">And {items.length - 8} more.</li>}
            </ul>
          )
        }
      </Loaded>
    </Panel>
  );
}

/** The home page of HR, finance and managers. */
export function WorkforcePanels() {
  const { can, href } = useUser();
  const summary = useQuery({
    queryKey: ['hr', 'summary'],
    queryFn: ({ signal }) => getData<HrSummary>('/hr/summary', signal),
    refetchInterval: 60_000,
  });
  return (
    <Loaded query={summary}>
      {({ employees, today, pendingLeave, credentials, payroll }) => (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {employees && (
            <Panel title="Employees" action={<PanelLink href={href('staff')}>Directory</PanelLink>}>
              <Figures
                items={[
                  ['Employed', employees.total],
                  ['Active', employees.active],
                  ['Onboarding', employees.onboarding],
                  ['Offboarding', employees.offboarding],
                  ['Probation due', employees.probationDue],
                ]}
              />
            </Panel>
          )}
          {(today || pendingLeave !== null) && (
            <Panel
              title="Today’s staffing"
              action={
                can('leave.approve') && <PanelLink href={href('leave')}>Leave requests</PanelLink>
              }
            >
              <Figures
                items={[
                  ...(today
                    ? ([
                        ['Rostered', today.rostered],
                        ['Clocked in', today.clockedIn],
                        ['On leave', today.onLeave],
                      ] as [string, number][])
                    : []),
                  ...(pendingLeave !== null
                    ? ([['Leave waiting', pendingLeave]] as [string, number][])
                    : []),
                ]}
              />
            </Panel>
          )}
          {credentials && (
            <Panel
              title="Certifications and training"
              action={<PanelLink href={href('credentials')}>Records</PanelLink>}
            >
              <Figures
                items={[
                  ['Expiring in 60 days', credentials.expiring],
                  ['Expired', credentials.expired],
                ]}
              />
            </Panel>
          )}
          {payroll && (
            <Panel title="Payroll" action={<PanelLink href={href('payroll')}>Pay runs</PanelLink>}>
              <Figures
                items={[
                  ['Drafts', payroll.draft],
                  ['Awaiting approval', payroll.awaitingApproval],
                  ['Awaiting payment', payroll.awaitingPayment],
                ]}
              />
            </Panel>
          )}
        </div>
      )}
    </Loaded>
  );
}
