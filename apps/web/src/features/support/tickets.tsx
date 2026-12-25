'use client';

import type { SupportTicketSummary } from '@carenest/types';
import { Badge } from '@carenest/ui';
import {
  SUPPORT_CATEGORIES,
  SUPPORT_PRIORITIES,
  SUPPORT_STATUSES,
  supportTicketSchema,
} from '@carenest/validation';
import Link from 'next/link';
import { useState } from 'react';
import { z } from 'zod';
import { formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { Tabs } from '@/components/navigation/tabs';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { PageTitle } from '@/features/platform/section';
import { choices, FilterSelect } from '@/features/residents/shared';
import { formatDateTime, humanise } from '@/lib/format';

function NewTicket({ onClose }: { onClose: () => void }) {
  const save = useSave();
  return (
    <EntityDialog
      title="New support request"
      description="Do not include information about individual residents."
      submitLabel="Send"
      schema={formSchema(
        {
          category: z.string().nullable(),
          priority: z.string().nullable(),
          subject: z.string(),
          description: z.string(),
        },
        supportTicketSchema,
      )}
      fields={[
        {
          name: 'category',
          label: 'Category',
          type: 'select',
          options: choices(SUPPORT_CATEGORIES),
        },
        {
          name: 'priority',
          label: 'Priority',
          type: 'select',
          options: choices(SUPPORT_PRIORITIES),
        },
        { name: 'subject', label: 'Subject' },
        { name: 'description', label: 'What happened', type: 'textarea' },
      ]}
      defaults={{ category: 'TECHNICAL', priority: 'NORMAL', subject: '', description: '' }}
      onSubmit={(values) => save('POST', '/support-tickets', values, 'Support request sent.')}
      onClose={onClose}
    />
  );
}

function List({ view }: { view: 'mine' | 'managed' }) {
  const { can, href } = useUser();
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  return (
    <>
      <ResourceList<SupportTicketSummary>
        title={view === 'mine' ? 'My requests' : 'Requests to handle'}
        headingLevel="h2"
        path="support-tickets"
        searchLabel="Search by subject"
        filters={{ view, status }}
        filterControls={
          <FilterSelect
            label="Status"
            all="All statuses"
            value={status}
            onChange={setStatus}
            options={choices(SUPPORT_STATUSES)}
          />
        }
        create={
          view === 'mine' && can('support.use')
            ? { label: 'New request', onClick: () => setCreating(true) }
            : undefined
        }
        renderItem={(ticket) => (
          <>
            <div className="min-w-0 text-sm">
              <Link
                href={href(`support/${ticket.id}`)}
                className="inline-flex min-h-11 items-center font-medium text-primary hover:underline"
              >
                #{ticket.number} {ticket.subject}
              </Link>
              <p className="text-muted-foreground">
                {view === 'managed' ? `${ticket.from} · ` : ''}
                {humanise(ticket.category)} · Updated {formatDateTime(ticket.updatedAt)}
                {ticket.assignee ? ` · ${ticket.assignee}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {ticket.escalated && <Badge tone="neutral">With the platform team</Badge>}
              <Badge tone="neutral">{humanise(ticket.priority)}</Badge>
              <State value={ticket.status} />
            </div>
          </>
        )}
      />
      {creating && <NewTicket onClose={() => setCreating(false)} />}
    </>
  );
}

export function SupportTickets() {
  const { can } = useUser();
  return (
    <div className="grid grid-cols-1 gap-4">
      <PageTitle title="Support" description="Ask for help with your account or with CareNest." />
      {can('support.manage') ? (
        <Tabs
          label="Support requests"
          tabs={[
            { key: 'managed', label: 'To handle', content: <List view="managed" /> },
            { key: 'mine', label: 'Mine', content: <List view="mine" /> },
          ]}
        />
      ) : (
        <List view="mine" />
      )}
    </div>
  );
}
