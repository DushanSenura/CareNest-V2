'use client';

import type { LoginHistoryEntry, SessionSummary } from '@carenest/types';
import { Badge, Button, EmptyState, ErrorState, Skeleton } from '@carenest/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useSignOut } from '@/features/auth/session';
import { errorMessage, getData, send } from '@/lib/api';
import { describeDevice, formatDateTime, humanise } from '@/lib/format';

export function SessionsSection() {
  const queryClient = useQueryClient();
  const signOut = useSignOut();
  const sessions = useQuery({
    queryKey: ['auth', 'sessions'],
    queryFn: ({ signal }) => getData<SessionSummary[]>('/auth/sessions', signal),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => send('DELETE', `/auth/sessions/${id}`),
    onSuccess: () => {
      toast.success('Session signed out.');
      return queryClient.invalidateQueries({ queryKey: ['auth', 'sessions'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const everywhere = useMutation({
    mutationFn: () => signOut(true),
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (sessions.isPending) return <Skeleton className="h-24" />;
  if (sessions.error) {
    return (
      <ErrorState
        title="Could not load sessions"
        description={errorMessage(sessions.error)}
        onRetry={() => sessions.refetch()}
      />
    );
  }
  return (
    <div className="grid gap-3">
      <ul className="divide-y">
        {sessions.data.map((session) => (
          <li key={session.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div className="text-sm">
              <p className="font-medium">{describeDevice(session.userAgent)}</p>
              <p className="text-muted-foreground">
                {session.ipAddress ?? 'Unknown address'} · last active{' '}
                {formatDateTime(session.lastActivityAt)}
              </p>
            </div>
            {session.current ? (
              <Badge tone="success">This device</Badge>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                // Distinguishes the buttons for screen reader users.
                aria-label={`Sign out ${describeDevice(session.userAgent)}, last active ${formatDateTime(session.lastActivityAt)}`}
                loading={revoke.isPending && revoke.variables === session.id}
                onClick={() => revoke.mutate(session.id)}
              >
                Sign out
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Button
        variant="danger"
        className="justify-self-start"
        loading={everywhere.isPending}
        onClick={() => everywhere.mutate()}
      >
        Sign out of all devices
      </Button>
    </div>
  );
}

export function HistorySection() {
  const history = useQuery({
    queryKey: ['auth', 'history'],
    queryFn: ({ signal }) => getData<LoginHistoryEntry[]>('/auth/history', signal),
  });
  if (history.isPending) return <Skeleton className="h-24" />;
  if (history.error) {
    return (
      <ErrorState
        title="Could not load history"
        description={errorMessage(history.error)}
        onRetry={() => history.refetch()}
      />
    );
  }
  if (history.data.length === 0) return <EmptyState title="No sign-in activity yet" />;
  return (
    <ul className="max-h-80 divide-y overflow-y-auto" tabIndex={0} aria-label="Sign-in activity">
      {history.data.map((entry) => (
        <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <div className="text-sm">
            <p className="font-medium">{humanise(entry.action)}</p>
            <p className="text-muted-foreground">
              {formatDateTime(entry.occurredAt)} · {entry.ipAddress ?? 'Unknown address'}
            </p>
          </div>
          {entry.outcome !== 'SUCCESS' && <Badge tone="danger">{humanise(entry.outcome)}</Badge>}
        </li>
      ))}
    </ul>
  );
}
