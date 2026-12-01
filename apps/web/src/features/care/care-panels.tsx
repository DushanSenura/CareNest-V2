'use client';

import type { CareSummary } from '@carenest/types';
import { useQuery } from '@tanstack/react-query';
import { Figures } from '@/components/dashboard/figures';
import { useUser } from '@/features/auth/session';
import { Panel, PanelLink } from '@/features/platform/section';
import { getData } from '@/lib/api';

/** The home page of people who plan and give care. */
export function CarePanels() {
  const { can, href } = useUser();
  const summary = useQuery({
    queryKey: ['care', 'summary'],
    queryFn: ({ signal }) => getData<CareSummary>('/care/summary', signal),
    refetchInterval: 60_000,
  });
  const data = summary.data;
  if (!data) return null;
  const { plans, today, tasks, handoversToRead } = data;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {today && (
        <Panel
          title="Today’s care"
          action={<PanelLink href={href('daily-care')}>Open daily care</PanelLink>}
        >
          <Figures
            items={[
              ['Scheduled', today.scheduled],
              ['Recorded', today.recorded],
              ['Overdue', today.overdue],
              ['Concerns, 24 h', today.concerns],
              ...(handoversToRead === null
                ? []
                : [['Handovers to read', handoversToRead] as [string, number]]),
            ]}
          />
          {!!handoversToRead && (
            <div className="mt-2">
              <PanelLink href={href('handover')}>Read handover</PanelLink>
            </div>
          )}
        </Panel>
      )}
      {plans && (
        <Panel
          title="Care plans"
          action={<PanelLink href={href('care-plans')}>All plans</PanelLink>}
        >
          <Figures
            items={[
              ['Active', plans.active],
              ['Awaiting approval', plans.awaitingApproval],
              ['Reviews due in 14 days', plans.reviewsDue],
              ['Residents without a plan', plans.residentsWithoutPlan],
              ...(plans.assessmentsDue === null || !can('assessments.create')
                ? []
                : [['Assessments due', plans.assessmentsDue] as [string, number]]),
            ]}
          />
        </Panel>
      )}
      {tasks && (
        <Panel title="Tasks" action={<PanelLink href={href('tasks')}>Open tasks</PanelLink>}>
          <Figures
            items={[
              ['Open', tasks.open],
              ['Overdue', tasks.overdue],
              ['Assigned to me', tasks.mine],
            ]}
          />
        </Panel>
      )}
    </div>
  );
}
