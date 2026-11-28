'use client';

import type { BatchEntry, MedicationEntry, Named, StockLevelEntry } from '@carenest/types';
import { Badge, Button, EmptyState } from '@carenest/ui';
import {
  adjustStockSchema,
  disposeStockSchema,
  receiveStockSchema,
  reorderLevelSchema,
  transferStockSchema,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { z } from 'zod';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { amount, useOnce } from '@/features/medication/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, Panel } from '@/features/platform/section';
import { FilterSelect, formatDay, usePlaces } from '@/features/residents/shared';
import { api, getData } from '@/lib/api';

/** Forms keep text; the shared schema checks it and turns it into quantities. */
function textForm<Shape extends z.ZodRawShape>(shape: Shape, schema: z.ZodType, extra = {}) {
  return z.object(shape).superRefine((values, context) => {
    const result = schema.safeParse({ ...(values as object), ...extra });
    for (const issue of result.error?.issues ?? []) {
      context.addIssue({ code: 'custom', path: issue.path, message: issue.message });
    }
  });
}
const text = z.string().trim();
const pick = z.string({ error: 'Choose one' }).min(1, 'Choose one');

function ReceiveDialog({ onClose }: { onClose: () => void }) {
  const once = useOnce();
  const places = usePlaces();
  const medicines = useQuery({
    queryKey: ['medication/catalogue', 'options'],
    queryFn: async ({ signal }) =>
      (
        await api.request<MedicationEntry[]>('/medication/catalogue?active=true&pageSize=100', {
          signal,
        })
      ).data,
  });
  if (!places.data || !medicines.data) return null;
  const facilities = places.data;
  return (
    <EntityDialog
      title="Receive stock"
      submitLabel="Record receipt"
      schema={textForm(
        {
          facilityId: pick,
          medicationId: pick,
          batchNumber: text,
          expiresOn: text,
          quantity: text,
          supplier: text,
          note: text,
        },
        receiveStockSchema,
      )}
      fields={[
        {
          name: 'facilityId',
          label: 'Facility',
          type: 'select',
          placeholder: 'Choose a facility',
          options: facilities.map((f) => ({ value: f.id, label: f.name })),
        },
        {
          name: 'medicationId',
          label: 'Medicine',
          type: 'select',
          placeholder: 'Choose a medicine',
          options: medicines.data.map((m) => ({
            value: m.id,
            label: `${m.name} ${m.strength} (per ${m.unit})`,
          })),
        },
        { name: 'batchNumber', label: 'Batch number' },
        { name: 'expiresOn', label: 'Expiry date', type: 'date' },
        { name: 'quantity', label: 'Quantity received' },
        { name: 'supplier', label: 'Supplier' },
        { name: 'note', label: 'Note', type: 'textarea' },
      ]}
      defaults={{
        facilityId: facilities.length === 1 ? facilities[0]!.id : null,
        medicationId: null,
        batchNumber: '',
        expiresOn: '',
        quantity: '',
        supplier: '',
        note: '',
      }}
      onSubmit={(body) => once('/medication/batches', body, 'Stock received.')}
      onClose={onClose}
    />
  );
}

type BatchAction = 'adjust' | 'dispose' | 'transfer';

function BatchDialog({
  batch,
  action,
  onClose,
}: {
  batch: BatchEntry;
  action: BatchAction;
  onClose: () => void;
}) {
  const once = useOnce();
  const destinations = useQuery({
    queryKey: ['medication', 'destinations'],
    enabled: action === 'transfer',
    queryFn: ({ signal }) => getData<Named[]>('/medication/destinations', signal),
  });
  const description = `${batch.medication.label}, batch ${batch.batchNumber}: ${amount(batch.quantity, batch.medication.unit)} recorded.`;
  const base = `/medication/batches/${batch.id}`;
  if (action === 'adjust') {
    const expected = { expectedQuantity: batch.quantity };
    return (
      <EntityDialog
        title="Stock count"
        description={description}
        submitLabel="Save count"
        schema={textForm({ countedQuantity: text, reason: text }, adjustStockSchema, expected)}
        fields={[
          { name: 'countedQuantity', label: 'Quantity counted' },
          { name: 'reason', label: 'Reason for the difference', type: 'textarea' },
        ]}
        defaults={{ countedQuantity: '', reason: '' }}
        onSubmit={(body) =>
          once(`${base}/adjustment`, { ...(body as object), ...expected }, 'Stock adjusted.')
        }
        onClose={onClose}
      />
    );
  }
  if (action === 'dispose') {
    return (
      <EntityDialog
        title="Dispose of stock"
        description={description}
        submitLabel="Record disposal"
        schema={textForm({ quantity: text, reason: text }, disposeStockSchema)}
        fields={[
          { name: 'quantity', label: 'Quantity disposed of' },
          { name: 'reason', label: 'Reason and method', type: 'textarea' },
        ]}
        defaults={{
          quantity: batch.expiry === 'EXPIRED' ? String(batch.quantity) : '',
          reason: '',
        }}
        onSubmit={(body) => once(`${base}/disposal`, body, 'Disposal recorded.')}
        onClose={onClose}
      />
    );
  }
  if (!destinations.data) return null;
  return (
    <EntityDialog
      title="Transfer stock"
      description={`${description} The stock moves immediately.`}
      submitLabel="Transfer"
      schema={textForm({ toFacilityId: pick, quantity: text, reason: text }, transferStockSchema)}
      fields={[
        {
          name: 'toFacilityId',
          label: 'To facility',
          type: 'select',
          placeholder: 'Choose a facility',
          options: destinations.data
            .filter((f) => f.id !== batch.facility.id)
            .map((f) => ({ value: f.id, label: f.name })),
        },
        { name: 'quantity', label: 'Quantity' },
        { name: 'reason', label: 'Reason', type: 'textarea' },
      ]}
      defaults={{ toFacilityId: null, quantity: '', reason: '' }}
      onSubmit={(body) => once(`${base}/transfer`, body, 'Stock transferred.')}
      onClose={onClose}
    />
  );
}

function Levels() {
  const { can } = useUser();
  const save = useSave();
  const [setting, setSetting] = useState<StockLevelEntry | null>(null);
  const levels = useQuery({
    queryKey: ['medication', 'stock'],
    queryFn: ({ signal }) => getData<StockLevelEntry[]>('/medication/stock', signal),
  });
  return (
    <Panel title="Stock levels">
      <Loaded query={levels}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="No medication in stock yet" />
          ) : (
            <ul aria-label="Stock levels" className="divide-y text-sm">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <div className="min-w-0">
                    <p className="font-medium">{item.medication.label}</p>
                    <p className="text-muted-foreground">
                      {item.facility.name} · {amount(item.available, item.medication.unit)}{' '}
                      available
                      {item.expired > 0 && ` · ${item.expired} expired`}
                      {item.reorderLevel !== null && ` · reorder at ${item.reorderLevel}`}
                    </p>
                  </div>
                  <span className="flex items-center gap-2">
                    {item.low && <Badge tone="danger">Low stock</Badge>}
                    {can('medication_stock.manage') && (
                      <Button
                        size="sm"
                        variant="secondary"
                        aria-label={`Reorder level: ${item.medication.label}, ${item.facility.name}`}
                        onClick={() => setSetting(item)}
                      >
                        Reorder level
                      </Button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {setting && (
        <EntityDialog
          title="Reorder level"
          description={`${setting.medication.label} at ${setting.facility.name}. Shown as low at or below this quantity.`}
          submitLabel="Save level"
          schema={textForm({ reorderLevel: text }, reorderLevelSchema, {
            facilityId: setting.facility.id,
            medicationId: setting.medication.id,
          })}
          fields={[{ name: 'reorderLevel', label: 'Reorder level' }]}
          defaults={{ reorderLevel: String(setting.reorderLevel ?? '') }}
          onSubmit={(body) =>
            save(
              'PUT',
              '/medication/stock/reorder-level',
              {
                ...(body as object),
                facilityId: setting.facility.id,
                medicationId: setting.medication.id,
              },
              'Reorder level saved.',
            )
          }
          onClose={() => setSetting(null)}
        />
      )}
    </Panel>
  );
}

function Stock() {
  const { can } = useUser();
  const [expiry, setExpiry] = useState(useSearchParams().get('expiry') ?? '');
  const [dialog, setDialog] = useState<
    'receive' | { batch: BatchEntry; action: BatchAction } | null
  >(null);
  const manages = can('medication_stock.manage');
  return (
    <div className="grid gap-6">
      <ResourceList<BatchEntry>
        title="Medication stock"
        path="medication/batches"
        searchLabel="Search by medicine or batch number"
        filters={{ expiry }}
        filterControls={
          <FilterSelect
            label="Expiry"
            value={expiry}
            onChange={setExpiry}
            all="All batches"
            options={[
              { value: 'expiring', label: 'Expiring within 30 days' },
              { value: 'expired', label: 'Expired, still in stock' },
            ]}
          />
        }
        create={
          manages ? { label: 'Receive stock', onClick: () => setDialog('receive') } : undefined
        }
        renderItem={(batch) => {
          const label = `${batch.medication.label}, batch ${batch.batchNumber}, ${batch.facility.name}`;
          const button = (name: string, action: BatchAction) => (
            <Button
              size="sm"
              variant="secondary"
              aria-label={`${name}: ${label}`}
              onClick={() => setDialog({ batch, action })}
            >
              {name}
            </Button>
          );
          return (
            <article className="grid w-full gap-1.5 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-medium">
                  {batch.medication.label} · batch {batch.batchNumber}
                </h2>
                {batch.expiry !== 'OK' && <State value={batch.expiry} />}
              </div>
              <p className="text-muted-foreground">
                {batch.facility.name} · {amount(batch.quantity, batch.medication.unit)} · expires{' '}
                {formatDay(batch.expiresOn)}
                {batch.supplier && ` · ${batch.supplier}`}
              </p>
              {manages && batch.quantity >= 0 && (
                <div className="flex flex-wrap gap-2">
                  {button('Stock count', 'adjust')}
                  {batch.quantity > 0 && button('Dispose', 'dispose')}
                  {batch.quantity > 0 &&
                    batch.expiry !== 'EXPIRED' &&
                    button('Transfer', 'transfer')}
                </div>
              )}
            </article>
          );
        }}
      />
      <Levels />
      {dialog === 'receive' && <ReceiveDialog onClose={() => setDialog(null)} />}
      {dialog && dialog !== 'receive' && (
        <BatchDialog {...dialog} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

export default function MedicationStockPage() {
  return (
    <RequireAccess anyOf={['medication_stock.read']}>
      <Suspense>
        <Stock />
      </Suspense>
    </RequireAccess>
  );
}
