'use client';

import { isRole, ROLE_DETAILS, ROLES } from '@carenest/permissions';
import type { CreatedUser, UserSummary } from '@carenest/types';
import { Alert, Badge, Button, Dialog, DialogContent, SelectField } from '@carenest/ui';
import { assignRoleSchema, createUserSchema, updateUserSchema } from '@carenest/validation';
import { useState } from 'react';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { roleMessage, StatusBadge, useSave } from '@/features/organizations/shared';
import { ManageUserDialog } from '@/features/users/manage-user-dialog';
import { ManageRolesDialog } from '@/features/users/manage-roles-dialog';
import { usePageParams } from '@/hooks/use-new-param';
import { useAssignmentFields } from '@/features/users/assignment-fields';

const personFields: FieldConfig[] = [
  { name: 'firstName', label: 'First name' },
  { name: 'lastName', label: 'Last name' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'phone', label: 'Phone', type: 'tel' },
];

export default function UsersPage() {
  return (
    <RequireAccess anyOf={['staff.manage', 'admin_accounts.manage']}>
      <Users />
    </RequireAccess>
  );
}

type Editing =
  { kind: 'create' } | { kind: 'details' | 'role' | 'roles' | 'manage'; user: UserSummary } | null;

const roleLabel = (role: string) => (isRole(role) ? ROLE_DETAILS[role].label : role);

function Users() {
  const save = useSave();
  const assignment = useAssignmentFields();
  const params = usePageParams();
  const [selected, setEditing] = useState<Editing>(null);
  const editing: Editing =
    params.creating === 'account' && assignment.canCreate ? { kind: 'create' } : selected;
  const [created, setCreated] = useState<CreatedUser | null>(null);
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [facilityId, setFacilityId] = useState('');
  const close = () => {
    setEditing(null);
    if (params.creating) params.clear();
  };

  return (
    <>
      <ResourceList<UserSummary>
        key={params.query}
        initialSearch={params.query}
        title="Accounts"
        path="users"
        searchLabel="Search by name or email"
        filters={{ role, status, facilityId }}
        filterControls={
          <div className="grid gap-3 sm:grid-cols-3">
            <SelectField label="Role" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">All roles</option>
              {ROLES.map((value) => (
                <option key={value} value={value}>
                  {ROLE_DETAILS[value].label}
                </option>
              ))}
            </SelectField>
            <SelectField label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Any status</option>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
            </SelectField>
            <SelectField
              label="Facility"
              value={facilityId}
              onChange={(e) => setFacilityId(e.target.value)}
            >
              <option value="">All facilities</option>
              {assignment.facilities.map((facility) => (
                <option key={facility.id} value={facility.id}>
                  {facility.name}
                </option>
              ))}
            </SelectField>
          </div>
        }
        create={
          assignment.canCreate
            ? { label: 'New account', onClick: () => setEditing({ kind: 'create' }) }
            : undefined
        }
        renderItem={(user) => {
          const name = `${user.firstName} ${user.lastName}`;
          const { organization, facility, branch } = user.assignment;
          return (
            <>
              <div className="min-w-0 text-sm">
                <p className="font-medium">{name}</p>
                <p className="break-all text-muted-foreground">{user.email}</p>
                <p className="text-muted-foreground">
                  {[
                    roleLabel(user.assignment.role),
                    facility?.name ?? organization?.name ?? 'Platform',
                    branch?.name,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  {user.assignments.length > 1 && ` · +${user.assignments.length - 1} more role`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={user.status} />
                {user.locked && <Badge tone="warning">Locked</Badge>}
                {!user.emailVerified && <Badge>Email unverified</Badge>}
                {user.manageable && (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={`Manage ${name}`}
                    onClick={() => setEditing({ kind: 'manage', user })}
                  >
                    Manage
                  </Button>
                )}
              </div>
            </>
          );
        }}
      />

      {editing?.kind === 'create' && (
        <EntityDialog
          title="New account"
          description="A temporary password is generated. It must be changed at first sign-in."
          submitLabel="Create account"
          schema={createUserSchema}
          fields={[...personFields, ...assignment.fields]}
          defaults={{
            firstName: '',
            lastName: '',
            email: '',
            phone: '',
            ...assignment.defaults,
          }}
          onSubmit={async (body) => {
            // A platform role carries no place, even if a selector was filled in earlier.
            const input = body as { role: string };
            const payload =
              input.role === 'SUPER_ADMIN'
                ? { ...input, organizationId: null, facilityId: null, branchId: null }
                : input;
            const result = await save('POST', '/users', payload, roleMessage('Account created.'));
            // A privileged account waiting for approval has no password yet.
            if (!(result as { pendingApproval?: unknown }).pendingApproval) {
              setCreated(result as CreatedUser);
            }
          }}
          onClose={close}
        />
      )}
      {editing?.kind === 'details' && (
        <EntityDialog
          title="Edit details"
          description="Changing the email signs the person out and requires verification."
          submitLabel="Save changes"
          schema={updateUserSchema}
          fields={personFields}
          defaults={{
            firstName: editing.user.firstName,
            lastName: editing.user.lastName,
            email: editing.user.email,
            phone: editing.user.phone ?? '',
            version: editing.user.version,
          }}
          onSubmit={(body) => save('PATCH', `/users/${editing.user.id}`, body, 'Account saved.')}
          onClose={close}
        />
      )}
      {editing?.kind === 'role' && (
        <EntityDialog
          title="Change primary role"
          description="The person is signed out and receives the new access at next sign-in."
          submitLabel="Apply"
          schema={assignRoleSchema}
          fields={assignment.fields}
          defaults={{
            role: editing.user.assignment.role,
            organizationId: editing.user.assignment.organization?.id ?? null,
            facilityId: editing.user.assignment.facility?.id ?? null,
            branchId: editing.user.assignment.branch?.id ?? null,
            version: editing.user.version,
          }}
          onSubmit={(body) =>
            save('PUT', `/users/${editing.user.id}/role`, body, roleMessage('Role updated.'))
          }
          onClose={close}
        />
      )}
      {editing?.kind === 'roles' && (
        <ManageRolesDialog userId={editing.user.id} fields={assignment.fields} onClose={close} />
      )}
      {editing?.kind === 'manage' && (
        <ManageUserDialog
          user={editing.user}
          onEdit={(kind) => setEditing({ kind, user: editing.user })}
          onClose={close}
        />
      )}
      {created && (
        <Dialog open onOpenChange={(open) => !open && setCreated(null)}>
          <DialogContent
            title="Temporary password"
            description={`Give this to ${created.user.firstName} securely. It is shown only once.`}
          >
            <div className="grid gap-4">
              <Alert>
                <code data-testid="temporary-password" className="text-base break-all">
                  {created.temporaryPassword}
                </code>
              </Alert>
              <Button onClick={() => setCreated(null)}>Done</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
