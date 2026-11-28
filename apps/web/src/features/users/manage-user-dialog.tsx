'use client';

import type { UserSummary } from '@carenest/types';
import { Alert, Button, Dialog, DialogContent } from '@carenest/ui';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useSave } from '@/features/organizations/shared';
import { errorMessage } from '@/lib/api';

interface Action {
  path: string;
  label: string;
  confirmation: string;
  done: string;
  danger?: boolean;
}

function actionsFor(user: UserSummary): Action[] {
  const suspended = user.status === 'SUSPENDED';
  return [
    ...(user.locked
      ? [
          {
            path: 'unlock',
            label: 'Unlock account',
            confirmation: 'Allow sign-in attempts again now?',
            done: 'Account unlocked.',
          },
        ]
      : []),
    ...(suspended
      ? [
          {
            path: 'reactivate',
            label: 'Reactivate account',
            confirmation: 'Restore access for this person?',
            done: 'Account reactivated.',
          },
        ]
      : [
          {
            path: 'send-password-reset',
            label: 'Send password reset',
            confirmation: 'Email a password reset link to this person?',
            done: 'Password reset email requested.',
          },
          {
            path: 'revoke-sessions',
            label: 'Sign out everywhere',
            confirmation: 'End every active session of this person?',
            done: 'Sessions ended.',
          },
          {
            path: 'suspend',
            label: 'Suspend account',
            confirmation: 'This person is signed out immediately and cannot sign in.',
            done: 'Account suspended.',
            danger: true,
          },
        ]),
  ];
}

export function ManageUserDialog({
  user,
  onEdit,
  onClose,
}: {
  user: UserSummary;
  onEdit: (kind: 'details' | 'role' | 'roles') => void;
  onClose: () => void;
}) {
  const save = useSave();
  const [pending, setPending] = useState<Action | null>(null);
  const run = useMutation({
    mutationFn: (action: Action) =>
      save('POST', `/users/${user.id}/${action.path}`, undefined, action.done),
    onSuccess: onClose,
  });
  const name = `${user.firstName} ${user.lastName}`;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={pending ? pending.label : `Manage ${name}`} description={user.email}>
        {pending ? (
          <div className="grid gap-4">
            {run.error && <Alert tone="danger">{errorMessage(run.error)}</Alert>}
            <p className="text-sm">{pending.confirmation}</p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPending(null)}>
                Back
              </Button>
              <Button
                variant={pending.danger ? 'danger' : 'primary'}
                loading={run.isPending}
                onClick={() => run.mutate(pending)}
              >
                Confirm
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-2">
            <Button variant="secondary" onClick={() => onEdit('details')}>
              Edit details
            </Button>
            <Button variant="secondary" onClick={() => onEdit('role')}>
              Change primary role
            </Button>
            <Button variant="secondary" onClick={() => onEdit('roles')}>
              Additional roles
            </Button>
            {actionsFor(user).map((action) => (
              <Button
                key={action.path}
                variant={action.danger ? 'danger' : 'secondary'}
                onClick={() => setPending(action)}
              >
                {action.label}
              </Button>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
