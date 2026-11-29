'use client';

import type { MealOptions } from '@carenest/types';
import { SelectField } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useOwnFacility } from '@/features/schedule/shared';
import { getData } from '@/lib/api';

/** The facility a screen is showing: the caller's own, or one they pick. */
export function useFacilityChoice<T extends { id: string; name: string }>(
  facilities: T[] | undefined,
) {
  const own = useOwnFacility();
  const [chosen, setChosen] = useState<string | null>(null);
  const facility =
    facilities?.find((row) => row.id === (chosen ?? own)) ?? facilities?.[0] ?? undefined;
  const picker =
    facilities && facilities.length > 1 ? (
      <SelectField
        label="Facility"
        value={facility?.id ?? ''}
        onChange={(event) => setChosen(event.target.value)}
      >
        {facilities.map((row) => (
          <option key={row.id} value={row.id}>
            {row.name}
          </option>
        ))}
      </SelectField>
    ) : null;
  return { facility, picker };
}

export function useMealOptions() {
  return useQuery({
    queryKey: ['meals', 'options'],
    queryFn: ({ signal }) => getData<MealOptions>('/meals/options', signal),
  });
}
