'use client';

import type { LeaveTypeEntry } from '@carenest/types';
import { Button } from '@carenest/ui';
import { EMPLOYMENT_CATEGORIES, leaveTypeSchema } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useSave } from '@/features/organizations/shared';
import { Loaded, Panel } from '@/features/platform/section';
import { choices } from '@/features/residents/shared';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';

export function useLeaveTypes() {
  return useQuery({
    queryKey: ['hr', 'leave-types'],
    queryFn: ({ signal }) => getData<LeaveTypeEntry[]>('/hr/leave-types', signal),
  });
}

/** Choices of the kinds of leave in use. */
export const leaveChoices = (types: LeaveTypeEntry[] | undefined) =>
  (types ?? [])
    .filter((type) => type.active)
    .map((type) => ({ value: type.code, label: humanise(type.code) }));

const describe = (type: LeaveTypeEntry) =>
  [
    type.defaultDays === null ? 'no yearly default' : `${type.defaultDays} days a year`,
    type.categories.length ? `for ${type.categories.map(humanise).join(', ')}` : null,
    type.paid ? 'paid' : 'unpaid',
    type.active ? null : 'not in use',
  ]
    .filter(Boolean)
    .join(' · ');

export function LeaveTypesPanel() {
  const save = useSave();
  const types = useLeaveTypes();
  const [editing, setEditing] = useState<LeaveTypeEntry | 'new' | null>(null);
  const current = editing === 'new' ? null : editing;
  return (
    <Panel
      title="Leave types and yearly entitlements"
      action={
        <Button variant="secondary" onClick={() => setEditing('new')}>
          Add leave type
        </Button>
      }
    >
      <p className="text-sm text-muted-foreground">
        CareNest assumes no statutory figures. A figure set for one person overrides the default.
      </p>
      <Loaded query={types}>
        {(items) => (
          <ul aria-label="Leave types" className="divide-y text-sm">
            {items.map((type) => (
              <li
                key={type.code}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <p>
                  <span className="font-medium">{humanise(type.code)}</span>: {describe(type)}
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Change: ${humanise(type.code)}`}
                  onClick={() => setEditing(type)}
                >
                  Change
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Loaded>
      {editing && (
        <EntityDialog
          title={current ? `Leave type: ${humanise(current.code)}` : 'Add leave type'}
          description="Applies to the whole organization."
          submitLabel="Save leave type"
          schema={leaveTypeSchema}
          fields={[
            // The name of an existing kind identifies it, so it is not offered for change.
            ...(current ? [] : [{ name: 'name', label: 'Name' }]),
            { name: 'defaultDays', label: 'Days a year, if the same for all', type: 'number' },
            {
              name: 'categories',
              label: 'Applies to (none ticked means everyone)',
              type: 'checks',
              options: choices(EMPLOYMENT_CATEGORIES),
            },
            { name: 'paid', label: 'Paid leave', type: 'boolean' },
            { name: 'active', label: 'In use', type: 'boolean' },
          ]}
          defaults={{
            name: current ? current.code : '',
            defaultDays: current?.defaultDays ?? '',
            categories: current?.categories ?? [],
            paid: current?.paid ?? true,
            active: current?.active ?? true,
          }}
          onSubmit={(body) => save('PUT', '/hr/leave-types', body, 'Leave type saved.')}
          onClose={() => setEditing(null)}
        />
      )}
    </Panel>
  );
}
