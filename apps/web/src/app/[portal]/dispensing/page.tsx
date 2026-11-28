'use client';

import type { DispenseRequestEntry, DispensingEntry } from '@carenest/types';
import { Button } from '@carenest/ui';
import {
  cancelRequestSchema,
  DISPENSE_REQUEST_STATUSES,
  returnMedicationSchema,
} from '@carenest/validation';
import Link from 'next/link';
import { useState } from 'react';
import { z } from 'zod';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { ResidentLink, State } from '@/features/clinical/shared';
import { DispenseDialog } from '@/features/medication/dispense-dialogs';
import { amount, useOnce } from '@/features/medication/shared';
import { useSave } from '@/features/organizations/shared';
import { choices, FilterSelect, formatDay } from '@/features/residents/shared';
import { formatDateTime } from '@/lib/format';

/** The form keeps text; the shared schema turns it into a quantity. */
const returnForm = z
  .object({ quantity: z.string().trim(), restock: z.boolean(), reason: z.string() })
  .superRefine((values, context) => {
    for (const issue of returnMedicationSchema.safeParse(values).error?.issues ?? []) {
      context.addIssue({ code: 'custom', path: issue.path, message: issue.message });
    }
  });

function ReturnDialog({ item, onClose }: { item: DispensingEntry; onClose: () => void }) {
  const once = useOnce();
  return (
    <EntityDialog
      title="Record a return"
      description={`${item.medication.label} from ${item.resident.name}, batch ${item.batchNumber}`}
      submitLabel="Save return"
      schema={returnForm}
      fields={[
        { name: 'quantity', label: `Quantity returned (${item.medication.unit})` },
        {
          name: 'restock',
          label: 'What happens to it?',
          type: 'boolean',
          options: [
            { value: 'false', label: 'Destroyed' },
            { value: 'true', label: 'Put back into stock' },
          ],
        },
        { name: 'reason', label: 'Reason', type: 'textarea' },
      ]}
      defaults={{ quantity: '', restock: false, reason: '' }}
      onSubmit={(body) =>
        once(`/medication/dispensings/${item.id}/returns`, body, 'Return recorded.')
      }
      onClose={onClose}
    />
  );
}

function Dispensing() {
  const { can, href } = useUser();
  const save = useSave();
  const [status, setStatus] = useState('OPEN');
  const [dialog, setDialog] = useState<
    | { kind: 'dispense' | 'cancel'; request: DispenseRequestEntry }
    | { kind: 'return'; item: DispensingEntry }
    | null
  >(null);
  const close = () => setDialog(null);
  const pharmacy = can('medications.dispense');
  const link = (id: string, label: string) => (
    <Link
      href={`${href('prescriptions')}/${id}`}
      className="inline-flex min-h-11 items-center font-medium text-primary underline"
    >
      {label}
    </Link>
  );
  return (
    <div className="grid gap-6">
      <ResourceList<DispenseRequestEntry>
        title="Dispensing requests"
        path="medication/requests"
        searchLabel="Search requests by medicine or resident"
        filters={{ status }}
        filterControls={
          <FilterSelect
            label="Request status"
            value={status}
            onChange={setStatus}
            all="Any status"
            options={choices(DISPENSE_REQUEST_STATUSES)}
          />
        }
        renderItem={(item) => (
          <article className="grid w-full gap-1.5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {link(item.prescriptionId, item.medication.label)}
              <State value={item.status} />
            </div>
            <p>
              <ResidentLink resident={item.resident} /> ·{' '}
              {amount(item.quantity, item.medication.unit)}
            </p>
            <p className="text-muted-foreground">
              {item.requestedBy} · {formatDateTime(item.requestedAt)}
              {item.note && ` · ${item.note}`}
              {item.closeReason && ` · ${item.closeReason}`}
            </p>
            {item.status === 'OPEN' && (
              <div className="flex flex-wrap gap-2">
                {pharmacy && (
                  <Button
                    size="sm"
                    aria-label={`Dispense: ${item.medication.label} for ${item.resident.name}`}
                    onClick={() => setDialog({ kind: 'dispense', request: item })}
                  >
                    Dispense
                  </Button>
                )}
                {(pharmacy || can('medications.administer')) && (
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={`Cancel request: ${item.medication.label} for ${item.resident.name}`}
                    onClick={() => setDialog({ kind: 'cancel', request: item })}
                  >
                    Cancel request
                  </Button>
                )}
              </div>
            )}
          </article>
        )}
      />
      <ResourceList<DispensingEntry>
        title="Dispensing history"
        headingLevel="h2"
        path="medication/dispensings"
        searchLabel="Search history by medicine or resident"
        renderItem={(item) => (
          <article className="grid w-full gap-1.5 text-sm">
            <p>
              {link(item.prescriptionId, item.medication.label)} ·{' '}
              <ResidentLink resident={item.resident} />
            </p>
            <p>
              {amount(item.quantity, item.medication.unit)} · batch {item.batchNumber}, expires{' '}
              {formatDay(item.expiresOn)}
            </p>
            <p className="text-muted-foreground">
              {item.dispensedBy} · {formatDateTime(item.dispensedAt)}
              {item.note && ` · ${item.note}`}
            </p>
            {item.returns.map((returned) => (
              <p key={returned.id}>
                Returned {returned.quantity}, {returned.restocked ? 'restocked' : 'destroyed'}:{' '}
                {returned.reason} · {returned.by}
              </p>
            ))}
            {pharmacy && item.returned < item.quantity && (
              <Button
                size="sm"
                variant="secondary"
                className="justify-self-start"
                aria-label={`Record return: ${item.medication.label} from ${item.resident.name}, batch ${item.batchNumber}`}
                onClick={() => setDialog({ kind: 'return', item })}
              >
                Record return
              </Button>
            )}
          </article>
        )}
      />
      {dialog?.kind === 'dispense' && (
        <DispenseDialog
          target={{
            prescriptionId: dialog.request.prescriptionId,
            medication: dialog.request.medication,
            residentName: dialog.request.resident.name,
          }}
          requestId={dialog.request.id}
          requested={dialog.request.quantity}
          onClose={close}
        />
      )}
      {dialog?.kind === 'cancel' && (
        <EntityDialog
          title="Cancel request"
          submitLabel="Cancel the request"
          schema={cancelRequestSchema}
          fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
          defaults={{ reason: '' }}
          onSubmit={(body) =>
            save(
              'POST',
              `/medication/requests/${dialog.request.id}/cancellation`,
              body,
              'Request cancelled.',
            )
          }
          onClose={close}
        />
      )}
      {dialog?.kind === 'return' && <ReturnDialog item={dialog.item} onClose={close} />}
    </div>
  );
}

export default function DispensingPage() {
  return (
    <RequireAccess anyOf={['medications.read']}>
      <Dispensing />
    </RequireAccess>
  );
}
