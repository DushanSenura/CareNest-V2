'use client';

import type {
  CountEntry,
  InventoryMovementEntry,
  InventoryOptions,
  ItemEntry,
  LocationEntry,
  LotEntry,
} from '@carenest/types';
import { Badge, Button } from '@carenest/ui';
import {
  createItemSchema,
  createLocationSchema,
  ISSUE_KINDS,
  itemReorderSchema,
  LOCATION_KINDS,
  openingStockSchema,
  saveCountSchema,
  startCountSchema,
  stockAdjustmentSchema,
  stockIssueSchema,
  stockTransferSchema,
  updateItemSchema,
  updateLocationSchema,
  kitchenTransferSchema,
} from '@carenest/validation';
import { useState } from 'react';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RecordList, useRecords } from '@/components/forms/record-list';
import { RowsDialog } from '@/components/forms/rows-dialog';
import { Tabs } from '@/components/navigation/tabs';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { PageTitle } from '@/features/platform/section';
import { choices, FilterSelect, formatDay } from '@/features/residents/shared';
import { useOwnFacility } from '@/features/schedule/shared';
import { formatDateTime, humanise } from '@/lib/format';

export const useInventoryOptions = (enabled = true) =>
  useRecords<InventoryOptions>('inventory/options', enabled);

const yesNo = [
  { value: 'false', label: 'No' },
  { value: 'true', label: 'Yes' },
];

const itemShape = {
  sku: z.string(),
  name: z.string(),
  category: z.string(),
  unit: z.string(),
  barcode: z.string(),
  purchaseUnit: z.string(),
  unitsPerPurchase: z.number().nullable(),
  tracksExpiry: z.boolean(),
};

function ItemDialog({ item, onClose }: { item?: ItemEntry; onClose: () => void }) {
  const save = useSave();
  const defaults = {
    sku: item?.sku ?? '',
    name: item?.name ?? '',
    category: item?.category ?? '',
    unit: item?.unit ?? 'piece',
    barcode: item?.barcode ?? '',
    purchaseUnit: item?.purchaseUnit ?? '',
    unitsPerPurchase: item?.unitsPerPurchase ?? 1,
    tracksExpiry: item?.tracksExpiry ?? false,
  };
  return (
    <EntityDialog
      title={item ? 'Edit item' : 'New item'}
      submitLabel="Save item"
      schema={
        item
          ? formSchema({ ...itemShape, active: z.boolean(), version: z.number() }, updateItemSchema)
          : formSchema(itemShape, createItemSchema)
      }
      fields={[
        { name: 'sku', label: 'Stock code (SKU)' },
        { name: 'name', label: 'Name' },
        { name: 'category', label: 'Category' },
        { name: 'unit', label: 'Stock unit', hint: 'What you count, for example piece or litre.' },
        { name: 'barcode', label: 'Barcode or QR value' },
        {
          name: 'purchaseUnit',
          label: 'Ordered as',
          hint: 'For example box. Leave empty if same.',
        },
        { name: 'unitsPerPurchase', label: 'Stock units in each', type: 'number' },
        { name: 'tracksExpiry', label: 'Expiry date required', type: 'boolean', options: yesNo },
        ...(item
          ? [{ name: 'active', label: 'In use', type: 'boolean' as const, options: yesNo }]
          : []),
      ]}
      defaults={item ? { ...defaults, active: item.active, version: item.version } : defaults}
      onSubmit={(body) =>
        save(
          item ? 'PUT' : 'POST',
          item ? `/inventory/items/${item.id}` : '/inventory/items',
          body,
          'Item saved.',
        )
      }
      onClose={onClose}
    />
  );
}

