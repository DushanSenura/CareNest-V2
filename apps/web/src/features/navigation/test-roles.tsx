'use client';

import type { RoleAssignment, TestRoleOverview } from '@carenest/types';
import { Alert, Button, EmptyState } from '@carenest/ui';
import { isRole, ROLE_DETAILS, ROLES } from '@carenest/permissions';
import { addTestRoleSchema } from '@carenest/validation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useRecords } from '@/components/forms/record-list';
import { useSwitchContext, useUser } from '@/features/auth/session';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { errorMessage, getData, send } from '@/lib/api';
import { roleLabel } from './config';
import { placeOf } from './context-dialog';

/** Saves a change to your own roles and reloads who you are, so the selector shows it. */
function useRoleChange() {
  const queryClient = useQueryClient();
  return async (path: string, body: unknown) => {
    const result = await send<{ added?: number; removed?: number }>('POST', path, body);
    await queryClient.invalidateQueries({ queryKey: ['test-roles'] });
    await queryClient.fetchQuery({
      queryKey: ['auth', 'me'],
      queryFn: () => getData('/auth/me'),
      staleTime: 0,
    });
    return result;
  };
}

function AddRole({ data, onClose }: { data: TestRoleOverview; onClose: () => void }) {
  const change = useRoleChange();
  const levelOf = (role: unknown) =>
    role === 'ALL' ? 'branch' : isRole(role) ? ROLE_DETAILS[role].level : 'branch';
  const facilitiesOf = (organizationId: unknown) =>
    data.organizations.find((o) => o.id === organizationId)?.facilities ?? [];
  const toBody = (v: Record<string, unknown>) => ({
    role: v.role,
    organizationId: v.organizationId,
    facilityId: levelOf(v.role) === 'organization' ? null : v.facilityId,
    branchId: levelOf(v.role) === 'branch' ? v.branchId : null,
  });
  const first = data.organizations[0];
  return (
    <EntityDialog
      title="Add a role and location"
      description="The role is added to your own account and appears under Role and location."
      submitLabel="Add"
      schema={formSchema(
        {
          role: z.string().nullable(),
          organizationId: z.string().nullable(),
          facilityId: z.string().nullable(),
          branchId: z.string().nullable(),
        },
        addTestRoleSchema,
        toBody,
      )}
      fields={[
        {
          name: 'role',
          label: 'Role',
          type: 'select',
          options: [
            { value: 'ALL', label: 'All 19 roles' },
            ...ROLES.filter((role) => role !== 'SUPER_ADMIN').map((role) => ({
              value: role,
              label: ROLE_DETAILS[role].label,
            })),
          ],
        },
        {
          name: 'organizationId',
          label: 'Organization',
          type: 'select',
          placeholder: 'Choose an organization',
          options: data.organizations.map((o) => ({ value: o.id, label: o.name })),
          resets: ['facilityId', 'branchId'],
        },
        {
          name: 'facilityId',
          label: 'Facility',
          type: 'select',
          placeholder: 'Choose a facility',
          options: (v) =>
            facilitiesOf(v.organizationId).map((f) => ({ value: f.id, label: f.name })),
          hidden: (v) => levelOf(v.role) === 'organization',
          resets: ['branchId'],
        },
        {
          name: 'branchId',
          label: 'Branch',
          type: 'select',
          placeholder: 'Choose a branch',
          options: (v) =>
            (facilitiesOf(v.organizationId).find((f) => f.id === v.facilityId)?.branches ?? []).map(
              (b) => ({ value: b.id, label: b.name }),
            ),
          hidden: (v) => levelOf(v.role) !== 'branch',
        },
      ]}
      defaults={{
        role: 'ALL',
        organizationId: data.organizations.length === 1 ? first!.id : null,
        facilityId: null,
        branchId: null,
      }}
      onSubmit={async (values) => {
        const { added } = await change('/test-roles', toBody(values as Record<string, unknown>));
        toast.success(added ? `Added ${added} role${added === 1 ? '' : 's'}.` : 'Already added.');
      }}
      onClose={onClose}
    />
  );
}

function Row({ item }: { item: RoleAssignment }) {
  const change = useRoleChange();
  const switchContext = useSwitchContext();
  const switching = useMutation({
    mutationFn: switchContext,
    onError: (error) => toast.error(errorMessage(error)),
  });
  const removing = useMutation({
    mutationFn: () => change(`/test-roles/${item.id}/removal`, {}),
    onSuccess: () => toast.success('Role removed.'),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const name = `${roleLabel(item.role)}, ${placeOf(item)}`;
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div>
        <p className="font-medium">{roleLabel(item.role)}</p>
        <p className="text-muted-foreground">
          {item.organization?.name}
          {item.facility ? ` · ${placeOf(item)}` : ' · whole organization'}
        </p>
      </div>
      <div className="flex gap-2">
        <Button
          aria-label={`Open dashboard of ${name}`}
          disabled={!item.available}
          loading={switching.isPending}
          onClick={() => switching.mutate({ assignmentId: item.id })}
        >
          Open dashboard
        </Button>
        <Button
          variant="secondary"
          aria-label={`Remove ${name}`}
          loading={removing.isPending}
          onClick={() => removing.mutate()}
        >
          Remove
        </Button>
      </div>
    </li>
  );
}

export function TestRoles() {
  const { user } = useUser();
  const change = useRoleChange();
  const overview = useRecords<TestRoleOverview>('test-roles');
  const [adding, setAdding] = useState(false);
  const clear = useMutation({
    mutationFn: () => change('/test-roles/removal', {}),
    onSuccess: () => toast.success('All test roles removed.'),
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <div className="grid gap-4">
      <PageTitle
        title="Roles and locations"
        description="Add roles to your own account to open their dashboards and test them."
      />
      <Loaded query={overview}>
        {(data) =>
          !data.enabled ? (
            <Alert>
              Role testing is switched off on this installation. It is available on development and
              test systems only, never in production.
            </Alert>
          ) : (
            <>
              <Alert>
                A role you add gives {user.firstName}’s account that role’s real access at that
                place, including resident records where the role allows them. Use fictional data
                only. Each addition and switch is recorded in the audit log. To come back, open Role
                and location at the foot of the sidebar and switch to Super Admin.
              </Alert>
              <Panel
                title="Your test roles"
                action={
                  <div className="flex flex-wrap gap-2">
                    {data.items.length > 0 && (
                      <Button
                        variant="secondary"
                        loading={clear.isPending}
                        onClick={() => clear.mutate()}
                      >
                        Remove all
                      </Button>
                    )}
                    <Button onClick={() => setAdding(true)}>Add role and location</Button>
                  </div>
                }
              >
                {data.items.length === 0 ? (
                  <EmptyState
                    title="No test roles yet"
                    description="Choose “Add role and location”. “All 19 roles” adds every role at one branch."
                  />
                ) : (
                  <ul aria-label="Your test roles" className="divide-y text-sm">
                    {data.items.map((item) => (
                      <Row key={item.id} item={item} />
                    ))}
                  </ul>
                )}
              </Panel>
              {adding && <AddRole data={data} onClose={() => setAdding(false)} />}
            </>
          )
        }
      </Loaded>
    </div>
  );
}
