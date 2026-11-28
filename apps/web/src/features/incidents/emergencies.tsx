'use client';

import type { EmergencySummary } from '@carenest/types';
import { Alert, Badge, Button } from '@carenest/ui';
import { EMERGENCY_CATEGORIES, raiseEmergencySchema } from '@carenest/validation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Siren } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useUser } from '@/features/auth/session';
import { choices } from '@/features/residents/shared';
import { getData, send } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';
import { useSafetyFields } from './shared';

export const NOT_DISPATCH =
  'Alerts are seen only by signed-in CareNest users and do not contact an ambulance or any outside service. In an emergency, call your local emergency number.';

export function RaiseAlertDialog({
  residentId,
  onClose,
}: {
  residentId?: string;
  onClose: () => void;
}) {
  const { href } = useUser();
  const router = useRouter();
  const queryClient = useQueryClient();
  const place = useSafetyFields(residentId);
  if (!place.ready) return null;
  return (
    <EntityDialog
      title="Raise emergency alert"
      description={NOT_DISPATCH}
      submitLabel="Raise alert now"
      schema={raiseEmergencySchema}
      fields={[
        {
          name: 'category',
          label: 'What kind of emergency?',
          type: 'select',
          options: choices(EMERGENCY_CATEGORIES),
        },
        { name: 'location', label: 'Where?' },
        ...place.fields,
        { name: 'details', label: 'Details', type: 'textarea' },
      ]}
      defaults={{ category: 'MEDICAL', location: '', ...place.defaults, details: '' }}
      onSubmit={async (body) => {
        const created = await send<{ id: string }>('POST', '/emergencies', body);
        toast.success('Alert raised. Call for help as well.');
        await queryClient.invalidateQueries({
          predicate: ({ queryKey }) => String(queryKey[0]).startsWith('emergencies'),
        });
        router.push(`${href('emergencies')}/${created.id}`);
      }}
      onClose={onClose}
    />
  );
}

export const alertTitle = (alert: EmergencySummary) =>
  `${humanise(alert.category)} at ${alert.location}`;

/** Open alerts, shown at the top of every page. It refreshes while CareNest is open. */
export function EmergencyBanner() {
  const { can, href } = useUser();
  const alerts = useQuery({
    queryKey: ['emergencies', 'active'],
    enabled: can('emergencies.raise'),
    queryFn: ({ signal }) => getData<EmergencySummary[]>('/emergencies/active', signal),
    refetchInterval: 20_000,
    refetchIntervalInBackground: true,
  });
  const open = alerts.data ?? [];
  if (open.length === 0) return null;
  return (
    <section aria-label="Open emergency alerts" aria-live="polite" className="mb-4">
      <Alert tone="danger">
        <div className="grid gap-2">
          {open.slice(0, 3).map((alert) => (
            <div key={alert.id} className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-start gap-2 font-medium">
                <Siren aria-hidden className="mt-0.5 size-4 shrink-0" />
                <span>
                  {alertTitle(alert)}
                  {alert.resident && ` · ${alert.resident.name}`}
                  <span className="font-normal">
                    {' '}
                    · {alert.facility.name} · {formatDateTime(alert.raisedAt)}
                  </span>{' '}
                  {alert.status === 'ACTIVE' && <Badge tone="danger">Not acknowledged</Badge>}
                  {alert.level > 1 && <Badge tone="danger">Escalated</Badge>}
                </span>
              </p>
              <Button asChild size="sm" variant="secondary">
                <Link href={`${href('emergencies')}/${alert.id}`}>
                  Open<span className="sr-only"> alert: {alertTitle(alert)}</span>
                </Link>
              </Button>
            </div>
          ))}
          {open.length > 3 && (
            <Link href={href('emergencies')} className="font-medium underline">
              All {open.length} open alerts
            </Link>
          )}
        </div>
      </Alert>
    </section>
  );
}
