'use client';

import { Button } from '@carenest/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { ServiceStatusRow } from '@/components/dashboard/system-health-card';
import { RequireAccess } from '@/features/auth/require-access';
import { usePlatformHealth } from '@/features/platform/queries';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { errorMessage, send } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

const megabytes = (bytes: number) => `${(bytes / 1_048_576).toFixed(1)} MB`;

function duration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours ? `${hours} h ${minutes} min` : `${minutes} min`;
}

function Health() {
  const queryClient = useQueryClient();
  const health = usePlatformHealth();
  const retry = useMutation({
    mutationFn: (job: { queue: string; id: string }) =>
      send('POST', `/platform/jobs/${job.queue}/${encodeURIComponent(job.id)}/retry`),
    onSuccess: () => {
      toast.success('The job was queued again.');
      return queryClient.invalidateQueries({ queryKey: ['platform'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageTitle title="System health" description="Refreshes every 30 seconds." />
        <Button variant="secondary" onClick={() => health.refetch()} loading={health.isFetching}>
          {!health.isFetching && <RefreshCw aria-hidden />}
          Check again
        </Button>
      </div>
      <Loaded query={health}>
        {(data) => (
          <>
            <Panel title="Services">
              <ul className="@container divide-y" aria-label="Services">
                {data.services.map((service) => (
                  <ServiceStatusRow key={service.name} {...service} />
                ))}
              </ul>
              <p className="mt-2 text-sm text-muted-foreground">
                Version {data.version} · API running for {duration(data.uptimeSeconds)}
                {data.databaseBytes !== null && ` · database ${megabytes(data.databaseBytes)}`} ·
                checked {formatDateTime(data.checkedAt)}
              </p>
            </Panel>
            <Panel title="Background jobs">
              <ul className="grid gap-3 sm:grid-cols-2" aria-label="Queues">
                {data.queues.map((queue) => (
                  <li key={queue.name} className="rounded-lg border p-3 text-sm">
                    <p className="font-medium">{humanise(queue.name)} queue</p>
                    <p className="text-muted-foreground">
                      {queue.waiting} waiting · {queue.active} running · {queue.delayed} delayed ·{' '}
                      {queue.failed} failed
                    </p>
                  </li>
                ))}
              </ul>
              {data.failedJobs.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">No failed jobs.</p>
              ) : (
                <ul className="mt-3 divide-y" aria-label="Failed jobs">
                  {data.failedJobs.map((job) => (
                    <li
                      key={`${job.queue}:${job.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                    >
                      <span>
                        {humanise(job.name)} · {job.attempts} attempts
                        {job.failedAt && ` · ${formatDateTime(job.failedAt)}`}
                      </span>
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Retry ${job.name} job ${job.id}`}
                        loading={retry.isPending && retry.variables?.id === job.id}
                        onClick={() => retry.mutate(job)}
                      >
                        Retry
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <p className="text-sm text-muted-foreground">
              Backups and infrastructure usage monitoring are not set up yet.
            </p>
          </>
        )}
      </Loaded>
    </div>
  );
}

export default function SystemHealthPage() {
  return (
    <RequireAccess anyOf={['platform.monitor']}>
      <Health />
    </RequireAccess>
  );
}
