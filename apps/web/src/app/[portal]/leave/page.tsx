'use client';

import type { LeaveEntry } from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import { decideLeaveSchema, LEAVE_STATUSES } from '@carenest/validation';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/forms/confirm-dialog';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { LeaveTypesPanel } from '@/features/hr/leave-types';
import { RequireAccess } from '@/features/auth/require-access';
import { State } from '@/features/clinical/shared';
import { dayCount } from '@/features/hr/shared';
import { useSave } from '@/features/organizations/shared';
import { choices, FilterSelect, formatDay } from '@/features/residents/shared';
import { formatDateTime, humanise } from '@/lib/format';

function Leave() {
  const save = useSave();
  const [status, setStatus] = useState('PENDING');
  const [dialog, setDialog] = useState<{
    leave: LeaveEntry;
    action: 'APPROVED' | 'REJECTED' | 'CANCEL';
  } | null>(null);
  const close = () => setDialog(null);
  return (
    <>
      <ResourceList<LeaveEntry>
        title="Leave requests"
        path="hr/leave"
        searchLabel="Search by name"
        filters={{ status }}
        filterControls={
          <FilterSelect
            label="Status"
            value={status}
            onChange={setStatus}
            all="Any status"
            options={choices(LEAVE_STATUSES)}
          />
        }
        renderItem={(item) => {
          const label = `${item.employee.name}, ${formatDay(item.startsOn)}`;
          return (
            <article className="grid w-full gap-1.5 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">
                  {item.employee.name} · {humanise(item.type)} · {dayCount(item.days)}
                </p>
                <State value={item.status} />
              </div>
              <p className="text-muted-foreground">
                {formatDay(item.startsOn)} to {formatDay(item.endsOn)}
                {item.reason && ` · ${item.reason}`}
              </p>
              {item.documentId && (
                <a
                  className="inline-flex min-h-11 items-center justify-self-start font-medium text-primary underline"
                  href={`/api/v1/hr/leave/${item.id}/document`}
                  aria-label={`Supporting document: ${label}`}
                  download
                >
                  Supporting document
                </a>
              )}
              {item.rosteredShifts > 0 && item.status !== 'REJECTED' && (
                <p>
                  <Badge tone="warning">
                    {item.rosteredShifts} rostered shift(s) in these dates
                  </Badge>
                </p>
              )}
              {item.decision && (
                <p className="text-muted-foreground">
                  {item.decision.by} · {formatDateTime(item.decision.at)}
                  {item.decision.note && ` · ${item.decision.note}`}
                </p>
              )}
              {!item.mine && (
                <div className="flex flex-wrap gap-2">
                  {item.status === 'PENDING' && (
                    <>
                      <Button
                        size="sm"
                        aria-label={`Approve: ${label}`}
                        onClick={() => setDialog({ leave: item, action: 'APPROVED' })}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        aria-label={`Refuse: ${label}`}
                        onClick={() => setDialog({ leave: item, action: 'REJECTED' })}
                      >
                        Refuse
                      </Button>
                    </>
                  )}
                  {item.status === 'APPROVED' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={`Cancel approved leave: ${label}`}
                      onClick={() => setDialog({ leave: item, action: 'CANCEL' })}
                    >
                      Cancel leave
                    </Button>
                  )}
                </div>
              )}
            </article>
          );
        }}
      />
      {dialog && dialog.action !== 'CANCEL' && (
        <EntityDialog
          title={dialog.action === 'APPROVED' ? 'Approve leave' : 'Refuse leave'}
          description={`${dialog.leave.employee.name}: ${dayCount(dialog.leave.days)} from ${formatDay(dialog.leave.startsOn)}`}
          submitLabel="Confirm"
          schema={decideLeaveSchema}
          fields={[{ name: 'note', label: 'Note', type: 'textarea' }]}
          defaults={{ decision: dialog.action, note: '', version: dialog.leave.version }}
          onSubmit={(body) =>
            save('POST', `/hr/leave/${dialog.leave.id}/decision`, body, 'Decision saved.')
          }
          onClose={close}
        />
      )}
      {dialog?.action === 'CANCEL' && (
        <ConfirmDialog
          title="Cancel approved leave?"
          description={`${dialog.leave.employee.name}, from ${formatDay(dialog.leave.startsOn)}.`}
          action="Cancel the leave"
          onConfirm={() =>
            save(
              'POST',
              `/hr/leave/${dialog.leave.id}/cancellation`,
              { version: dialog.leave.version },
              'Leave cancelled.',
            )
          }
          onClose={close}
        />
      )}
    </>
  );
}

function LeaveAndTypes() {
  const { can } = useUser();
  return (
    <div className="grid gap-6">
      <Leave />
      {can('staff.manage') && <LeaveTypesPanel />}
    </div>
  );
}

export default function LeavePage() {
  return (
    <RequireAccess anyOf={['leave.approve']}>
      <LeaveAndTypes />
    </RequireAccess>
  );
}
