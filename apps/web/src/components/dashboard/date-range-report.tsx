'use client';

import { Alert, TextField } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Loaded, PageTitle } from '@/features/platform/section';
import { today } from '@/features/residents/shared';
import { getData } from '@/lib/api';

/** A report over a chosen period of at most 93 days, starting with the last 30. */
export function DateRangeReport<T>({
  title,
  description,
  endpoint,
  queryKey,
  maxDays = 93,
  actions,
  children,
}: {
  title: string;
  description: string;
  endpoint: string;
  queryKey: string;
  maxDays?: number;
  actions?: (range: { from: string; to: string }) => ReactNode;
  children: (data: T) => ReactNode;
}) {
  const [from, setFrom] = useState(() =>
    new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10),
  );
  const [to, setTo] = useState(today);
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  const valid = days >= 0 && days < maxDays;
  const report = useQuery({
    queryKey: [queryKey, 'report', from, to],
    enabled: valid,
    queryFn: ({ signal }) => getData<T>(`${endpoint}?from=${from}&to=${to}`, signal),
  });
  return (
    <div className="grid gap-4">
      <PageTitle title={title} description={description} />
      <div className="flex flex-wrap items-end gap-3">
        <TextField
          label="From"
          type="date"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
        />
        <TextField
          label="To"
          type="date"
          value={to}
          onChange={(event) => setTo(event.target.value)}
        />
        {valid && actions?.({ from, to })}
      </div>
      {valid ? (
        <Loaded query={report}>{children}</Loaded>
      ) : (
        <Alert>Choose a period of at most {maxDays} days, with the start before the end.</Alert>
      )}
    </div>
  );
}
