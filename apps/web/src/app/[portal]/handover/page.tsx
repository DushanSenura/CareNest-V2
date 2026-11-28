'use client';

import type { HandoverEntry } from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import { useMutation } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ResourceList } from '@/components/tables/resource-list';
import { HandoverDialog } from '@/features/care/handover-dialog';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { formatDay } from '@/features/residents/shared';
import { errorMessage } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

function Handovers() {
  const { can } = useUser();
  const save = useSave();
  const [creating, setCreating] = useState(false);
  const acknowledge = useMutation({
    mutationFn: (id: string) =>
      save('POST', `/care/handovers/${id}/acknowledgement`, undefined, 'Marked as read.'),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const mayWrite = can('daily_care.create') || can('observations.create');
  return (
    <>
      <ResourceList<HandoverEntry>
        title="Shift handover"
        path="care/handovers"
        searchLabel="Search handover summaries"
        create={mayWrite ? { label: 'New handover', onClick: () => setCreating(true) } : undefined}
        renderItem={(item) => (
          <article className="grid w-full gap-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">
                {humanise(item.period)} shift, {formatDay(item.shiftDate)} · {item.facility.name}
              </h2>
              <Badge tone={item.acknowledged ? 'success' : 'warning'}>
                {item.acknowledged ? 'Read' : 'Not read'}
              </Badge>
            </div>
            <p className="text-muted-foreground">
              {item.createdBy} · {formatDateTime(item.createdAt)}
            </p>
            <p className="whitespace-pre-line">{item.summary}</p>
            {item.items.length > 0 && (
              <ul aria-label="Resident notes" className="grid gap-1.5">
                {item.items.map((note) => (
                  <li key={note.id} className="rounded-lg bg-primary/5 p-2">
                    <span className="font-medium">{note.resident.name}: </span>
                    {note.note}
                    {note.attention && (
                      <Badge tone="warning" className="ml-2">
                        Needs attention
                      </Badge>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {item.acknowledgedBy.length > 0 && (
              <p className="text-muted-foreground">Read by {item.acknowledgedBy.join(', ')}</p>
            )}
            {!item.acknowledged && (
              <Button
                size="sm"
                className="justify-self-start"
                aria-label={`Mark as read: ${humanise(item.period).toLowerCase()} handover by ${item.createdBy}`}
                loading={acknowledge.isPending && acknowledge.variables === item.id}
                onClick={() => acknowledge.mutate(item.id)}
              >
                <Check aria-hidden />
                Mark as read
              </Button>
            )}
          </article>
        )}
      />
      {creating && <HandoverDialog onClose={() => setCreating(false)} />}
    </>
  );
}

export default function HandoverPage() {
  return (
    <RequireAccess anyOf={['daily_care.read']}>
      <Handovers />
    </RequireAccess>
  );
}
