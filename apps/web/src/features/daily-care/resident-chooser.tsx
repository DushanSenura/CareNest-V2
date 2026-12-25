'use client';

import type { MorningResidentRow } from '@carenest/types';
import { Card, EmptyState, SelectMenuField, TextField } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { Loaded } from '@/features/platform/section';
import { getData } from '@/lib/api';

/** Told which resident was chosen, so that the next view of the day opens on the same one. */
export const ResidentSelection = createContext<(residentId: string) => void>(() => undefined);

/**
 * Choose one of the current residents of the place of work, then show something for them. The
 * content is keyed by resident, so nothing typed for one reaches another.
 */
export function ResidentChooser({
  initial,
  children,
}: {
  initial: string | null;
  children: (residentId: string) => ReactNode;
}) {
  const [chosen, setChosen] = useState(initial);
  const [search, setSearch] = useState('');
  const remember = useContext(ResidentSelection);
  // The address brings the same resident back after a reload.
  useEffect(() => {
    if (!chosen) return;
    remember(chosen);
    window.history.replaceState(null, '', `?${new URLSearchParams({ resident: chosen })}`);
  }, [chosen, remember]);
  const residents = useQuery({
    queryKey: ['daily-reports', 'morning-residents'],
    queryFn: ({ signal }) =>
      getData<MorningResidentRow[]>('/daily-reports/morning/residents', signal),
  });
  return (
    <Loaded query={residents}>
      {(rows) => {
        if (rows.length === 0) {
          return (
            <Card className="p-4">
              <EmptyState
                title="No residents to show"
                description="Current residents of your place of work appear here."
              />
            </Card>
          );
        }
        const current = rows.find((row) => row.id === chosen) ?? rows[0]!;
        const words = search.toLowerCase().split(/\s+/).filter(Boolean);
        const matches = rows.filter((row) =>
          words.every((word) =>
            `${row.name} ${row.reference} ${row.room ?? ''}`.toLowerCase().includes(word),
          ),
        );
        const options = matches.includes(current) ? matches : [current, ...matches];
        return (
          <div className="grid min-w-0 gap-4">
            <Card className="grid items-start gap-3 p-4 sm:grid-cols-2">
              <SelectMenuField
                label="Resident"
                value={current.id}
                onChange={(event) => setChosen(event.target.value)}
              >
                {options.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </SelectMenuField>
              <TextField
                label="Find a resident"
                type="search"
                placeholder="Name, reference, room or bed"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </Card>
            <div key={current.id}>{children(current.id)}</div>
          </div>
        );
      }}
    </Loaded>
  );
}
