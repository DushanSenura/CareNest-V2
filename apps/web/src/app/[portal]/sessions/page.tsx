'use client';

import type { ActiveSession } from '@carenest/types';
import { Alert, Badge, Button, Dialog, DialogContent } from '@carenest/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { roleLabel } from '@/features/navigation/config';
import { errorMessage, send } from '@/lib/api';
import { describeDevice, formatDateTime } from '@/lib/format';

function Sessions() {
  const queryClient = useQueryClient();
  const [ending, setEnding] = useState<ActiveSession | null>(null);
  const revoke = useMutation({
    mutationFn: (id: string) => send('POST', `/security/sessions/${id}/revoke`),
    onSuccess: () => {
      toast.success('Session ended.');
      setEnding(null);
      return queryClient.invalidateQueries({ queryKey: ['security/sessions'] });
    },
  });
  return (
    <>
      <ResourceList<ActiveSession>
        title="Active sessions"
        path="security/sessions"
        searchLabel="Search by name or email"
        renderItem={(session) => (
          <>
            <div className="min-w-0 text-sm">
              <p className="font-medium">{session.user.name}</p>
              <p className="break-all text-muted-foreground">{session.user.email}</p>
              <p className="text-muted-foreground">
                {[
                  session.role && roleLabel(session.role),
                  describeDevice(session.userAgent),
                  session.ipAddress,
                  `last active ${formatDateTime(session.lastActivityAt)}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            {session.current ? (
              <Badge tone="success">This session</Badge>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                aria-label={`End session of ${session.user.email}, started ${formatDateTime(session.createdAt)}`}
                onClick={() => {
                  revoke.reset();
                  setEnding(session);
                }}
              >
                End session
              </Button>
            )}
          </>
        )}
      />
      {ending && (
        <Dialog open onOpenChange={(open) => !open && setEnding(null)}>
          <DialogContent title="End this session?" description={ending.user.email}>
            <div className="grid gap-4">
              {revoke.error && <Alert tone="danger">{errorMessage(revoke.error)}</Alert>}
              <p className="text-sm">The person must sign in again on that device.</p>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setEnding(null)}>
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  loading={revoke.isPending}
                  onClick={() => revoke.mutate(ending.id)}
                >
                  End session
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

export default function SessionsPage() {
  return (
    <RequireAccess anyOf={['security.monitor', 'sessions.manage']}>
      <Sessions />
    </RequireAccess>
  );
}
