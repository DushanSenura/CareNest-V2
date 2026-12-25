'use client';

import type { UserSummary } from '@carenest/types';
import { Alert, Badge, Button, Dialog, DialogContent, Skeleton } from '@carenest/ui';
import { assignRoleSchema } from '@carenest/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { roleLabel } from '@/features/navigation/config';
import { placeOf } from '@/features/navigation/context-dialog';
import { roleMessage, useSave } from '@/features/organizations/shared';
import { errorMessage, getData } from '@/lib/api';

/** Adds and removes the roles of one account. The person switches between them after sign-in. */
export function ManageRolesDialog({
  userId,
  fields,
  onClose,
}: {
  userId: string;
  fields: FieldConfig[];
  onClose: () => void;
}) {
  const save = useSave();
  const [adding, setAdding] = useState(false);
  // Read fresh: the version changes with every role change.
  const user = useQuery({
    queryKey: ['users', userId],
    queryFn: ({ signal }) => getData<UserSummary>(`/users/${userId}`, signal),
  });
  const remove = useMutation({
    mutationFn: (assignmentId: string) =>
      save(
        'DELETE',
        `/users/${userId}/roles/${assignmentId}?version=${user.data!.version}`,
        undefined,
        'Role removed.',
      ),
  });

  if (adding && user.data) {
    return (
      <EntityDialog
        title="Add a role"
        submitLabel="Add role"
        schema={assignRoleSchema}
        fields={fields}
        defaults={{
          role: null,
          organizationId: user.data.assignment.organization?.id ?? null,
          facilityId: user.data.assignment.facility?.id ?? null,
          branchId: user.data.assignment.branch?.id ?? null,
          version: user.data.version,
        }}
        onSubmit={(body) =>
          save('POST', `/users/${userId}/roles`, body, roleMessage('Role added.'))
        }
        onClose={() => setAdding(false)}
      />
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title="Roles"
        description="Removing a role signs the person out. Every account keeps at least one."
      >
        {user.isPending ? (
          <Skeleton className="h-24" />
        ) : user.error ? (
          <Alert tone="danger">{errorMessage(user.error)}</Alert>
        ) : (
          <div className="grid gap-3">
            {remove.error && <Alert tone="danger">{errorMessage(remove.error)}</Alert>}
            <ul className="grid gap-2" aria-label="Assigned roles">
              {user.data.assignments.map((assignment) => (
                <li
                  key={assignment.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
                >
                  <div>
                    <p className="font-medium">{roleLabel(assignment.role)}</p>
                    <p className="text-muted-foreground">{placeOf(assignment)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {assignment.primary && <Badge>Primary</Badge>}
                    {user.data.assignments.length > 1 && (
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Remove ${roleLabel(assignment.role)}`}
                        loading={remove.isPending && remove.variables === assignment.id}
                        onClick={() => remove.mutate(assignment.id)}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <Button className="justify-self-start" onClick={() => setAdding(true)}>
              Add a role
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
