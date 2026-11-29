'use client';

import type { PaginationMeta } from '@carenest/types';
import { Button, Card, EmptyState, ErrorState, Input, Skeleton } from '@carenest/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { type ReactNode, useDeferredValue, useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api';

export type Filters = Record<string, string | undefined>;

export function queryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  return search.toString();
}

function useDebounced(value: string, delayMs: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/** All records of a small reference list, for select boxes. */
export function useOptions<T>(path: string, enabled = true) {
  return useQuery({
    queryKey: [path, 'options'],
    enabled,
    queryFn: async ({ signal }) =>
      (await api.request<T[]>(`/${path}?pageSize=100`, { signal })).data,
  });
}

/** Searchable, server-paginated list with loading, empty and error states. */
export function ResourceList<T extends { id: string }>({
  title,
  path,
  filters = {},
  filterControls,
  create,
  searchLabel,
  renderItem,
  headingLevel = 'h1',
  initialSearch = '',
}: {
  title: string;
  path: string;
  filters?: Filters;
  filterControls?: ReactNode;
  create?: { label: string; onClick: () => void };
  searchLabel: string;
  renderItem: (item: T) => ReactNode;
  headingLevel?: 'h1' | 'h2';
  initialSearch?: string;
}) {
  const [search, setSearch] = useState(initialSearch);
  const debounced = useDebounced(useDeferredValue(search), 300);
  const filterKey = queryString({ ...filters, search: debounced.trim() });
  const [position, setPosition] = useState({ key: filterKey, page: 1 });
  // Changing the search or a filter returns to the first page.
  const page = position.key === filterKey ? position.page : 1;
  const setPage = (next: number) => setPosition({ key: filterKey, page: next });

  const list = useQuery({
    queryKey: [path, filterKey, page],
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const result = await api.request<T[]>(`/${path}?${filterKey}&page=${page}&pageSize=10`, {
        signal,
      });
      return { items: result.data, pagination: result.meta.pagination as PaginationMeta };
    },
  });
  const Heading = headingLevel;

  return (
    <section className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading
          className={headingLevel === 'h1' ? 'text-2xl font-semibold' : 'text-lg font-semibold'}
        >
          {title}
        </Heading>
        {create && (
          <Button onClick={create.onClick}>
            <Plus aria-hidden />
            {create.label}
          </Button>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <Input
          type="search"
          aria-label={searchLabel}
          placeholder={searchLabel}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {filterControls}
      </div>
      <Card>
        {list.isPending ? (
          <div className="grid gap-3 p-4">
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
          </div>
        ) : list.error ? (
          <ErrorState
            title="Could not load the list"
            description={errorMessage(list.error)}
            onRetry={() => list.refetch()}
            retrying={list.isFetching}
          />
        ) : list.data.items.length === 0 ? (
          <EmptyState title={debounced ? 'Nothing matches your search' : 'Nothing here yet'} />
        ) : (
          <ul className="divide-y" aria-label={title} aria-busy={list.isFetching}>
            {list.data.items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                {renderItem(item)}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {list.data && list.data.pagination.totalPages > 1 && (
        <nav aria-label={`${title} pages`} className="flex items-center justify-end gap-3">
          <p className="text-sm text-muted-foreground">
            Page {page} of {list.data.pagination.totalPages} · {list.data.pagination.totalItems}{' '}
            total
          </p>
          <Button
            variant="secondary"
            size="icon"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button
            variant="secondary"
            size="icon"
            aria-label="Next page"
            disabled={page >= list.data.pagination.totalPages}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight aria-hidden />
          </Button>
        </nav>
      )}
    </section>
  );
}
