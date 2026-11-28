'use client';

import type { IntegrationState, IntegrationStatus } from '@carenest/types';
import { Badge, Button, Card } from '@carenest/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { Loaded, PageTitle } from '@/features/platform/section';
import { errorMessage, getData, send } from '@/lib/api';

const STATES: Record<IntegrationState, { label: string; tone: 'success' | 'danger' | 'neutral' }> =
  {
    OPERATIONAL: { label: 'Operational', tone: 'success' },
    UNREACHABLE: { label: 'Unreachable', tone: 'danger' },
    NOT_AVAILABLE: { label: 'Not available', tone: 'neutral' },
  };

function Integrations() {
  const { can } = useUser();
  const list = useQuery({
    queryKey: ['platform', 'integrations'],
    queryFn: ({ signal }) => getData<IntegrationStatus[]>('/platform/integrations', signal),
  });
  const test = useMutation({
    mutationFn: (key: string) =>
      send<{ ok: boolean; message: string }>('POST', `/platform/integrations/${key}/test`),
    onSuccess: (result) => (result.ok ? toast.success : toast.error)(result.message),
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <div className="grid gap-5">
      <PageTitle
        title="Integrations"
        description="External services and their real availability. Credentials are set on the server and are never shown here."
      />
      <Loaded query={list}>
        {(data) => (
          <ul className="grid gap-3 md:grid-cols-2" aria-label="Integrations">
            {data.map((item) => (
              <li key={item.key}>
                <Card className="grid h-full content-start gap-2 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="font-semibold">{item.name}</h2>
                      <p className="text-xs text-muted-foreground">{item.category}</p>
                    </div>
                    <Badge tone={STATES[item.state].tone}>{STATES[item.state].label}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">{item.detail}</p>
                  {item.testable && can('platform_settings.manage') && (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="justify-self-start"
                      aria-label={`Test connection to ${item.name}`}
                      loading={test.isPending && test.variables === item.key}
                      onClick={() => test.mutate(item.key)}
                    >
                      Test connection
                    </Button>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        )}
      </Loaded>
    </div>
  );
}

export default function IntegrationsPage() {
  return (
    <RequireAccess anyOf={['platform.monitor']}>
      <Integrations />
    </RequireAccess>
  );
}
