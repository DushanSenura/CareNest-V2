'use client';

import type { MedicationSummary } from '@carenest/types';
import { useQuery } from '@tanstack/react-query';
import { Figures } from '@/components/dashboard/figures';
import { useUser } from '@/features/auth/session';
import { Loaded, Panel, PanelLink } from '@/features/platform/section';
import { getData } from '@/lib/api';

/** Medication counts on the home page of those who give, prescribe or supply it. */
export function MedicationPanels() {
  const { href } = useUser();
  const summary = useQuery({
    queryKey: ['medication', 'summary'],
    queryFn: ({ signal }) => getData<MedicationSummary>('/medication/summary', signal),
    refetchInterval: 60_000,
  });
  return (
    <Loaded query={summary}>
      {({ doses, prescriptions, pharmacy, stock }) => (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {doses && (
            <Panel
              title="Medication administration"
              action={<PanelLink href={href('medication-schedule')}>Schedule</PanelLink>}
            >
              <Figures
                items={[
                  ['Due now', doses.due],
                  ['Overdue', doses.overdue],
                  ['Not given, 24 h', doses.exceptions],
                ]}
              />
            </Panel>
          )}
          {prescriptions && (
            <Panel
              title="Prescriptions"
              action={<PanelLink href={href('prescriptions')}>All prescriptions</PanelLink>}
            >
              <Figures
                items={[
                  ['Awaiting verification', prescriptions.unverified],
                  ['Open queries', prescriptions.queried],
                  ['Reviews due', prescriptions.reviewDue],
                ]}
              />
            </Panel>
          )}
          {pharmacy && (
            <Panel
              title="Dispensing"
              action={<PanelLink href={href('dispensing')}>Requests</PanelLink>}
            >
              <Figures
                items={[
                  ['Waiting requests', pharmacy.openRequests],
                  ['Dispensed today', pharmacy.dispensedToday],
                ]}
              />
            </Panel>
          )}
          {stock && (
            <Panel
              title="Medication stock"
              action={<PanelLink href={href('medication-stock')}>Stock</PanelLink>}
            >
              <Figures
                items={[
                  ['Low stock', stock.low],
                  ['Expiring in 30 days', stock.expiring],
                  ['Expired batches', stock.expired],
                ]}
              />
            </Panel>
          )}
        </div>
      )}
    </Loaded>
  );
}
