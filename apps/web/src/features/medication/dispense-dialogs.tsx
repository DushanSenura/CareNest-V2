'use client';

import type { BatchEntry } from '@carenest/types';
import { dispenseRequestSchema, dispenseSchema } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { useSave } from '@/features/organizations/shared';
import { formatDay } from '@/features/residents/shared';
import { api } from '@/lib/api';
import { useOnce } from './shared';

interface Target {
  prescriptionId: string;
  medication: { id: string; label: string; unit: string };
  residentName: string;
}

/** The form keeps text; the shared schema turns it into a quantity. */
function textSchema(schema: z.ZodType, extra: object) {
  return z
    .object({
      quantity: z.string().trim(),
      note: z.string(),
      batchId: z.string().nullable().optional(),
    })
    .superRefine((values, context) => {
      const result = schema.safeParse({ ...values, ...extra });
      for (const issue of result.error?.issues ?? []) {
        context.addIssue({
          code: 'custom',
          path: issue.path,
          message: issue.path[0] === 'batchId' ? 'Choose a batch' : issue.message,
        });
      }
    });
}

export function RequestSupplyDialog({ target, onClose }: { target: Target; onClose: () => void }) {
  const save = useSave();
  const { prescriptionId } = target;
  return (
    <EntityDialog
      title="Request supply"
      description={`${target.medication.label} for ${target.residentName}`}
      submitLabel="Send request"
      schema={textSchema(dispenseRequestSchema, { prescriptionId })}
      fields={[
        { name: 'quantity', label: `Quantity (${target.medication.unit})` },
        { name: 'note', label: 'Note', type: 'textarea' },
      ]}
      defaults={{ quantity: '', note: '' }}
      onSubmit={(values) =>
        save(
          'POST',
          '/medication/requests',
          { ...(values as object), prescriptionId },
          'Request sent to pharmacy.',
        )
      }
      onClose={onClose}
    />
  );
}

export function DispenseDialog({
  target,
  requestId,
  requested,
  onClose,
}: {
  target: Target;
  requestId?: string;
  requested?: number;
  onClose: () => void;
}) {
  const once = useOnce();
  const { prescriptionId, medication } = target;
  const batches = useQuery({
    queryKey: ['medication/batches', 'dispense', medication.id],
    queryFn: async ({ signal }) =>
      (
        await api.request<BatchEntry[]>(
          `/medication/batches?medicationId=${medication.id}&inStock=true&pageSize=100`,
          { signal },
        )
      ).data,
  });
  if (!batches.data) return null;
  const usable = batches.data.filter((batch) => batch.expiry !== 'EXPIRED');
  return (
    <EntityDialog
      title="Dispense"
      description={`${medication.label} for ${target.residentName}. Check the label against the prescription.`}
      submitLabel="Dispense"
      schema={textSchema(dispenseSchema, { prescriptionId })}
      fields={[
        {
          name: 'batchId',
          label: 'Batch',
          type: 'select',
          placeholder: usable.length ? 'Choose a batch' : 'No unexpired stock',
          hint: 'Listed with the first to expire first.',
          options: usable.map((batch) => ({
            value: batch.id,
            label: `${batch.batchNumber} · ${batch.quantity} left · expires ${formatDay(batch.expiresOn)} · ${batch.facility.name}`,
          })),
        },
        { name: 'quantity', label: `Quantity (${medication.unit})` },
        { name: 'note', label: 'Note', type: 'textarea' },
      ]}
      defaults={{ batchId: null, quantity: String(requested ?? ''), note: '' }}
      onSubmit={(values) =>
        once(
          '/medication/dispensings',
          { ...(values as object), prescriptionId, requestId: requestId ?? null },
          'Medication dispensed.',
        )
      }
      onClose={onClose}
    />
  );
}
