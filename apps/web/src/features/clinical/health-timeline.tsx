'use client';

import type { TimelineItem } from '@carenest/types';
import { EmptyState } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { Loaded, Panel } from '@/features/platform/section';
import { getData } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

export function HealthTimeline({ residentId }: { residentId: string }) {
  const timeline = useQuery({
    queryKey: ['clinical', 'timeline', residentId],
    queryFn: ({ signal }) =>
      getData<TimelineItem[]>(`/clinical/residents/${residentId}/timeline`, signal),
  });
  return (
    <Panel title="Health timeline">
      <Loaded query={timeline}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="Nothing recorded yet" />
          ) : (
            <ol aria-label="Health timeline" className="divide-y text-sm">
              {items.map((item) => (
                <li key={`${item.kind}:${item.id}`} className="py-2">
                  <p className="font-medium">
                    {item.kind} · {item.title}
                  </p>
                  <p className="text-muted-foreground">
                    {formatDateTime(item.at)} · {item.by}
                    {item.detail && ` · ${item.detail}`}
                  </p>
                </li>
              ))}
            </ol>
          )
        }
      </Loaded>
    </Panel>
  );
}
