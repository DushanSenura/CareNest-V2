'use client';

import type {
  BranchSummary,
  FacilitySummary,
  OrganizationSummary,
  UserSummary,
} from '@carenest/types';
import type { Permission } from '@carenest/permissions';
import { Dialog, DialogContent, Input, Skeleton } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { type KeyboardEvent, useEffect, useState } from 'react';
import { useUser } from '@/features/auth/session';
import { getData } from '@/lib/api';
import { pagesFor } from './config';

interface Result {
  key: string;
  title: string;
  detail: string;
  href: string;
}

interface Source {
  anyOf: Permission[];
  detail: string;
  path: string;
  segment: string;
  title: (record: never) => string;
}

/** Record types searched on the server, each only for roles permitted to list it. */
const SOURCES: Source[] = [
  {
    anyOf: ['staff.manage', 'admin_accounts.manage'],
    detail: 'Account',
    path: 'users',
    segment: 'users',
    title: (user: UserSummary) => `${user.firstName} ${user.lastName} (${user.email})`,
  },
  {
    anyOf: ['organizations.manage'],
    detail: 'Organization',
    path: 'organizations',
    segment: 'organizations',
    title: (item: OrganizationSummary) => item.name,
  },
  {
    anyOf: ['facilities.read'],
    detail: 'Facility',
    path: 'facilities',
    segment: 'facilities',
    title: (item: FacilitySummary) => item.name,
  },
  {
    anyOf: ['branches.read'],
    detail: 'Branch',
    path: 'branches',
    segment: 'facilities',
    title: (item: BranchSummary) => `${item.name} (${item.facilityName})`,
  },
];

export function GlobalSearch({ onClose }: { onClose: () => void }) {
  const { user, can, href } = useUser();
  const router = useRouter();
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setTerm(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);

  const sources = SOURCES.filter((source) => source.anyOf.some(can));
  const records = useQuery({
    queryKey: ['search', term],
    enabled: term.length >= 2 && sources.length > 0,
    queryFn: async ({ signal }) => {
      const found = await Promise.all(
        sources.map(async (source) => {
          const query = new URLSearchParams({ search: term, pageSize: '5' });
          const rows = await getData<{ id: string }[]>(`/${source.path}?${query}`, signal);
          return rows.map((row): Result => {
            const title = source.title(row as never);
            // The list page is opened filtered to this record.
            const filter = 'email' in row ? String(row.email) : title.split(' (')[0]!;
            return {
              key: `${source.path}:${row.id}`,
              title,
              detail: source.detail,
              href: `${href(source.segment)}?${new URLSearchParams({ q: filter })}`,
            };
          });
        }),
      );
      return found.flat();
    },
  });

  const needle = text.trim().toLowerCase();
  const pages: Result[] = pagesFor(user.permissions, user.assignment.role)
    .filter((page) => page.label.toLowerCase().includes(needle))
    .map((page) => ({
      key: `page:${page.segment}`,
      title: page.label,
      detail: 'Page',
      href: href(page.segment),
    }));
  const results = [...pages, ...(term.length >= 2 ? (records.data ?? []) : [])];

  const open = (result: Result) => {
    onClose();
    router.push(result.href);
  };
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('input, [data-result]')];
    const index = items.indexOf(document.activeElement as HTMLElement);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    items[(index + step + items.length) % items.length]?.focus();
  };

  return (
    <Dialog open onOpenChange={(value) => !value && onClose()}>
      <DialogContent title="Search" description="Find pages and records you have access to.">
        <div className="grid gap-3" onKeyDown={move}>
          <Input
            type="search"
            aria-label="Search CareNest"
            placeholder="Type a page, name or email"
            autoFocus
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && results[0]) open(results[0]);
            }}
          />
          <ul aria-label="Search results" className="max-h-[50dvh] overflow-y-auto">
            {results.map((result) => (
              <li key={result.key}>
                <button
                  type="button"
                  data-result
                  onClick={() => open(result)}
                  className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-sm hover:bg-primary/10 focus-visible:bg-primary/10"
                >
                  <span className="min-w-0 truncate">{result.title}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{result.detail}</span>
                </button>
              </li>
            ))}
          </ul>
          <p role="status" className="text-sm text-muted-foreground">
            {records.isFetching
              ? 'Searching…'
              : records.error
                ? 'Records could not be searched. Pages are still listed.'
                : results.length === 0
                  ? 'Nothing matches.'
                  : ''}
          </p>
          {records.isFetching && <Skeleton className="h-8" />}
        </div>
      </DialogContent>
    </Dialog>
  );
}
