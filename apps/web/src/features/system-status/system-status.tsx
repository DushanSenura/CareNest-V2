'use client';

import type { DependencyName } from '@carenest/types';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Skeleton,
} from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { CircleCheck, CircleX, Database, HardDrive, RefreshCw, Zap } from 'lucide-react';
import { api } from '@/lib/api';
import { getReadiness } from './get-readiness';

const SERVICES: { name: DependencyName; label: string; icon: typeof Database }[] = [
  { name: 'database', label: 'Database', icon: Database },
  { name: 'cache', label: 'Cache and job queue', icon: Zap },
  { name: 'storage', label: 'Private file storage', icon: HardDrive },
];

export function SystemStatus() {
  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: ['system', 'readiness'],
    queryFn: ({ signal }) => getReadiness(api, signal),
    refetchInterval: 30_000,
    retry: false,
  });

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div className="grid gap-1">
          <CardTitle>System status</CardTitle>
          <CardDescription role="status">
            {isPending
              ? 'Checking services…'
              : error
                ? 'Status is unavailable.'
                : data.status === 'ready'
                  ? 'All services are operational.'
                  : 'Some services are unavailable.'}
          </CardDescription>
        </div>
        <Button variant="secondary" size="sm" onClick={() => refetch()} loading={isFetching}>
          {!isFetching && <RefreshCw aria-hidden />}
          Check again
        </Button>
      </CardHeader>
      <CardContent>
        {isPending ? (
          <div className="grid gap-3">
            {SERVICES.map(({ name }) => (
              <Skeleton key={name} className="h-12" />
            ))}
          </div>
        ) : error ? (
          // A failed refresh replaces earlier results so stale status is never shown as current.
          <ErrorState title="Cannot reach the CareNest server" description={error.message} />
        ) : (
          <ul className="divide-y">
            {SERVICES.map(({ name, label, icon: Icon }) => {
              const up = data.dependencies[name] === 'up';
              return (
                <li key={name} className="flex items-center justify-between gap-3 py-3">
                  <span className="flex items-center gap-3 text-sm font-medium">
                    <Icon aria-hidden className="size-5 text-muted-foreground" />
                    {label}
                  </span>
                  <Badge tone={up ? 'success' : 'danger'}>
                    {up ? <CircleCheck aria-hidden /> : <CircleX aria-hidden />}
                    {up ? 'Operational' : 'Unavailable'}
                  </Badge>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
