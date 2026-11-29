'use client';

import type { ContextOptions, RoleAssignment } from '@carenest/types';
import { Alert, Badge, Button, Dialog, DialogContent, SelectField } from '@carenest/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useSwitchContext, useUser } from '@/features/auth/session';
import { errorMessage, getData } from '@/lib/api';
import { roleLabel, TEST_ROLES } from './config';

export const placeOf = (assignment: RoleAssignment) =>
  [
    assignment.facility?.name ?? assignment.organization?.name ?? 'Platform',
    assignment.branch?.name,
  ]
    .filter(Boolean)
    .join(' · ');

/** Switches between the user's own roles, and narrows the current one to a facility or branch. */
export function ContextDialog({ onClose }: { onClose: () => void }) {
  const { user, href } = useUser();
  const switchContext = useSwitchContext();
  const [facilityId, setFacilityId] = useState(user.context.facility?.id ?? '');
  const [branchId, setBranchId] = useState(user.context.branch?.id ?? '');
  const options = useQuery({
    queryKey: ['auth', 'context-options', user.assignment.id],
    queryFn: ({ signal }) => getData<ContextOptions>('/auth/context/options', signal),
  });
  const change = useMutation({ mutationFn: switchContext, onSuccess: onClose });

  const facilities = options.data?.facilities ?? [];
  const branches = facilities.find((facility) => facility.id === facilityId)?.branches ?? [];
  const canNarrow = !user.assignment.branch && facilities.length > 0;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title="Role and location"
        description="What you see and can do follows the role you are using."
      >
        <div className="grid gap-5">
          {change.error && <Alert tone="danger">{errorMessage(change.error)}</Alert>}
          {user.roleTesting && user.assignment.role === 'SUPER_ADMIN' && (
            <Link
              href={href(TEST_ROLES.segment)}
              onClick={onClose}
              className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-dashed border-primary text-sm font-medium text-primary hover:bg-primary/10"
            >
              <Plus aria-hidden className="size-4" />
              Add roles and locations
            </Link>
          )}
          <ul className="grid max-h-[50dvh] gap-2 overflow-y-auto" aria-label="Your roles">
            {user.assignments.map((assignment) => {
              const active = assignment.id === user.assignment.id;
              return (
                <li
                  key={assignment.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                >
                  <div className="text-sm">
                    <p className="font-medium">{roleLabel(assignment.role)}</p>
                    <p className="text-muted-foreground">{placeOf(assignment)}</p>
                  </div>
                  {active ? (
                    <Badge tone="success">
                      <Check aria-hidden />
                      In use
                    </Badge>
                  ) : assignment.available ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Switch to ${roleLabel(assignment.role)}, ${placeOf(assignment)}`}
                      loading={change.isPending && change.variables?.assignmentId === assignment.id}
                      onClick={() => change.mutate({ assignmentId: assignment.id })}
                    >
                      Switch
                    </Button>
                  ) : (
                    <Badge tone="warning">Unavailable</Badge>
                  )}
                </li>
              );
            })}
          </ul>
          {canNarrow && (
            <form
              className="grid gap-3 border-t pt-4"
              onSubmit={(event) => {
                event.preventDefault();
                change.mutate({
                  assignmentId: user.assignment.id,
                  facilityId: facilityId || null,
                  branchId: branchId || null,
                });
              }}
            >
              <SelectField
                label="View facility"
                value={facilityId}
                onChange={(event) => {
                  setFacilityId(event.target.value);
                  setBranchId('');
                }}
              >
                <option value="">Everything this role covers</option>
                {facilities.map((facility) => (
                  <option key={facility.id} value={facility.id}>
                    {facility.name}
                  </option>
                ))}
              </SelectField>
              {facilityId && (
                <SelectField
                  label="View branch"
                  value={branchId}
                  onChange={(event) => setBranchId(event.target.value)}
                >
                  <option value="">All branches</option>
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </SelectField>
              )}
              <Button type="submit" className="justify-self-start" loading={change.isPending}>
                Apply
              </Button>
            </form>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
