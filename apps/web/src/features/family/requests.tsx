'use client';

import type { FamilyRequestEntry, FamilyResidentSummary } from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import {
  FAMILY_REQUEST_KINDS,
  FAMILY_REQUEST_STATUSES,
  familyReplySchema,
  familyRequestSchema,
} from '@carenest/validation';
import { useState } from 'react';
import { z } from 'zod';
import { formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useRecords } from '@/components/forms/record-list';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { choices, FilterSelect } from '@/features/residents/shared';
import { formatDateTime, humanise } from '@/lib/format';

function NewRequest({ onClose }: { onClose: () => void }) {
  const save = useSave();
  const people = useRecords<FamilyResidentSummary[]>('family/residents');
  if (!people.data) return null;
  return (
    <EntityDialog
      title="New feedback or request"
      description="The facility’s staff will reply here."
      submitLabel="Send"
      schema={formSchema(
        {
          residentId: z.string().nullable(),
          kind: z.string().nullable(),
          subject: z.string(),
          message: z.string(),
        },
        familyRequestSchema,
      )}
      fields={[
        {
          name: 'residentId',
          label: 'About',
          type: 'select',
          placeholder: 'Choose your relative',
          options: people.data.map((p) => ({ value: p.resident.id, label: p.resident.name })),
        },
        {
          name: 'kind',
          label: 'Kind',
          type: 'select',
          options: choices(FAMILY_REQUEST_KINDS),
        },
        { name: 'subject', label: 'Subject' },
        { name: 'message', label: 'Message', type: 'textarea' },
      ]}
      defaults={{
        residentId: people.data.length === 1 ? people.data[0]!.resident.id : null,
        kind: 'ENQUIRY',
        subject: '',
        message: '',
      }}
      onSubmit={(values) => save('POST', '/family-requests', values, 'Request sent.')}
      onClose={onClose}
    />
  );
}

function Reply({
  request,
  staff,
  onClose,
}: {
  request: FamilyRequestEntry;
  staff: boolean;
  onClose: () => void;
}) {
  const save = useSave();
  const toBody = (values: Record<string, unknown>) => ({
    message: values.message,
    version: request.version,
    ...(staff ? { status: values.status } : {}),
  });
  return (
    <EntityDialog
      title={`Reply: ${request.subject}`}
      submitLabel="Send reply"
      schema={formSchema(
        { message: z.string(), status: z.string().nullable() },
        familyReplySchema,
        toBody,
      )}
      fields={[
        { name: 'message', label: 'Reply', type: 'textarea' },
        ...(staff
          ? [
              {
                name: 'status',
                label: 'Then the request is',
                type: 'select' as const,
                options: choices(FAMILY_REQUEST_STATUSES),
              },
            ]
          : []),
      ]}
      defaults={{ message: '', status: 'IN_PROGRESS' }}
      onSubmit={(values) =>
        save(
          'POST',
          `/family-requests/${request.id}/replies`,
          toBody(values as Record<string, unknown>),
          'Reply sent.',
        )
      }
      onClose={onClose}
    />
  );
}

/** The same record seen from both sides: families send, staff answer. */
export function FamilyRequests() {
  const { can } = useUser();
  const staff = can('family_requests.handle');
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  const [replying, setReplying] = useState<FamilyRequestEntry | null>(null);
  return (
    <>
      <ResourceList<FamilyRequestEntry>
        title={staff ? 'Family requests' : 'Feedback and requests'}
        path="family-requests"
        searchLabel="Search by subject"
        filters={{ status }}
        filterControls={
          <FilterSelect
            label="Status"
            all="All statuses"
            value={status}
            onChange={setStatus}
            options={choices(FAMILY_REQUEST_STATUSES)}
          />
        }
        create={staff ? undefined : { label: 'New request', onClick: () => setCreating(true) }}
        renderItem={(request) => (
          <article className="grid w-full gap-2 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-medium">{request.subject}</h2>
                <p className="text-muted-foreground">
                  {staff ? `${request.from} about ` : 'About '}
                  {request.resident.name} · {formatDateTime(request.createdAt)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone="neutral">{humanise(request.kind)}</Badge>
                <State value={request.status} />
              </div>
            </div>
            <p className="whitespace-pre-line">{request.message}</p>
            {request.replies.length > 0 && (
              <ul
                aria-label={`Replies to ${request.subject}`}
                className="grid gap-2 border-l-2 pl-3"
              >
                {request.replies.map((reply) => (
                  <li key={reply.id}>
                    <p className="text-xs text-muted-foreground">
                      {reply.mine ? 'You' : reply.by} · {formatDateTime(reply.at)}
                    </p>
                    <p className="whitespace-pre-line">{reply.message}</p>
                  </li>
                ))}
              </ul>
            )}
            <div>
              <Button
                variant="secondary"
                size="sm"
                aria-label={`Reply to ${request.subject}`}
                onClick={() => setReplying(request)}
              >
                Reply
              </Button>
            </div>
          </article>
        )}
      />
      {creating && <NewRequest onClose={() => setCreating(false)} />}
      {replying && <Reply request={replying} staff={staff} onClose={() => setReplying(null)} />}
    </>
  );
}
