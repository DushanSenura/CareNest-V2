'use client';

import type { ClinicalSummary, RehabSummary } from '@carenest/types';
import { EmptyState } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { Figures } from '@/components/dashboard/figures';
import { useUser } from '@/features/auth/session';
import { Loaded, Panel, PanelLink } from '@/features/platform/section';
import { getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';
import { State } from './shared';

type Row = [label: string, value: number];
const when = (value: number | null | undefined, label: string): Row[] =>
  value === null || value === undefined ? [] : [[label, value]];

/** The home page of nurses and doctors. */
export function ClinicalPanels() {
  const { href } = useUser();
  const summary = useQuery({
    queryKey: ['clinical', 'summary'],
    queryFn: ({ signal }) => getData<ClinicalSummary>('/clinical/summary', signal),
    refetchInterval: 60_000,
  });
  return (
    <Loaded query={summary}>
      {(data) => (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Panel
            title="Clinical overview"
            action={<PanelLink href={href('records')}>Clinical records</PanelLink>}
          >
            <Figures
              items={[
                ...when(data.assignedResidents, 'Assigned to me'),
                ...when(data.reviewsPending, 'Awaiting review'),
                ...when(data.followUpsDue, 'Follow-ups due in 7 days'),
                ...when(data.drafts, 'My unsigned drafts'),
                ...when(data.concerns, 'Concerns, 7 days'),
                ...when(data.incidentsOpen, 'Open incidents'),
              ]}
            />
          </Panel>
          {data.vitals && (
            <Panel
              title="Vital signs and laboratory"
              action={<PanelLink href={href('vitals')}>Vital signs</PanelLink>}
            >
              <Figures
                items={[
                  ['Recorded today', data.vitals.recordedToday],
                  ['Outside limits, 24 h', data.vitals.flaggedLastDay],
                  ...when(data.labs?.awaitingResult, 'Awaiting results'),
                  ...when(data.labs?.awaitingReview, 'Results to review'),
                ]}
              />
            </Panel>
          )}
          {data.escalations && (
            <Panel
              title="Clinical escalations"
              className="lg:col-span-2"
              action={<PanelLink href={href('escalations')}>All escalations</PanelLink>}
            >
              {data.escalations.items.length === 0 ? (
                <EmptyState title="No open escalations" />
              ) : (
                <ul aria-label="Open escalations" className="divide-y text-sm">
                  {data.escalations.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <div className="min-w-0">
                        <p className="font-medium">{item.resident.name}</p>
                        <p>{item.summary}</p>
                        <p className="text-muted-foreground">
                          {item.raisedBy} · {formatDateTime(item.raisedAt)}
                        </p>
                      </div>
                      <span className="flex gap-2">
                        <State value={item.urgency} />
                        <State value={item.status} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
        </div>
      )}
    </Loaded>
  );
}

/** The physiotherapist's home page. */
export function RehabPanels() {
  const { href } = useUser();
  const summary = useQuery({
    queryKey: ['rehab', 'summary'],
    queryFn: ({ signal }) => getData<RehabSummary>('/rehab/summary', signal),
    refetchInterval: 60_000,
  });
  return (
    <Loaded query={summary}>
      {(data) => (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Panel
            title="Today’s therapy sessions"
            action={<PanelLink href={href('therapy-sessions')}>All sessions</PanelLink>}
          >
            {data.sessionsToday.length === 0 ? (
              <EmptyState title="No sessions today" />
            ) : (
              <ul aria-label="Sessions today" className="divide-y text-sm">
                {data.sessionsToday.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <p>
                      <span className="font-medium">{item.startTime}</span> · {item.resident.name} ·{' '}
                      {item.purpose}
                    </p>
                    <State value={item.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel
            title="Rehabilitation overview"
            action={<PanelLink href={href('rehab-plans')}>Plans</PanelLink>}
          >
            <Figures
              items={[
                ['Active plans', data.activePlans],
                ['Plans due for review', data.plansDueReview],
                ['Sessions to record', data.sessionsAwaitingOutcome],
                ['Open referrals', data.openReferrals],
                ['Equipment in use', data.equipmentOut],
              ]}
            />
          </Panel>
          <Panel title="Latest goal ratings, active plans" className="lg:col-span-2">
            <Figures
              items={Object.entries(data.progress).map(([rating, count]) => [
                humanise(rating),
                count,
              ])}
            />
          </Panel>
        </div>
      )}
    </Loaded>
  );
}