export function ItemsPage() {
  const { can } = useUser();
  const manages = can('inventory.manage');
  const save = useSave();
  const options = useInventoryOptions();
  const own = useOwnFacility();
  const facilities = options.data?.facilities ?? [];
  const [facility, setFacility] = useState('');
  const [stock, setStock] = useState('');
  const chosen = facility || own || (facilities.length === 1 ? facilities[0]!.id : '');
  const [open, setOpen] = useState<
    { kind: 'item'; item?: ItemEntry } | { kind: 'reorder'; item: ItemEntry } | null
  >(null);
  const close = () => setOpen(null);
  return (
    <>
      <ResourceList<ItemEntry>
        title="Item catalogue"
        path="inventory/items"
        searchLabel="Search by name, stock code or barcode"
        filters={{ facilityId: chosen, stock }}
        filterControls={
          <div className="flex flex-wrap gap-2">
            {facilities.length > 1 && (
              <FilterSelect
                label="Facility"
                value={chosen}
                onChange={setFacility}
                all="All facilities"
                options={facilities.map((f) => ({ value: f.id, label: f.name }))}
              />
            )}
            <FilterSelect
              label="Stock level"
              value={stock}
              onChange={setStock}
              all="Any level"
              options={[
                { value: 'low', label: 'Low stock' },
                { value: 'out', label: 'Out of stock' },
              ]}
            />
          </div>
        }
        create={
          manages ? { label: 'New item', onClick: () => setOpen({ kind: 'item' }) } : undefined
        }
        renderItem={(item) => (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <p className="font-medium">
                {item.name} · {item.sku}
              </p>
              <p className="text-muted-foreground">
                {item.category} · {item.onHand} {item.unit} on hand
                {item.reorderLevel !== null && ` · reorder at ${item.reorderLevel}`}
                {item.purchaseUnit &&
                  ` · ordered as ${item.purchaseUnit} of ${item.unitsPerPurchase}`}
              </p>
            </div>
            <span className="flex flex-wrap items-center gap-2">
              {item.low && <Badge tone="warning">Low stock</Badge>}
              {!item.active && <Badge>Not in use</Badge>}
              {manages && (
                <>
                  {chosen && (
                    <Button
                      variant="secondary"
                      aria-label={`Reorder level: ${item.name}`}
                      onClick={() => setOpen({ kind: 'reorder', item })}
                    >
                      Reorder level
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    aria-label={`Edit item: ${item.name}`}
                    onClick={() => setOpen({ kind: 'item', item })}
                  >
                    Edit
                  </Button>
                </>
              )}
            </span>
          </div>
        )}
      />
      {open?.kind === 'item' && <ItemDialog item={open.item} onClose={close} />}
      {open?.kind === 'reorder' && (
        <EntityDialog
          title="Reorder level"
          description={open.item.name}
          submitLabel="Save level"
          schema={formSchema(
            {
              itemId: z.string(),
              facilityId: z.string(),
              level: z.number({ error: 'Enter a number' }),
            },
            itemReorderSchema,
          )}
          fields={[{ name: 'level', label: 'Warn at or below', type: 'number' }]}
          defaults={{ itemId: open.item.id, facilityId: chosen, level: open.item.reorderLevel }}
          onSubmit={(body) =>
            save('PUT', '/inventory/reorder-levels', body, 'Reorder level saved.')
          }
          onClose={close}
        />
      )}
    </>
  );
}

type Move = 'issue' | 'transfer' | 'adjust' | 'kitchen';

/** One key per dialog, so a repeated click cannot move stock twice. */
function useRequestKey() {
  const [key] = useState(() => crypto.randomUUID());
  return { 'idempotency-key': key };
}

function MoveDialog({ kind, lot, onClose }: { kind: Move; lot: LotEntry; onClose: () => void }) {
  const save = useSave();
  const headers = useRequestKey();
  const options = useInventoryOptions();
  const description = `${lot.item.name} at ${lot.location.name}: ${lot.quantity} ${lot.item.unit}`;
  const common = { quantity: null, reason: '', lotId: lot.id };
  const base = { lotId: z.string(), quantity: z.number().nullable(), reason: z.string() };
  if (kind === 'issue') {
    return (
      <EntityDialog
        title="Issue or return stock"
        description={description}
        submitLabel="Save movement"
        schema={formSchema({ ...base, kind: z.string() }, stockIssueSchema)}
        fields={[
          { name: 'kind', label: 'Movement', type: 'select', options: choices(ISSUE_KINDS) },
          { name: 'quantity', label: 'Quantity', type: 'number' },
          { name: 'reason', label: 'To whom, or why' },
        ]}
        defaults={{ ...common, kind: 'ISSUED' }}
        onSubmit={(body) =>
          save('POST', '/inventory/stock/issues', body, 'Stock updated.', headers)
        }
        onClose={onClose}
      />
    );
  }
  if (kind === 'kitchen') {
    return (
      <EntityDialog
        title="Hand to the kitchen"
        description={`${description}. The kitchen's stock receives it.`}
        submitLabel="Hand over"
        schema={formSchema(
          { ...base, ingredientId: z.string().nullable(), kitchenQuantity: z.number().nullable() },
          kitchenTransferSchema,
        )}
        fields={[
          {
            name: 'ingredientId',
            label: 'Kitchen ingredient',
            type: 'select',
            placeholder: 'Choose an ingredient',
            options: (options.data?.ingredients ?? []).map((i) => ({
              value: i.id,
              label: `${i.name} (${i.unit})`,
            })),
          },
          { name: 'quantity', label: `Taken from stock (${lot.item.unit})`, type: 'number' },
          { name: 'kitchenQuantity', label: 'Added to the kitchen', type: 'number' },
          { name: 'reason', label: 'Reason' },
        ]}
        defaults={{ ...common, ingredientId: null, kitchenQuantity: null }}
        onSubmit={(body) =>
          save('POST', '/inventory/stock/kitchen-transfers', body, 'Stock handed over.', headers)
        }
        onClose={onClose}
      />
    );
  }
  if (kind === 'transfer') {
    return (
      <EntityDialog
        title="Transfer stock"
        description={description}
        submitLabel="Transfer"
        schema={formSchema({ ...base, toLocationId: z.string().nullable() }, stockTransferSchema)}
        fields={[
          {
            name: 'toLocationId',
            label: 'To',
            type: 'select',
            placeholder: 'Choose a location',
            options: (options.data?.locations ?? [])
              .filter((l) => l.active && l.id !== lot.location.id)
              .map((l) => ({
                value: l.id,
                label: `${l.name} · ${options.data?.facilities.find((f) => f.id === l.facilityId)?.name}`,
              })),
          },
          { name: 'quantity', label: 'Quantity', type: 'number' },
          { name: 'reason', label: 'Reason' },
        ]}
        defaults={{ ...common, toLocationId: null }}
        onSubmit={(body) =>
          save('POST', '/inventory/stock/transfers', body, 'Stock transferred.', headers)
        }
        onClose={onClose}
      />
    );
  }
  return (
    <EntityDialog
      title="Adjust stock"
      description={`${description}. Use a stock count where you can.`}
      submitLabel="Save adjustment"
      schema={formSchema({ ...base, increase: z.boolean() }, stockAdjustmentSchema)}
      fields={[
        {
          name: 'increase',
          label: 'Direction',
          type: 'boolean',
          options: [
            { value: 'false', label: 'Take from stock' },
            { value: 'true', label: 'Add to stock' },
          ],
        },
        { name: 'quantity', label: 'Quantity', type: 'number' },
        { name: 'reason', label: 'Reason' },
      ]}
      defaults={{ ...common, increase: false }}
      onSubmit={(body) =>
        save('POST', '/inventory/stock/adjustments', body, 'Stock adjusted.', headers)
      }
      onClose={onClose}
    />
  );
}

function OpeningDialog({ onClose }: { onClose: () => void }) {
  const save = useSave();
  const headers = useRequestKey();
  const options = useInventoryOptions();
  if (!options.data) return null;
  const { items, locations } = options.data;
  return (
    <EntityDialog
      title="Add stock without an order"
      description="For stock already on the shelf. Deliveries are received on their purchase order."
      submitLabel="Add stock"
      schema={formSchema(
        {
          itemId: z.string().nullable(),
          locationId: z.string().nullable(),
          batchNumber: z.string(),
          expiresOn: z.string(),
          quantity: z.number().nullable(),
          unitCost: z.number().nullable(),
          reason: z.string(),
        },
        openingStockSchema,
        (v) => ({ ...v, unitCost: v.unitCost ?? '-' }),
      )}
      fields={[
        {
          name: 'itemId',
          label: 'Item',
          type: 'select',
          placeholder: 'Choose an item',
          options: items.map((i) => ({ value: i.id, label: `${i.name} (${i.unit})` })),
        },
        {
          name: 'locationId',
          label: 'Location',
          type: 'select',
          placeholder: 'Choose a location',
          options: locations.filter((l) => l.active).map((l) => ({ value: l.id, label: l.name })),
        },
        { name: 'batchNumber', label: 'Batch number' },
        { name: 'expiresOn', label: 'Expiry date', type: 'date' },
        { name: 'quantity', label: 'Quantity', type: 'number' },
        { name: 'unitCost', label: 'Cost of one stock unit', type: 'number' },
        { name: 'reason', label: 'Reason' },
      ]}
      defaults={{
        itemId: null,
        locationId: null,
        batchNumber: '',
        expiresOn: '',
        quantity: null,
        unitCost: null,
        reason: '',
      }}
      onSubmit={(body) => save('POST', '/inventory/stock/opening', body, 'Stock added.', headers)}
      onClose={onClose}
    />
  );
}

function Lots() {
  const { can } = useUser();
  const [open, setOpen] = useState<{ kind: Move; lot: LotEntry } | 'opening' | null>(null);
  const close = () => setOpen(null);
  return (
    <>
      <ResourceList<LotEntry>
        title="Stock on hand"
        headingLevel="h2"
        path="inventory/stock"
        searchLabel="Search by item, stock code or batch"
        create={
          can('inventory.adjust')
            ? { label: 'Add without order', onClick: () => setOpen('opening') }
            : undefined
        }
        renderItem={(lot) => {
          const name = `${lot.item.name}, ${lot.location.name}`;
          const button = (kind: Move, label: string) => (
            <Button
              variant="secondary"
              aria-label={`${label}: ${name}`}
              onClick={() => setOpen({ kind, lot })}
            >
              {label}
            </Button>
          );
          return (
            <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
              <div className="min-w-0">
                <p className="font-medium">
                  {lot.item.name}: {lot.quantity} {lot.item.unit}
                </p>
                <p className="text-muted-foreground">
                  {lot.location.name} · {lot.facility.name}
                  {lot.batchNumber && ` · batch ${lot.batchNumber}`}
                  {lot.expiresOn && ` · expires ${formatDay(lot.expiresOn)}`} · value {lot.value}
                </p>
              </div>
              <span className="flex flex-wrap items-center gap-2">
                {lot.expired && <Badge tone="danger">Expired</Badge>}
                {can('inventory.manage') && (
                  <>
                    {button('issue', 'Issue')}
                    {button('transfer', 'Transfer')}
                  </>
                )}
                {can('inventory.manage') && button('kitchen', 'To kitchen')}
                {can('inventory.adjust') && button('adjust', 'Adjust')}
              </span>
            </div>
          );
        }}
      />
      {open === 'opening' && <OpeningDialog onClose={close} />}
      {open && open !== 'opening' && <MoveDialog {...open} onClose={close} />}
    </>
  );
}

function Movements() {
  return (
    <ResourceList<InventoryMovementEntry>
      title="Movement history"
      headingLevel="h2"
      path="inventory/movements"
      searchLabel="Search by item"
      renderItem={(row) => (
        <div className="w-full text-sm">
          <p className="font-medium">
            {humanise(row.kind)}: {row.item} {row.quantity > 0 ? '+' : ''}
            {row.quantity} {row.unit}
          </p>
          <p className="text-muted-foreground">
            {row.location}
            {row.batchNumber && ` · batch ${row.batchNumber}`} · balance {row.balanceAfter} ·{' '}
            {row.by} · {formatDateTime(row.at)}
            {row.reference && ` · ${row.reference}`}
            {row.reason && ` · ${row.reason}`}
          </p>
        </div>
      )}
    />
  );
}

export function StockPage() {
  return (
    <div className="grid gap-4">
      <PageTitle title="Stock" description="Balances change only through recorded movements." />
      <Tabs
        label="Stock"
        tabs={[
          { key: 'lots', label: 'On hand', content: <Lots /> },
          { key: 'movements', label: 'Movements', content: <Movements /> },
        ]}
      />
    </div>
  );
}

export function LocationsPage() {
  const { can } = useUser();
  const manages = can('inventory.manage');
  const save = useSave();
  const locations = useRecords<LocationEntry[]>('inventory/locations');
  const options = useInventoryOptions();
  const own = useOwnFacility();
  const [open, setOpen] = useState<{ location?: LocationEntry } | null>(null);
  const facilities = options.data?.facilities ?? [];
  const location = open?.location;
  const shape = { name: z.string(), kind: z.string() };
  return (
    <div className="grid gap-4">
      <PageTitle title="Stock locations" description="Warehouses and store cupboards." />
      {manages && (
        <Button className="justify-self-start" onClick={() => setOpen({})}>
          Add location
        </Button>
      )}
      <RecordList title="Locations" query={locations} empty="No location set up">
        {(row) => (
          <>
            <div>
              <p className="font-medium">{row.name}</p>
              <p className="text-muted-foreground">
                {humanise(row.kind)} · {row.facility.name} · {row.lots} stock lines · value{' '}
                {row.value}
              </p>
            </div>
            <span className="flex items-center gap-2">
              {!row.active && <Badge>Closed</Badge>}
              {manages && (
                <Button
                  variant="secondary"
                  aria-label={`Edit location: ${row.name}`}
                  onClick={() => setOpen({ location: row })}
                >
                  Edit
                </Button>
              )}
            </span>
          </>
        )}
      </RecordList>
      {open && options.data && (
        <EntityDialog
          title={location ? 'Edit location' : 'Add location'}
          submitLabel="Save location"
          schema={
            location
              ? formSchema(
                  { ...shape, active: z.boolean(), version: z.number() },
                  updateLocationSchema,
                )
              : formSchema({ ...shape, facilityId: z.string().nullable() }, createLocationSchema)
          }
          fields={[
            ...(location
              ? []
              : [
                  {
                    name: 'facilityId',
                    label: 'Facility',
                    type: 'select' as const,
                    placeholder: 'Choose a facility',
                    options: facilities.map((f) => ({ value: f.id, label: f.name })),
                  },
                ]),
            { name: 'name', label: 'Name' },
            { name: 'kind', label: 'Kind', type: 'select', options: choices(LOCATION_KINDS) },
            ...(location
              ? [{ name: 'active', label: 'Open', type: 'boolean' as const, options: yesNo }]
              : []),
          ]}
          defaults={
            location
              ? {
                  name: location.name,
                  kind: location.kind,
                  active: location.active,
                  version: location.version,
                }
              : {
                  facilityId: own ?? (facilities.length === 1 ? facilities[0]!.id : null),
                  name: '',
                  kind: 'STORE',
                }
          }
          onSubmit={(body) =>
            save(
              location ? 'PUT' : 'POST',
              location ? `/inventory/locations/${location.id}` : '/inventory/locations',
              body,
              'Location saved.',
            )
          }
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

export function CountsPage() {
  const { can } = useUser();
  const manages = can('inventory.manage');
  const save = useSave();
  const counts = useRecords<CountEntry[]>('inventory/counts');
  const options = useInventoryOptions();
  const [starting, setStarting] = useState(false);
  const [entering, setEntering] = useState<CountEntry | null>(null);
  return (
    <div className="grid gap-4">
      <PageTitle
        title="Stock counts"
        description="Count a location, then post the differences. Moving stock meanwhile voids the count."
      />
      {manages && (
        <Button className="justify-self-start" onClick={() => setStarting(true)}>
          Start a count
        </Button>
      )}
      <RecordList title="Counts" query={counts} empty="No count yet">
        {(count) => {
          const open = count.status === 'OPEN';
          const complete = count.lines.every((line) => line.counted !== null);
          return (
            <div className="grid w-full gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">{count.location.name}</p>
                  <p className="text-muted-foreground">
                    Started by {count.startedBy} · {formatDateTime(count.startedAt)}
                    {count.closedBy && ` · closed by ${count.closedBy}`}
                    {count.note && ` · ${count.note}`}
                  </p>
                </div>
                <State value={count.status} />
              </div>
              <ul aria-label={`Counted at ${count.location.name}`}>
                {count.lines.map((line) => (
                  <li key={line.lotId}>
                    {line.item}
                    {line.batchNumber && ` (${line.batchNumber})`}: recorded {line.expected},
                    counted {line.counted ?? 'not yet'} {line.unit}
                  </li>
                ))}
              </ul>
              {open && (
                <div className="flex flex-wrap gap-2">
                  {manages && (
                    <Button variant="secondary" onClick={() => setEntering(count)}>
                      Enter quantities
                    </Button>
                  )}
                  {can('inventory.adjust') && complete && (
                    <ActionButton
                      label="Post differences"
                      name={count.location.name}
                      path={`/inventory/counts/${count.id}/posting`}
                      body={{ version: count.version }}
                      message="Count posted."
                    />
                  )}
                  {manages && (
                    <ActionButton
                      label="Cancel count"
                      name={count.location.name}
                      path={`/inventory/counts/${count.id}/cancellation`}
                      body={{ version: count.version }}
                      message="Count cancelled."
                    />
                  )}
                </div>
              )}
            </div>
          );
        }}
      </RecordList>
      {starting && options.data && (
        <EntityDialog
          title="Start a stock count"
          submitLabel="Start count"
          schema={formSchema(
            { locationId: z.string().nullable(), note: z.string() },
            startCountSchema,
          )}
          fields={[
            {
              name: 'locationId',
              label: 'Location',
              type: 'select',
              placeholder: 'Choose a location',
              options: options.data.locations
                .filter((l) => l.active)
                .map((l) => ({ value: l.id, label: l.name })),
            },
            { name: 'note', label: 'Note' },
          ]}
          defaults={{ locationId: null, note: '' }}
          onSubmit={(body) => save('POST', '/inventory/counts', body, 'Count started.')}
          onClose={() => setStarting(false)}
        />
      )}
      {entering && (
        <RowsDialog
          title="Counted quantities"
          description={entering.location.name}
          submitLabel="Save quantities"
          rowName="Stock line"
          rowLabels={entering.lines.map((line) =>
            line.batchNumber ? `${line.item} (${line.batchNumber})` : line.item,
          )}
          columns={[{ name: 'counted', label: 'Counted quantity', type: 'number' }]}
          rows={entering.lines.map((line) => ({
            counted: String(line.counted ?? line.expected),
          }))}
          schema={saveCountSchema}
          toBody={(_, rows) => ({
            version: entering.version,
            lines: entering.lines.map((line, index) => ({
              lotId: line.lotId,
              counted: rows[index]!.counted === '' ? '-' : Number(rows[index]!.counted),
            })),
          })}
          onSubmit={(body) =>
            save('PUT', `/inventory/counts/${entering.id}`, body, 'Quantities saved.')
          }
          onClose={() => setEntering(null)}
        />
      )}
    </div>
  );
}
