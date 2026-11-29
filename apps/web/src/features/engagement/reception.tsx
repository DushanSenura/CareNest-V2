'use client';

import type { CallEntry, DeliveryEntry } from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import { callSchema, deliverySchema, handOverSchema } from '@carenest/validation';
import { useState } from 'react';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { useSave } from '@/features/organizations/shared';
import { FilterSelect } from '@/features/residents/shared';
import { useOwnFacility } from '@/features/schedule/shared';
import { formatDateTime } from '@/lib/format';
import { useVisitOptions } from './visitors';

function useDesk() {
  const options = useVisitOptions();
  const own = useOwnFacility();
  const facilities = options.data?.facilities ?? [];
  const facilityField: FieldConfig = {
    name: 'facilityId',
    label: 'Facility',
    type: 'select',
    placeholder: 'Choose a facility',
    options: facilities.map((f) => ({ value: f.id, label: f.name })),
  };
  return {
    ready: options.isSuccess,
    residents: options.data?.residents ?? [],
    facilityField,
    facilityId: own ?? (facilities.length === 1 ? facilities[0]!.id : null),
  };
}

const yesNo = [
  { value: 'false', label: 'No' },
  { value: 'true', label: 'Yes' },
];

export function Calls() {
  const save = useSave();
  const desk = useDesk();
  const [open, setOpen] = useState('');
  const [adding, setAdding] = useState(false);
  return (
    <>
      <ResourceList<CallEntry>
        title="Calls and enquiries"
        path="reception/calls"
        searchLabel="Search calls"
        filters={{ open }}
        filterControls={
          <FilterSelect
            label="Follow-up"
            value={open}
            onChange={setOpen}
            all="All calls"
            options={[{ value: 'true', label: 'Waiting for follow-up' }]}
          />
        }
        create={{ label: 'Log a call', onClick: () => setAdding(true) }}
        renderItem={(call) => (
          <div className="flex w-full flex-wrap items-start justify-between gap-2 text-sm">
            <div className="min-w-0">
              <p className="font-medium">
                {call.callerName}: {call.subject}
              </p>
              <p className="text-muted-foreground">
                {call.forName && `For ${call.forName} · `}
                {call.callerPhone && `${call.callerPhone} · `}
                {formatDateTime(call.receivedAt)} · {call.receivedBy}
              </p>
              {call.note && <p>{call.note}</p>}
              {call.followedUp && (
                <p className="text-muted-foreground">Followed up by {call.followedUp.by}</p>
              )}
            </div>
            {call.followUpNeeded && !call.followedUp && (
              <span className="flex flex-wrap items-center gap-2">
                <Badge tone="warning">Follow-up needed</Badge>
                <ActionButton
                  label="Mark followed up"
                  name={call.callerName}
                  path={`/reception/calls/${call.id}/follow-up`}
                  message="Follow-up recorded."
                />
              </span>
            )}
          </div>
        )}
      />
      {adding && desk.ready && (
        <EntityDialog
          title="Log a call"
          submitLabel="Save call"
          schema={formSchema(
            {
              facilityId: z.string().nullable(),
              callerName: z.string(),
              callerPhone: z.string(),
              subject: z.string(),
              forName: z.string(),
              note: z.string(),
              followUpNeeded: z.boolean(),
            },
            callSchema,
          )}
          fields={[
            desk.facilityField,
            { name: 'callerName', label: 'Caller' },
            { name: 'callerPhone', label: 'Phone', type: 'tel' },
            { name: 'subject', label: 'About' },
            { name: 'forName', label: 'Message for' },
            {
              name: 'note',
              label: 'Message',
              type: 'textarea',
              hint: 'Do not record medical details here.',
            },
            { name: 'followUpNeeded', label: 'Follow-up needed', type: 'boolean', options: yesNo },
          ]}
          defaults={{
            facilityId: desk.facilityId,
            callerName: '',
            callerPhone: '',
            subject: '',
            forName: '',
            note: '',
            followUpNeeded: false,
          }}
          onSubmit={(body) => save('POST', '/reception/calls', body, 'Call logged.')}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}

export function Deliveries() {
  const save = useSave();
  const desk = useDesk();
  const [open, setOpen] = useState('');
  const [dialog, setDialog] = useState<'new' | DeliveryEntry | null>(null);
  const close = () => setDialog(null);
  return (
    <>
      <ResourceList<DeliveryEntry>
        title="Deliveries"
        path="reception/deliveries"
        searchLabel="Search deliveries"
        filters={{ open }}
        filterControls={
          <FilterSelect
            label="State"
            value={open}
            onChange={setOpen}
            all="All deliveries"
            options={[{ value: 'true', label: 'Waiting to be handed over' }]}
          />
        }
        create={{ label: 'Record delivery', onClick: () => setDialog('new') }}
        renderItem={(item) => (
          <div className="flex w-full flex-wrap items-start justify-between gap-2 text-sm">
            <div className="min-w-0">
              <p className="font-medium">
                {item.description} for {item.recipient}
              </p>
              <p className="text-muted-foreground">
                {item.carrier && `${item.carrier} · `}
                {formatDateTime(item.receivedAt)} · received by {item.receivedBy} ·{' '}
                {item.facility.name}
              </p>
              {item.handed && (
                <p className="text-muted-foreground">
                  Handed to {item.handed.to} by {item.handed.by}
                </p>
              )}
            </div>
            {item.handed ? (
              <Badge tone="success">Handed over</Badge>
            ) : (
              <Button
                variant="secondary"
                aria-label={`Hand over: ${item.description}`}
                onClick={() => setDialog(item)}
              >
                Hand over
              </Button>
            )}
          </div>
        )}
      />
      {dialog === 'new' && desk.ready && (
        <EntityDialog
          title="Record delivery"
          submitLabel="Save delivery"
          schema={formSchema(
            {
              facilityId: z.string().nullable(),
              residentId: z.string().nullable(),
              recipient: z.string(),
              description: z.string(),
              carrier: z.string(),
            },
            deliverySchema,
          )}
          fields={[
            { ...desk.facilityField, resets: ['residentId'] },
            {
              name: 'residentId',
              label: 'Resident, if it is for one',
              type: 'select',
              placeholder: 'Not for a resident',
              options: (values) =>
                desk.residents
                  .filter((r) => r.facilityId === values.facilityId)
                  .map((r) => ({ value: r.id, label: r.name })),
            },
            { name: 'recipient', label: 'Addressed to' },
            { name: 'description', label: 'What arrived' },
            { name: 'carrier', label: 'Carrier or sender' },
          ]}
          defaults={{
            facilityId: desk.facilityId,
            residentId: null,
            recipient: '',
            description: '',
            carrier: '',
          }}
          onSubmit={(body) => save('POST', '/reception/deliveries', body, 'Delivery recorded.')}
          onClose={close}
        />
      )}
      {dialog && dialog !== 'new' && (
        <EntityDialog
          title="Hand over delivery"
          description={dialog.description}
          submitLabel="Confirm handover"
          schema={handOverSchema}
          fields={[{ name: 'handedTo', label: 'Received by' }]}
          defaults={{ handedTo: dialog.recipient }}
          onSubmit={(body) =>
            save('POST', `/reception/deliveries/${dialog.id}/handover`, body, 'Handed over.')
          }
          onClose={close}
        />
      )}
    </>
  );
}
