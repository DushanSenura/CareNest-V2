'use client';

import type { LeaveEntry, MyWork, PayslipSummary, PerformanceReviewEntry } from '@carenest/types';
import { Alert, Badge, Button, EmptyState } from '@carenest/ui';
import { acknowledgeReviewSchema, requestLeaveSchema } from '@carenest/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { credentialText } from '@/features/hr/credentials';
import { dayCount } from '@/features/hr/shared';
import { leaveChoices, useLeaveTypes } from '@/features/hr/leave-types';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { formatDay, today } from '@/features/residents/shared';
import { errorMessage, getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

function Content({ work }: { work: MyWork }) {
  const { can, href } = useUser();
  const save = useSave();
  const [asking, setAsking] = useState(false);
  const [acknowledging, setAcknowledging] = useState<PerformanceReviewEntry | null>(null);
  const clock = useMutation({
    mutationFn: (path: 'clock-in' | 'clock-out') =>
      save(
        'POST',
        `/me/${path}`,
        path === 'clock-in' ? {} : undefined,
        path === 'clock-in' ? 'Clocked in.' : 'Clocked out.',
      ),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const leaveTypes = useLeaveTypes();
  const cancel = useMutation({
    mutationFn: (leave: LeaveEntry) =>
      save(
        'POST',
        `/me/leave/${leave.id}/cancellation`,
        { version: leave.version },
        'Leave cancelled.',
      ),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const attach = useMutation({
    mutationFn: ({ id, file }: { id: string; file: File }) => {
      const body = new FormData();
      body.append('file', file);
      return save('POST', `/me/leave/${id}/document`, body, 'Document attached.');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const payslips = useQuery({
    queryKey: ['me', 'payslips'],
    queryFn: ({ signal }) => getData<PayslipSummary[]>('/me/payslips', signal),
  });
  const { employee, openEntry } = work;
  if (!employee) {
    return (
      <Alert>
        No employee record exists for your account yet, so attendance, leave and payslips are not
        available. Ask HR to add you.
      </Alert>
    );
  }
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title="Attendance">
        <div className="grid gap-3 text-sm">
          <p>
            {openEntry
              ? `Clocked in since ${formatDateTime(openEntry.clockIn)}.`
              : 'Not clocked in.'}
          </p>
          <Button
            className="justify-self-start"
            loading={clock.isPending}
            onClick={() => clock.mutate(openEntry ? 'clock-out' : 'clock-in')}
          >
            {openEntry ? 'Clock out' : 'Clock in'}
          </Button>
          {work.recentAttendance.length > 0 && (
            <ul aria-label="Recent attendance" className="divide-y">
              {work.recentAttendance.slice(0, 7).map((entry) => (
                <li key={entry.id} className="py-1.5">
                  {formatDateTime(entry.clockIn)} to{' '}
                  {entry.clockOut ? formatDateTime(entry.clockOut) : 'now'}
                  {entry.hours !== null && ` · ${entry.hours} hours`}
                  {entry.voided && ' · cancelled'}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Panel>
      <Panel
        title="Leave"
        action={
          can('leave.request') && (
            <Button size="sm" onClick={() => setAsking(true)}>
              <Plus aria-hidden />
              Request leave
            </Button>
          )
        }
      >
        <div className="grid gap-3 text-sm">
          {work.balances.length > 0 && (
            <ul aria-label="Leave balances" className="grid gap-1">
              {work.balances.map((balance) => (
                <li key={balance.type}>
                  <span className="font-medium">{humanise(balance.type)}</span>:{' '}
                  {balance.remaining === null
                    ? `${dayCount(balance.approved)} approved, no entitlement recorded`
                    : `${dayCount(balance.remaining)} remaining of ${balance.entitled}`}
                  {balance.pending > 0 && ` · ${dayCount(balance.pending)} waiting`}
                </li>
              ))}
            </ul>
          )}
          {work.leave.length === 0 ? (
            <EmptyState title="No leave requests" />
          ) : (
            <ul aria-label="My leave" className="divide-y">
              {work.leave.map((leave) => (
                <li
                  key={leave.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <div className="min-w-0">
                    <p className="font-medium">
                      {humanise(leave.type)} · {formatDay(leave.startsOn)} to{' '}
                      {formatDay(leave.endsOn)} · {dayCount(leave.days)}
                    </p>
                    {leave.decision?.note && (
                      <p className="text-muted-foreground">{leave.decision.note}</p>
                    )}
                    {leave.documentId && (
                      <a
                        className="inline-flex min-h-11 items-center font-medium text-primary underline"
                        href={`/api/v1/me/leave/${leave.id}/document`}
                        aria-label={`Supporting document for leave from ${formatDay(leave.startsOn)}`}
                        download
                      >
                        Supporting document
                      </a>
                    )}
                    {leave.status === 'PENDING' && can('leave.request') && (
                      <label className="grid gap-1">
                        {leave.documentId ? 'Replace document' : 'Add a supporting document'}
                        <input
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg"
                          className="min-h-11"
                          disabled={attach.isPending}
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (file) attach.mutate({ id: leave.id, file });
                            event.target.value = '';
                          }}
                        />
                      </label>
                    )}
                  </div>
                  <span className="flex items-center gap-2">
                    <State value={leave.status} />
                    {(leave.status === 'PENDING' ||
                      (leave.status === 'APPROVED' && leave.startsOn > today())) && (
                      <Button
                        size="sm"
                        variant="secondary"
                        aria-label={`Cancel leave from ${formatDay(leave.startsOn)}`}
                        onClick={() => cancel.mutate(leave)}
                      >
                        Cancel
                      </Button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Panel>
      <Panel title="Payslips">
        <Loaded query={payslips}>
          {(items) =>
            items.length === 0 ? (
              <EmptyState title="No payslips yet" />
            ) : (
              <ul aria-label="My payslips" className="divide-y text-sm">
                {items.map((slip) => (
                  <li
                    key={slip.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-1"
                  >
                    <Link
                      className="inline-flex min-h-11 items-center font-medium text-primary underline"
                      href={`${href('payslips')}/${slip.id}`}
                    >
                      {slip.run.label}
                    </Link>
                    <span>
                      {slip.run.currency} {slip.net} · {humanise(slip.status)}
                    </span>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
      </Panel>
      <Panel title="Training and certifications">
        {work.credentials.length === 0 ? (
          <EmptyState title="Nothing recorded" />
        ) : (
          <ul aria-label="My credentials" className="divide-y text-sm">
            {work.credentials.map((item) => (
              <li key={item.id} className="py-2">
                <p className="font-medium">
                  {item.name}{' '}
                  {(item.expiry === 'EXPIRING' || item.expiry === 'EXPIRED') && (
                    <State value={item.expiry} />
                  )}
                </p>
                <p className="text-muted-foreground">{credentialText(item)}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Performance reviews" className="lg:col-span-2">
        {work.reviews.length === 0 ? (
          <EmptyState title="No reviews shared with you" />
        ) : (
          <ul aria-label="My reviews" className="divide-y text-sm">
            {work.reviews.map((review) => (
              <li key={review.id} className="grid gap-1 py-3">
                <p className="font-medium">
                  {formatDay(review.periodFrom)} to {formatDay(review.periodTo)} · rating{' '}
                  {review.rating} of 5 · {review.reviewer}
                </p>
                <p className="whitespace-pre-line">Strengths: {review.strengths}</p>
                <p className="whitespace-pre-line">Goals: {review.goals}</p>
                {review.status === 'ACKNOWLEDGED' ? (
                  <p>
                    <Badge tone="success">Acknowledged</Badge> {review.employeeComment}
                  </p>
                ) : (
                  <Button
                    size="sm"
                    className="justify-self-start"
                    onClick={() => setAcknowledging(review)}
                  >
                    Acknowledge
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {asking && (
        <EntityDialog
          title="Request leave"
          submitLabel="Send request"
          schema={requestLeaveSchema}
          fields={[
            {
              name: 'type',
              label: 'Type of leave',
              type: 'select',
              options: leaveChoices(leaveTypes.data),
            },
            { name: 'startsOn', label: 'First day', type: 'date' },
            { name: 'endsOn', label: 'Last day', type: 'date' },
            {
              name: 'days',
              label: 'Days of leave',
              type: 'number',
              hint: 'Working days taken; may be fewer than the calendar days.',
            },
            { name: 'reason', label: 'Reason', type: 'textarea' },
          ]}
          defaults={{ type: 'ANNUAL', startsOn: today(), endsOn: today(), days: 1, reason: '' }}
          onSubmit={(body) => save('POST', '/me/leave', body, 'Leave requested.')}
          onClose={() => setAsking(false)}
        />
      )}
      {acknowledging && (
        <EntityDialog
          title="Acknowledge review"
          description="Confirms you have read it, not that you agree."
          submitLabel="Acknowledge review"
          schema={acknowledgeReviewSchema}
          fields={[{ name: 'comment', label: 'Your comment', type: 'textarea' }]}
          defaults={{ comment: '', version: acknowledging.version }}
          onSubmit={(body) =>
            save(
              'POST',
              `/me/reviews/${acknowledging.id}/acknowledgement`,
              body,
              'Review acknowledged.',
            )
          }
          onClose={() => setAcknowledging(null)}
        />
      )}
    </div>
  );
}

function Work() {
  const work = useQuery({
    queryKey: ['me', 'work'],
    queryFn: ({ signal }) => getData<MyWork>('/me/work', signal),
  });
  return (
    <div className="grid gap-4">
      <PageTitle
        title="My work"
        description="Your attendance, leave, payslips and development record."
      />
      <Loaded query={work}>{(data) => <Content work={data} />}</Loaded>
    </div>
  );
}

export default function MyWorkPage() {
  return (
    <RequireAccess anyOf={['shifts.read_own']}>
      <Work />
    </RequireAccess>
  );
}
