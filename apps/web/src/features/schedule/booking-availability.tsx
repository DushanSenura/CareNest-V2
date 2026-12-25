'use client';

import type { BookingAvailability } from '@carenest/types';
import { Badge, EmptyState, SelectField, TextField } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Loaded, Panel } from '@/features/platform/section';
import { today } from '@/features/residents/shared';
import { useOwnFacility, useScheduleOptions } from '@/features/schedule/shared';
import { getData } from '@/lib/api';

const STATE = {
  ON_SHIFT: { label: 'On shift', tone: 'success' },
  NOT_ROSTERED: { label: 'Not rostered', tone: 'neutral' },
  // Why someone is away stays with HR.
  ON_LEAVE: { label: 'Away', tone: 'danger' },
  BOOKED: { label: 'Has an appointment', tone: 'danger' },
} as const;

/** Who could attend at a proposed time, checked before booking. */
export function AvailabilityCheck() {
  const options = useScheduleOptions();
  const own = useOwnFacility();
  const [chosen, setFacility] = useState('');
  const [date, setDate] = useState(today);
  const [startTime, setStart] = useState('09:00');
  const [endTime, setEnd] = useState('10:00');
  const facilities = options.data?.facilities ?? [];
  const facilityId = chosen || own || facilities[0]?.id || '';
  const ready = !!facilityId && !!date && !!startTime && endTime > startTime;
  const people = useQuery({
    queryKey: ['appointments', 'availability', facilityId, date, startTime, endTime],
    enabled: ready,
    queryFn: ({ signal }) =>
      getData<BookingAvailability[]>(
        `/appointments/availability?${new URLSearchParams({ facilityId, date, startTime, endTime })}`,
        signal,
      ),
  });
  return (
    <Panel title="Check who is free">
      <div className="grid gap-3 text-sm">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {facilities.length > 1 && (
            <SelectField
              label="At facility"
              value={facilityId}
              onChange={(event) => setFacility(event.target.value)}
            >
              {facilities.map((facility) => (
                <option key={facility.id} value={facility.id}>
                  {facility.name}
                </option>
              ))}
            </SelectField>
          )}
          <TextField
            label="Day"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
          <TextField
            label="From time"
            type="time"
            value={startTime}
            onChange={(event) => setStart(event.target.value)}
          />
          <TextField
            label="To time"
            type="time"
            value={endTime}
            onChange={(event) => setEnd(event.target.value)}
          />
        </div>
        {!ready ? (
          <p className="text-muted-foreground">Choose a day and an end time after the start.</p>
        ) : (
          <Loaded query={people}>
            {(items) =>
              items.length === 0 ? (
                <EmptyState title="No colleagues at this facility" />
              ) : (
                <div
                  className="max-h-72 overflow-y-auto"
                  tabIndex={0}
                  role="region"
                  aria-label="Who is free"
                >
                  <ul aria-label="Colleague availability" className="divide-y">
                    {items.map((person) => (
                      <li key={person.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                        <span>{person.name}</span>
                        <Badge tone={STATE[person.state].tone}>{STATE[person.state].label}</Badge>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            }
          </Loaded>
        )}
      </div>
    </Panel>
  );
}
