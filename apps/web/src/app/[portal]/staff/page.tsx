'use client';

import type { EmployeeSummary } from '@carenest/types';
import { createEmployeeSchema, EMPLOYMENT_STATUSES } from '@carenest/validation';
import Link from 'next/link';
import { useState } from 'react';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { employeeDefaults, employeeFields } from '@/features/hr/employee-fields';
import { useHrOptions } from '@/features/hr/shared';
import { useSave } from '@/features/organizations/shared';
import { choices, FilterSelect, today } from '@/features/residents/shared';
import { humanise } from '@/lib/format';

function NewEmployee({ onClose }: { onClose: () => void }) {
  const save = useSave();
  const options = useHrOptions();
  if (!options.data) return null;
  const { accounts, facilities } = options.data;
  return (
    <EntityDialog
      title="Add employee"
      description="Employee records are added to existing accounts. Create the account first if needed."
      submitLabel="Add employee"
      schema={createEmployeeSchema}
      fields={[
        {
          name: 'userId',
          label: 'Account',
          type: 'select',
          placeholder: accounts.length ? 'Choose an account' : 'Every account has a record',
          options: accounts.map((a) => ({ value: a.id, label: `${a.name} · ${a.email}` })),
        },
        ...employeeFields(facilities),
      ]}
      defaults={{
        userId: null,
        ...employeeDefaults(),
        facilityId: facilities.length === 1 ? facilities[0]!.id : null,
        startedOn: today(),
      }}
      onSubmit={(body) => save('POST', '/hr/employees', body, 'Employee added.')}
      onClose={onClose}
    />
  );
}

function Employees() {
  const { can, href } = useUser();
  const [status, setStatus] = useState('');
  const [adding, setAdding] = useState(false);
  return (
    <>
      <ResourceList<EmployeeSummary>
        title="Employees"
        path="hr/employees"
        searchLabel="Search by name, number or job title"
        filters={{ status }}
        filterControls={
          <FilterSelect
            label="Status"
            value={status}
            onChange={setStatus}
            all="Any status"
            options={choices(EMPLOYMENT_STATUSES)}
          />
        }
        create={
          can('staff.manage')
            ? { label: 'Add employee', onClick: () => setAdding(true) }
            : undefined
        }
        renderItem={(item) => (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <Link
                href={`${href('staff')}/${item.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {item.user.name} · {item.number}
              </Link>
              <p className="break-words text-muted-foreground">
                {item.jobTitle} · {humanise(item.category)} · {item.facility.name}
                {item.department && ` · ${item.department.name}`}
              </p>
            </div>
            <State
              value={
                item.status === 'ACTIVE'
                  ? 'ACTIVE'
                  : item.status === 'OFFBOARDED'
                    ? 'CANCELLED'
                    : 'PENDING_COLLEAGUE'
              }
              label={humanise(item.status)}
            />
          </div>
        )}
      />
      {adding && <NewEmployee onClose={() => setAdding(false)} />}
    </>
  );
}

export default function StaffPage() {
  return (
    <RequireAccess anyOf={['staff.read']}>
      <Employees />
    </RequireAccess>
  );
}
