'use client';

import type {
  AccessReviewDetail,
  AccessReviewEntry,
  BackupOverview,
  SecurityEventEntry,
  SecurityOverview,
} from '@carenest/types';
import { Alert, Badge, Button, EmptyState } from '@carenest/ui';
import {
  accessDecisionSchema,
  acknowledgeSchema,
  createAccessReviewSchema,
} from '@carenest/validation';
import Link from 'next/link';
import { useState } from 'react';
import { z } from 'zod';
import { Figures } from '@/components/dashboard/figures';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useRecords } from '@/components/forms/record-list';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel, PanelLink } from '@/features/platform/section';
import { FilterSelect, formatDay } from '@/features/residents/shared';
import { formatDateTime, humanise } from '@/lib/format';

function Acknowledge({ event, onClose }: { event: SecurityEventEntry; onClose: () => void }) {
  const save = useSave();
  return (
    <EntityDialog
      title="Record your review"
      description={`${event.action}, ${formatDateTime(event.occurredAt)}`}
      submitLabel="Mark reviewed"
      schema={formSchema({ note: z.string() }, acknowledgeSchema)}
      fields={[{ name: 'note', label: 'What you found', type: 'textarea' }]}
      defaults={{ note: '' }}
      onSubmit={(values) =>
        save(
          'POST',
          `/security/events/${event.id}/acknowledgement`,
          values,
          'Event marked as reviewed.',
        )
      }
      onClose={onClose}
    />
  );
}

