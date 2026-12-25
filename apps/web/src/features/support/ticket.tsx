'use client';

import type { SupportTicketDetail } from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import {
  SUPPORT_PRIORITIES,
  SUPPORT_STATUSES,
  supportEscalateSchema,
  supportReplySchema,
  supportUpdateSchema,
} from '@carenest/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { choices } from '@/features/residents/shared';
import { errorMessage, getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

type Form = 'reply' | 'update' | 'escalate';

function Ticket({ ticket }: { ticket: SupportTicketDetail }) {
  const save = useSave();
  const [open, setOpen] = useState<Form | null>(null);
  const { version, may } = ticket;
  const path = `/support-tickets/${ticket.id}`;
  const close = useMutation({
    mutationFn: () => save('POST', `${path}/close`, { version }, 'Request closed.'),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const replyBody = (v: Record<string, unknown>) => ({
    message: v.message,
    internal: v.internal === true || v.internal === 'true',
    version,
  });
  const updateBody = (v: Record<string, unknown>) => ({ ...v, version });
  return (
    <>
      <PageTitle title={`#${ticket.number} ${ticket.subject}`} />
      <div className="flex flex-wrap items-center gap-2">
        <State value={ticket.status} />
        <Badge tone="neutral">{humanise(ticket.priority)}</Badge>
        <Badge tone="neutral">{humanise(ticket.category)}</Badge>
        {ticket.escalated && <Badge tone="neutral">With the platform team</Badge>}
      </div>
      <div className="flex flex-wrap gap-2">
        {may.reply && <Button onClick={() => setOpen('reply')}>Reply</Button>}
        {may.manage && ticket.status !== 'CLOSED' && (
          <Button variant="secondary" onClick={() => setOpen('update')}>
            Change status or owner
          </Button>
        )}
        {may.escalate && (
          <Button variant="secondary" onClick={() => setOpen('escalate')}>
            Pass to the platform team
          </Button>
        )}
        {may.close && (
          <Button variant="secondary" disabled={close.isPending} onClick={() => close.mutate()}>
            Close request
          </Button>
        )}
      </div>
      <Panel title={`Raised by ${ticket.from} on ${formatDateTime(ticket.createdAt)}`}>
        <p className="text-sm break-words whitespace-pre-line">{ticket.description}</p>
        {ticket.assignee && (
          <p className="mt-2 text-sm text-muted-foreground">Handled by {ticket.assignee}</p>
        )}
      </Panel>
      <Panel title="History">
        {ticket.entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">No replies yet.</p>
        ) : (
          <ul aria-label="History" className="grid gap-3 text-sm">
            {ticket.entries.map((entry) => (
              <li key={entry.id} className="border-l-2 pl-3">
                <p className="text-xs text-muted-foreground">
                  {entry.mine ? 'You' : entry.by} · {formatDateTime(entry.at)}
                  {entry.internal ? ' · Internal note' : ''}
                  {entry.kind === 'ESCALATION' ? ' · Passed to the platform team' : ''}
                </p>
                <p className="break-words whitespace-pre-line">{entry.message}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {open === 'reply' && (
        <EntityDialog
          title="Reply"
          submitLabel="Send reply"
          schema={formSchema(
            { message: z.string(), internal: z.union([z.boolean(), z.string()]) },
            supportReplySchema,
            replyBody,
          )}
          fields={[
            { name: 'message', label: 'Message', type: 'textarea' },
            ...(may.manage
              ? [
                  {
                    name: 'internal',
                    label: 'Internal note, hidden from the person who asked',
                    type: 'boolean' as const,
                    options: [
                      { value: 'false', label: 'No' },
                      { value: 'true', label: 'Yes' },
                    ],
                  },
                ]
              : []),
          ]}
          defaults={{ message: '', internal: false }}
          onSubmit={(values) =>
            save(
              'POST',
              `${path}/replies`,
              replyBody(values as Record<string, unknown>),
              'Reply sent.',
            )
          }
          onClose={() => setOpen(null)}
        />
      )}
      {open === 'update' && (
        <EntityDialog
          title="Change status or owner"
          submitLabel="Save"
          schema={formSchema(
            {
              status: z.string().nullable(),
              priority: z.string().nullable(),
              assigneeId: z.string().nullable(),
            },
            supportUpdateSchema,
            updateBody,
          )}
          fields={[
            { name: 'status', label: 'Status', type: 'select', options: choices(SUPPORT_STATUSES) },
            {
              name: 'priority',
              label: 'Priority',
              type: 'select',
              options: choices(SUPPORT_PRIORITIES),
            },
            {
              name: 'assigneeId',
              label: 'Handled by',
              type: 'select',
              placeholder: 'Nobody yet',
              options: ticket.assignees.map((a) => ({ value: a.id, label: a.name })),
            },
          ]}
          defaults={{
            status: ticket.status,
            priority: ticket.priority,
            assigneeId: ticket.assigneeId,
          }}
          onSubmit={(values) =>
            save('PATCH', path, updateBody(values as Record<string, unknown>), 'Request updated.')
          }
          onClose={() => setOpen(null)}
        />
      )}
      {open === 'escalate' && (
        <EntityDialog
          title="Pass to the platform team"
          description="They will read this request and its history. Check that it names no resident."
          submitLabel="Pass on"
          schema={formSchema({ reason: z.string() }, supportEscalateSchema, (v) => ({
            ...v,
            version,
          }))}
          fields={[{ name: 'reason', label: 'Why it needs them', type: 'textarea' }]}
          defaults={{ reason: '' }}
          onSubmit={(values) =>
            save(
              'POST',
              `${path}/escalate`,
              { ...(values as Record<string, unknown>), version },
              'Passed to the platform team.',
            )
          }
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

export function SupportTicket({ id }: { id: string }) {
  const { href } = useUser();
  const query = useQuery({
    queryKey: ['support-tickets', id],
    queryFn: ({ signal }) => getData<SupportTicketDetail>(`/support-tickets/${id}`, signal),
  });
  return (
    <div className="grid grid-cols-1 gap-4">
      <Link
        href={href('support')}
        className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline"
      >
        <ArrowLeft aria-hidden className="size-4" />
        All support requests
      </Link>
      <Loaded query={query}>{(ticket) => <Ticket ticket={ticket} />}</Loaded>
    </div>
  );
}
