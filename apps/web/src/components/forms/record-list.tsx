'use client';

import { EmptyState } from '@carenest/ui';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Loaded, Panel } from '@/features/platform/section';
import { getData } from '@/lib/api';

/** A short reference list loaded from one path, keyed so that saving refreshes it. */
export function useRecords<T>(path: string, enabled = true) {
  return useQuery({
    queryKey: [path],
    enabled,
    queryFn: ({ signal }) => getData<T>(`/${path}`, signal),
  });
}

export function RecordList<T extends { id: string }>({
  title,
  query,
  empty,
  children,
}: {
  title: string;
  query: UseQueryResult<T[]>;
  empty: string;
  children: (row: T) => ReactNode;
}) {
  return (
    <Panel title={title}>
      <Loaded query={query}>
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState title={empty} />
          ) : (
            <ul aria-label={title} className="divide-y text-sm">
              {rows.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  {children(row)}
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </Panel>
  );
}