export function SecurityEvents() {
  const overview = useRecords<SecurityOverview>('security/overview');
  const [state, setState] = useState('');
  const [reviewing, setReviewing] = useState<SecurityEventEntry | null>(null);
  return (
    <div className="grid gap-4">
      <PageTitle
        title="Security events"
        description="Refusals, failures and sensitive actions from the audit log."
      />
      <Panel title="Last 24 hours">
        <Loaded query={overview}>
          {({ last24Hours, open }) => (
            <Figures
              items={[
                ['Failed sign-ins', last24Hours.failedSignIns],
                ['Accounts locked', last24Hours.lockouts],
                ['Requests refused', last24Hours.deniedRequests],
                ['Exports', last24Hours.exports],
                ['Not yet reviewed (all time)', open],
              ]}
            />
          )}
        </Loaded>
      </Panel>
      <ResourceList<SecurityEventEntry>
        title="Events"
        headingLevel="h2"
        path="security/events"
        searchLabel="Search by action"
        filters={{ state }}
        filterControls={
          <FilterSelect
            label="Show"
            all="Not yet reviewed"
            value={state}
            onChange={setState}
            options={[{ value: 'all', label: 'All events' }]}
          />
        }
        renderItem={(event) => (
          <>
            <div className="min-w-0 text-sm">
              <p className="font-medium break-all">{event.action}</p>
              <p className="text-muted-foreground">
                {[event.actor ?? 'Unknown', formatDateTime(event.occurredAt), event.ipAddress]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {event.acknowledged && (
                <p className="text-muted-foreground">
                  Reviewed by {event.acknowledged.by}: {event.acknowledged.note}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {event.outcome !== 'SUCCESS' && <State value={event.outcome} />}
              <Badge
                tone={
                  event.severity === 'CRITICAL'
                    ? 'danger'
                    : event.severity === 'WARNING'
                      ? 'warning'
                      : 'neutral'
                }
              >
                {humanise(event.severity)}
              </Badge>
              {!event.acknowledged && (
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`Review ${event.action}, ${formatDateTime(event.occurredAt)}`}
                  onClick={() => setReviewing(event)}
                >
                  Review
                </Button>
              )}
            </div>
          </>
        )}
      />
      {reviewing && <Acknowledge event={reviewing} onClose={() => setReviewing(null)} />}
    </div>
  );
}

export function AccessReviews() {
  const { href } = useUser();
  const save = useSave();
  const [creating, setCreating] = useState(false);
  return (
    <>
      <ResourceList<AccessReviewEntry>
        title="Access reviews"
        path="access-reviews"
        searchLabel="Search by title"
        create={{ label: 'Start review', onClick: () => setCreating(true) }}
        renderItem={(review) => (
          <>
            <div className="min-w-0 text-sm">
              <Link
                href={`${href('access-reviews')}/${review.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {review.title}
              </Link>
              <p className="text-muted-foreground">
                Due {formatDay(review.dueOn)} · {review.total - review.pending} of {review.total}{' '}
                decided · {review.revoked} removed · started by {review.createdBy}
              </p>
            </div>
            <State value={review.status} />
          </>
        )}
      />
      {creating && (
        <EntityDialog
          title="Start an access review"
          description="Takes a snapshot of the roles you manage. Someone else decides your own access."
          submitLabel="Start review"
          schema={formSchema({ title: z.string(), dueOn: z.string() }, createAccessReviewSchema)}
          fields={[
            { name: 'title', label: 'Title' },
            { name: 'dueOn', label: 'Finish by', type: 'date' },
          ]}
          defaults={{ title: '', dueOn: '' }}
          onSubmit={(values) => save('POST', '/access-reviews', values, 'Review started.')}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  );
}

type Item = AccessReviewDetail['items'][number];

function Remove({
  reviewId,
  item,
  onClose,
}: {
  reviewId: string;
  item: Item;
  onClose: () => void;
}) {
  const save = useSave();
  const toBody = (v: Record<string, unknown>) => ({ decision: 'REVOKE', note: v.note });
  return (
    <EntityDialog
      title={`Remove access: ${item.name}`}
      description={`${item.role} at ${item.place}. They are signed out at once; an account with no other role is suspended.`}
      submitLabel="Remove access"
      schema={formSchema({ note: z.string() }, accessDecisionSchema, toBody)}
      fields={[{ name: 'note', label: 'Reason', type: 'textarea' }]}
      defaults={{ note: '' }}
      onSubmit={(values) =>
        save(
          'POST',
          `/access-reviews/${reviewId}/items/${item.id}/decision`,
          toBody(values as Record<string, unknown>),
          'Access removed.',
        )
      }
      onClose={onClose}
    />
  );
}

export function AccessReview({ id }: { id: string }) {
  const { href } = useUser();
  const review = useRecords<AccessReviewDetail>(`access-reviews/${id}`);
  const [removing, setRemoving] = useState<Item | null>(null);
  return (
    <Loaded query={review}>
      {(data) => {
        const open = data.status === 'OPEN';
        return (
          <div className="grid gap-4">
            <PanelLink href={href('access-reviews')}>All reviews</PanelLink>
            <PageTitle
              title={data.title}
              description={`Due ${formatDay(data.dueOn)} · ${data.pending} still to decide`}
            />
            <Panel title="Roles under review" action={<State value={data.status} />}>
              <ul aria-label="Roles under review" className="divide-y text-sm">
                {data.items.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                  >
                    <div className="min-w-0">
                      <p className="font-medium">
                        {item.name} · {item.role}
                      </p>
                      <p className="break-all text-muted-foreground">
                        {item.email} · {item.place} ·{' '}
                        {item.lastLoginAt
                          ? `last signed in ${formatDateTime(item.lastLoginAt)}`
                          : 'never signed in'}
                      </p>
                      {item.decidedBy && (
                        <p className="text-muted-foreground">
                          Decided by {item.decidedBy}
                          {item.note ? `: ${item.note}` : ''}
                        </p>
                      )}
                    </div>
                    {item.decision !== 'PENDING' ? (
                      <State
                        value={item.decision}
                        label={item.decision === 'KEEP' ? 'Kept' : 'Removed'}
                      />
                    ) : item.own ? (
                      <Badge tone="neutral">Yours: someone else decides</Badge>
                    ) : (
                      open && (
                        <div className="flex gap-2">
                          <ActionButton
                            label="Keep"
                            name={item.email}
                            path={`/access-reviews/${id}/items/${item.id}/decision`}
                            body={{ decision: 'KEEP', note: '' }}
                            message="Access kept."
                          />
                          <Button
                            variant="secondary"
                            aria-label={`Remove: ${item.email}`}
                            onClick={() => setRemoving(item)}
                          >
                            Remove
                          </Button>
                        </div>
                      )
                    )}
                  </li>
                ))}
              </ul>
            </Panel>
            {open && (
              <div>
                <ActionButton
                  label="Complete review"
                  path={`/access-reviews/${id}/completion`}
                  message="Review completed."
                />
              </div>
            )}
            {removing && <Remove reviewId={id} item={removing} onClose={() => setRemoving(null)} />}
          </div>
        );
      }}
    </Loaded>
  );
}

const bytes = (value: number | null) =>
  value === null ? '—' : `${(value / 1_048_576).toFixed(2)} MB`;

export function Backups() {
  const backups = useRecords<BackupOverview>('security/backups');
  return (
    <div className="grid gap-4">
      <PageTitle
        title="Backups"
        description="Recorded by the backup script on the server. Backups and restores cannot be started from here."
      />
      <Loaded query={backups}>
        {({ ageHours, verifiedAgeDays, jobs }) => (
          <>
            {(ageHours === null || ageHours > 26) && (
              <Alert>
                {ageHours === null
                  ? 'No successful backup has been recorded.'
                  : `The newest successful backup is ${ageHours} hours old.`}
              </Alert>
            )}
            {verifiedAgeDays === null && jobs.length > 0 && (
              <Alert>No backup has passed a restore check.</Alert>
            )}
            <Panel title="Recent backups">
              {jobs.length === 0 ? (
                <EmptyState
                  title="Nothing recorded"
                  description="Run pnpm db:backup on the server, then pnpm db:backup:verify."
                />
              ) : (
                <ul aria-label="Recent backups" className="divide-y text-sm">
                  {jobs.map((job) => (
                    <li
                      key={job.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <div className="min-w-0">
                        <p className="font-medium break-all">{job.fileName}</p>
                        <p className="text-muted-foreground">
                          {formatDateTime(job.startedAt)} · {bytes(job.sizeBytes)}
                          {job.verifyResult ? ` · ${job.verifyResult}` : ' · not restore-checked'}
                        </p>
                        {job.sha256 && (
                          <p className="text-xs break-all text-muted-foreground">
                            SHA-256 {job.sha256}
                          </p>
                        )}
                        {job.error && <p className="text-danger">{job.error}</p>}
                      </div>
                      <State value={job.status} />
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </>
        )}
      </Loaded>
    </div>
  );
}
