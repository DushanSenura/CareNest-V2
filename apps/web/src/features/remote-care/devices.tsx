'use client';

import type { DeviceDetail, DeviceEntry, DeviceKey, DeviceOptions } from '@carenest/types';
import { Alert, Badge, Button, Dialog, DialogContent, EmptyState } from '@carenest/ui';
import { assignDeviceSchema, registerDeviceSchema } from '@carenest/validation';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useRecords } from '@/components/forms/record-list';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel, PanelLink } from '@/features/platform/section';
import { useOwnFacility } from '@/features/schedule/shared';
import { errorMessage } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

function KeyDialog({ secret, onClose }: { secret: string; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title="Device key" description="Shown only now.">
        <div className="grid gap-4">
          <Alert>
            Put this key into the device or its gateway. It sends readings to
            /api/v1/device-readings with the header “Authorization: Bearer” followed by the key.
          </Alert>
          <p className="rounded-lg border p-3 font-mono text-sm break-all">{secret}</p>
          <div className="flex justify-end">
            <Button onClick={onClose}>Done</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Register({ onKey, onClose }: { onKey: (key: string) => void; onClose: () => void }) {
  const save = useSave();
  const own = useOwnFacility();
  const options = useRecords<DeviceOptions>('devices/options');
  if (!options.data) return null;
  return (
    <EntityDialog
      title="Register a device"
      submitLabel="Register"
      schema={formSchema(
        {
          facilityId: z.string().nullable(),
          name: z.string(),
          model: z.string(),
          serialNumber: z.string(),
        },
        registerDeviceSchema,
      )}
      fields={[
        {
          name: 'facilityId',
          label: 'Facility',
          type: 'select',
          placeholder: 'Choose a facility',
          options: options.data.facilities.map((f) => ({ value: f.id, label: f.name })),
        },
        { name: 'name', label: 'Name used here' },
        { name: 'model', label: 'Make and model' },
        { name: 'serialNumber', label: 'Serial number' },
      ]}
      defaults={{
        facilityId: own ?? options.data.facilities[0]?.id ?? null,
        name: '',
        model: '',
        serialNumber: '',
      }}
      onSubmit={async (values) => {
        const result = (await save('POST', '/devices', values, 'Device registered.')) as DeviceKey;
        onKey(result.key);
      }}
      onClose={onClose}
    />
  );
}

export function Devices() {
  const { can, href } = useUser();
  const [creating, setCreating] = useState(false);
  const [secret, setSecret] = useState('');
  return (
    <div className="grid gap-4">
      <Alert>
        Consumer devices are not medical instruments. Their readings are shown apart from clinical
        observations and must be checked before anyone acts on them.
      </Alert>
      <ResourceList<DeviceEntry>
        title="Health devices"
        path="devices"
        searchLabel="Search by name or serial number"
        create={
          can('devices.manage')
            ? { label: 'Register device', onClick: () => setCreating(true) }
            : undefined
        }
        renderItem={(device) => (
          <>
            <div className="min-w-0 text-sm">
              <Link
                href={`${href('devices')}/${device.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {device.name}
              </Link>
              <p className="text-muted-foreground">
                {device.model} · {device.serialNumber} · {device.facility.name} ·{' '}
                {device.resident ? device.resident.name : 'not assigned'}
              </p>
              <p className="text-muted-foreground">
                {device.lastSeenAt
                  ? `Last heard ${formatDateTime(device.lastSeenAt)}`
                  : 'Never heard from'}
                {device.batteryPercent !== null ? ` · battery ${device.batteryPercent}%` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {device.silent && <Badge tone="warning">Silent for over a day</Badge>}
              {device.resident && !device.consented && (
                <Badge tone="danger">Consent not in force</Badge>
              )}
              <State value={device.status} />
            </div>
          </>
        )}
      />
      {creating && <Register onKey={setSecret} onClose={() => setCreating(false)} />}
      {secret && <KeyDialog secret={secret} onClose={() => setSecret('')} />}
    </div>
  );
}

function Assign({ device, onClose }: { device: DeviceDetail; onClose: () => void }) {
  const save = useSave();
  const options = useRecords<DeviceOptions>('devices/options');
  const toBody = (v: Record<string, unknown>) => ({ ...v, version: device.version });
  if (!options.data) return null;
  return (
    <EntityDialog
      title="Assign the device"
      description="The resident’s consent to health devices must be recorded first."
      submitLabel="Save"
      schema={formSchema({ residentId: z.string().nullable() }, assignDeviceSchema, toBody)}
      fields={[
        {
          name: 'residentId',
          label: 'Worn or used by',
          type: 'select',
          placeholder: 'Nobody',
          options: options.data.residents
            .filter((r) => r.facilityId === device.facility.id)
            .map((r) => ({
              value: r.id,
              label: r.consent ? r.name : `${r.name} (no consent recorded)`,
            })),
        },
      ]}
      defaults={{ residentId: device.resident?.id ?? null }}
      onSubmit={(values) =>
        save(
          'POST',
          `/devices/${device.id}/assignment`,
          toBody(values as Record<string, unknown>),
          'Assignment saved.',
        )
      }
      onClose={onClose}
    />
  );
}

export function Device({ id }: { id: string }) {
  const { can, href } = useUser();
  const save = useSave();
  const device = useRecords<DeviceDetail>(`devices/${id}`);
  const [assigning, setAssigning] = useState(false);
  const [secret, setSecret] = useState('');
  const replace = useMutation({
    mutationFn: (version: number) =>
      save('POST', `/devices/${id}/key`, { version }, 'Key replaced.') as Promise<DeviceKey>,
    onSuccess: (result) => setSecret(result.key),
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <Loaded query={device}>
      {(data) => (
        <div className="grid gap-4">
          <PanelLink href={href('devices')}>All devices</PanelLink>
          <PageTitle
            title={data.name}
            description={`${data.model} · ${data.resident?.name ?? 'not assigned'}`}
          />
          {can('devices.manage') && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setAssigning(true)}>
                Assign
              </Button>
              <Button
                variant="secondary"
                loading={replace.isPending}
                onClick={() => replace.mutate(data.version)}
              >
                Replace key
              </Button>
              <ActionButton
                label={data.status === 'ACTIVE' ? 'Disable' : 'Enable'}
                path={`/devices/${id}/status`}
                body={{
                  status: data.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE',
                  version: data.version,
                }}
                message="Device updated."
              />
            </div>
          )}
          <div className="grid items-start gap-4 lg:grid-cols-[2fr_1fr]">
            <Panel title="Latest readings from the device">
              {data.readings.length === 0 ? (
                <EmptyState title="No readings you can see" />
              ) : (
                <ul aria-label="Device readings" className="divide-y text-sm">
                  {data.readings.map((reading) => (
                    <li
                      key={reading.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <span>
                        {humanise(reading.type)}:{' '}
                        <span className="font-medium tabular-nums">{reading.value}</span>
                        <span className="block text-muted-foreground">
                          {formatDateTime(reading.measuredAt)}
                        </span>
                      </span>
                      <Badge tone={reading.quality === 'PLAUSIBLE' ? 'neutral' : 'warning'}>
                        {humanise(reading.quality)}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title="History">
              <ul aria-label="Device history" className="divide-y text-sm">
                {data.history.map((event, index) => (
                  <li key={index} className="py-2">
                    {event.action}
                    <span className="block text-muted-foreground">
                      {event.by} · {formatDateTime(event.at)}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
          {assigning && <Assign device={data} onClose={() => setAssigning(false)} />}
          {secret && <KeyDialog secret={secret} onClose={() => setSecret('')} />}
        </div>
      )}
    </Loaded>
  );
}
