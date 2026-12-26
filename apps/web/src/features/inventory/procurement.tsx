'use client';

import type {
  PurchaseOrderDetail,
  PurchaseOrderEntry,
  PurchaseRequestEntry,
  QuotationEntry,
  SupplierEntry,
} from '@carenest/types';
import { Badge, Button, EmptyState } from '@carenest/ui';
import {
  chooseQuotationSchema,
  closeProcurementSchema,
  createPurchaseOrderSchema,
  createPurchaseRequestSchema,
  createSupplierSchema,
  decideRequestSchema,
  goodsReceiptSchema,
  PURCHASE_ORDER_STATUSES,
  PURCHASE_REQUEST_STATUSES,
  quotationSchema,
  supplierReturnSchema,
  updatePurchaseOrderSchema,
  updateSupplierSchema,
} from '@carenest/validation';
import Link from 'next/link';
import { useState } from 'react';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RecordList, useRecords } from '@/components/forms/record-list';
import { RowsDialog, type Values } from '@/components/forms/rows-dialog';
import { ResourceList, useOptions } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { PageTitle, Panel } from '@/features/platform/section';
import { choices, Facts, FilterSelect, formatDay } from '@/features/residents/shared';
import { useOwnFacility } from '@/features/schedule/shared';
import { formatDateTime, humanise } from '@/lib/format';
import { useInventoryOptions } from './stock';

/** What was typed, as a number; blank stays invalid rather than becoming zero. */
const amount = (value: string | undefined) => (value?.trim() ? Number(value) : '-');

const facilityColumn = (facilities: { id: string; name: string }[]) => ({
  name: 'facilityId',
  label: 'Facility',
  type: 'select' as const,
  placeholder: 'Choose a facility',
  options: facilities.map((f) => ({ value: f.id, label: f.name })),
});

function RequestDialog({ onClose }: { onClose: () => void }) {
  const save = useSave();
  const options = useInventoryOptions();
  const own = useOwnFacility();
  if (!options.data) return null;
  const { facilities, items } = options.data;
  return (
    <RowsDialog
      title="Request a purchase"
      description="Choose a catalogue item, or describe what you need."
      submitLabel="Send request"
      rowName="Item"
      fields={[
        facilityColumn(facilities),
        { name: 'justification', label: 'Why it is needed' },
        { name: 'neededBy', label: 'Needed by', type: 'date' },
      ]}
      initial={{ facilityId: own ?? (facilities.length === 1 ? facilities[0]!.id : '') }}
      columns={[
        {
          name: 'itemId',
          label: 'Catalogue item',
          type: 'select',
          placeholder: 'Not in the catalogue',
          options: items.map((i) => ({ value: i.id, label: `${i.name} (${i.unit})` })),
        },
        { name: 'description', label: 'Description', hint: 'Needed if not in the catalogue.' },
        { name: 'quantity', label: 'Quantity', type: 'number' },
        { name: 'estimatedCost', label: 'Estimated cost', type: 'number' },
      ]}
      rows={[{}]}
      newRow={{}}
      schema={createPurchaseRequestSchema}
      toBody={(head, rows) => ({
        facilityId: head.facilityId ?? '',
        justification: head.justification ?? '',
        neededBy: head.neededBy ?? '',
        lines: rows.map((row) => ({
          itemId: row.itemId ?? '',
          description:
            row.description?.trim() || items.find((i) => i.id === row.itemId)?.name || '',
          quantity: amount(row.quantity),
          estimatedCost: row.estimatedCost?.trim() ? Number(row.estimatedCost) : null,
        })),
      })}
      onSubmit={(body) => save('POST', '/procurement/requests', body, 'Request sent.')}
      onClose={onClose}
    />
  );
}

/** A new order, an order from an approved request, or a draft being edited. */
function OrderDialog({
  request,
  order,
  onClose,
}: {
  request?: PurchaseRequestEntry;
  order?: PurchaseOrderDetail;
  onClose: () => void;
}) {
  const save = useSave();
  const options = useInventoryOptions();
  const own = useOwnFacility();
  // An order from a request starts with the supplier whose quotation was chosen.
  const quotations = useOptions<QuotationEntry>(
    `procurement/requests/${request?.id}/quotations`,
    !!request,
  );
  if (!options.data || (request && quotations.isPending)) return null;
  const quoted = quotations.data?.find((quotation) => quotation.chosen);
  const { facilities, items, suppliers } = options.data;
  const source = order?.lines ?? request?.lines;
  return (
    <RowsDialog
      title={order ? 'Edit draft order' : 'New purchase order'}
      description="Quantities and prices are in the unit ordered from the supplier."
      submitLabel="Save order"
      rowName="Item"
      fields={[
        ...(order || request ? [] : [facilityColumn(facilities)]),
        {
          name: 'supplierId',
          label: 'Supplier',
          type: 'select',
          placeholder: 'Choose a supplier',
          options: suppliers.map((s) => ({ value: s.id, label: s.name })),
        },
        { name: 'currency', label: 'Currency', hint: 'Three letters, for example LKR.' },
        { name: 'expectedOn', label: 'Expected on', type: 'date' },
        { name: 'note', label: 'Note' },
      ]}
      initial={{
        facilityId:
          request?.facility.id ?? own ?? (facilities.length === 1 ? facilities[0]!.id : ''),
        supplierId: order?.supplier.id ?? quoted?.supplier.id ?? '',
        currency: order?.currency ?? quoted?.currency ?? '',
        expectedOn: order?.expectedOn ?? '',
        note: order?.note ?? '',
      }}
      columns={[
        {
          name: 'itemId',
          label: 'Catalogue item',
          type: 'select',
          placeholder: 'Not in the catalogue',
          options: items.map((i) => ({
            value: i.id,
            label: `${i.name} (${i.purchaseUnit ?? i.unit})`,
          })),
        },
        { name: 'description', label: 'Description' },
        { name: 'quantity', label: 'Quantity', type: 'number' },
        { name: 'unitPrice', label: 'Price each', type: 'number' },
      ]}
      rows={
        source?.map((line): Values => ({
          itemId: line.itemId ?? '',
          description: line.description,
          quantity: String(line.quantity),
          unitPrice: 'unitPrice' in line ? String(line.unitPrice) : '',
        })) ?? [{}]
      }
      newRow={{}}
      schema={order ? updatePurchaseOrderSchema : createPurchaseOrderSchema}
      toBody={(head, rows) => ({
        ...(order
          ? { version: order.version }
          : { facilityId: head.facilityId ?? '', requestId: request?.id ?? '' }),
        supplierId: head.supplierId ?? '',
        currency: head.currency ?? '',
        expectedOn: head.expectedOn ?? '',
        note: head.note ?? '',
        lines: rows.map((row) => ({
          itemId: row.itemId ?? '',
          description:
            row.description?.trim() || items.find((i) => i.id === row.itemId)?.name || '',
          quantity: amount(row.quantity),
          unitPrice: amount(row.unitPrice),
        })),
      })}
      onSubmit={(body) =>
        save(
          order ? 'PUT' : 'POST',
          order ? `/procurement/orders/${order.id}` : '/procurement/orders',
          body,
          'Order saved.',
        )
      }
      onClose={onClose}
    />
  );
}

/** The prices suppliers gave for one request, and the one to buy from. */
function Quotations({ request }: { request: PurchaseRequestEntry }) {
  const { can } = useUser();
  const save = useSave();
  const options = useInventoryOptions();
  const path = `procurement/requests/${request.id}/quotations`;
  const quotations = useRecords<QuotationEntry[]>(path);
  const [adding, setAdding] = useState(false);
  const [choosing, setChoosing] = useState<QuotationEntry | null>(null);
  const open = request.status === 'SUBMITTED' || request.status === 'APPROVED';
  const manages = open && can('procurement.manage');
  return (
    <div className="grid gap-2">
      <RecordList
        title={`Quotations for ${request.reference}`}
        query={quotations}
        empty="No quotation recorded"
      >
        {(row) => (
          <>
            <div className="min-w-0">
              <p className="font-medium">
                {row.supplier.name}: {row.currency} {row.amount}
              </p>
              <p className="text-muted-foreground">
                Ref. {row.supplierReference}
                {row.validUntil && ` · valid until ${formatDay(row.validUntil)}`}
                {` · recorded by ${row.recordedBy}`}
              </p>
              {row.note && <p>{row.note}</p>}
              {row.chosen && (
                <p>
                  Chosen by {row.chosen.by}: {row.chosen.reason}
                </p>
              )}
            </div>
            <span className="flex items-center gap-2">
              {row.chosen && <Badge tone="success">Chosen</Badge>}
              {manages && !row.chosen && (
                <Button
                  variant="secondary"
                  aria-label={`Choose quotation: ${row.supplier.name}`}
                  onClick={() => setChoosing(row)}
                >
                  Choose
                </Button>
              )}
            </span>
          </>
        )}
      </RecordList>
      {manages && (
        <Button variant="secondary" className="justify-self-start" onClick={() => setAdding(true)}>
          Add quotation
        </Button>
      )}
      {adding && options.data && (
        <EntityDialog
          title="Add quotation"
          description={request.reference}
          submitLabel="Save quotation"
          schema={formSchema(
            {
              supplierId: z.string().nullable(),
              supplierReference: z.string(),
              currency: z.string(),
              amount: z.string(),
              validUntil: z.string(),
              note: z.string(),
            },
            quotationSchema,
          )}
          fields={[
            {
              name: 'supplierId',
              label: 'Supplier',
              type: 'select',
              placeholder: 'Choose a supplier',
              options: options.data.suppliers.map((s) => ({ value: s.id, label: s.name })),
            },
            { name: 'supplierReference', label: 'Quotation number' },
            { name: 'currency', label: 'Currency', hint: 'Three letters, for example LKR.' },
            { name: 'amount', label: 'Total amount' },
            { name: 'validUntil', label: 'Valid until', type: 'date' },
            { name: 'note', label: 'Note', type: 'textarea' },
          ]}
          defaults={{
            supplierId: null,
            supplierReference: '',
            currency: '',
            amount: '',
            validUntil: '',
            note: '',
          }}
          onSubmit={(values) => save('POST', `/${path}`, values, 'Quotation saved.')}
          onClose={() => setAdding(false)}
        />
      )}
      {choosing && (
        <EntityDialog
          title="Choose quotation"
          description={`${choosing.supplier.name}, ${choosing.currency} ${choosing.amount}`}
          submitLabel="Choose"
          schema={chooseQuotationSchema}
          fields={[{ name: 'reason', label: 'Why this one', type: 'textarea' }]}
          defaults={{ reason: '' }}
          onSubmit={(body) =>
            save(
              'POST',
              `/procurement/quotations/${choosing.id}/selection`,
              body,
              'Quotation chosen.',
            )
          }
          onClose={() => setChoosing(null)}
        />
      )}
    </div>
  );
}

export function RequestsPage() {
  const { can } = useUser();
  const save = useSave();
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState<
    { kind: 'new' } | { kind: 'refuse' | 'cancel' | 'order'; request: PurchaseRequestEntry } | null
  >(null);
  const close = () => setOpen(null);
  const [quoting, setQuoting] = useState<string | null>(null);
  const quotes = can('procurement.approve') || can('procurement.manage');
  return (
    <>
      <ResourceList<PurchaseRequestEntry>
        title="Purchase requests"
        path="procurement/requests"
        searchLabel="Search requests"
        filters={{ status }}
        filterControls={
          <FilterSelect
            label="Status"
            value={status}
            onChange={setStatus}
            all="Any status"
            options={choices(PURCHASE_REQUEST_STATUSES)}
          />
        }
        create={
          can('procurement.request')
            ? { label: 'New request', onClick: () => setOpen({ kind: 'new' }) }
            : undefined
        }
        renderItem={(request) => {
          const button = (kind: 'refuse' | 'cancel' | 'order', label: string) => (
            <Button
              variant="secondary"
              aria-label={`${label}: ${request.reference}`}
              onClick={() => setOpen({ kind, request })}
            >
              {label}
            </Button>
          );
          const waiting = request.status === 'SUBMITTED';
          const cancels = can('procurement.manage')
            ? waiting || request.status === 'APPROVED'
            : waiting && request.requestedByMe;
          return (
            <div className="grid w-full gap-2 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium">
                    {request.reference}: {request.justification}
                  </p>
                  <p className="text-muted-foreground">
                    {request.requestedBy} · {request.facility.name}
                    {request.neededBy && ` · needed by ${formatDay(request.neededBy)}`}
                    {request.decidedBy && ` · decided by ${request.decidedBy}`}
                    {request.order && ` · ${request.order.reference}`}
                  </p>
                  <p>
                    {request.lines
                      .map((line) => `${line.quantity} × ${line.description}`)
                      .join(', ')}
                  </p>
                  {request.decisionNote && <p>Note: {request.decisionNote}</p>}
                </div>
                <State value={request.status} />
              </div>
              <div className="flex flex-wrap gap-2">
                {waiting && can('procurement.approve') && !request.requestedByMe && (
                  <>
                    <ActionButton
                      label="Approve"
                      name={request.reference}
                      path={`/procurement/requests/${request.id}/decision`}
                      body={{ decision: 'APPROVED', version: request.version }}
                      message="Request approved."
                    />
                    {button('refuse', 'Refuse')}
                  </>
                )}
                {request.status === 'APPROVED' &&
                  can('procurement.manage') &&
                  button('order', 'Create order')}
                {cancels && button('cancel', 'Cancel request')}
                {quotes && (
                  <Button
                    variant="secondary"
                    aria-label={`Quotations: ${request.reference}`}
                    aria-expanded={quoting === request.id}
                    onClick={() => setQuoting(quoting === request.id ? null : request.id)}
                  >
                    Quotations
                  </Button>
                )}
              </div>
              {quoting === request.id && <Quotations request={request} />}
            </div>
          );
        }}
      />
      {open?.kind === 'new' && <RequestDialog onClose={close} />}
      {open?.kind === 'order' && <OrderDialog request={open.request} onClose={close} />}
      {open?.kind === 'refuse' && (
        <EntityDialog
          title="Refuse request"
          description={open.request.reference}
          submitLabel="Refuse"
          schema={decideRequestSchema}
          fields={[{ name: 'note', label: 'Reason', type: 'textarea' }]}
          defaults={{ decision: 'REJECTED', note: '', version: open.request.version }}
          onSubmit={(body) =>
            save(
              'POST',
              `/procurement/requests/${open.request.id}/decision`,
              body,
              'Request refused.',
            )
          }
          onClose={close}
        />
      )}
      {open?.kind === 'cancel' && (
        <EntityDialog
          title="Cancel request"
          description={open.request.reference}
          submitLabel="Cancel this request"
          schema={closeProcurementSchema}
          fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
          defaults={{ reason: '', version: open.request.version }}
          onSubmit={(body) =>
            save(
              'POST',
              `/procurement/requests/${open.request.id}/cancellation`,
              body,
              'Request cancelled.',
            )
          }
          onClose={close}
        />
      )}
    </>
  );
}

export function OrdersPage() {
  const { can, href } = useUser();
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  return (
    <>
      <Link
        href={href('procurement-reports')}
        className="inline-flex min-h-11 items-center justify-self-end font-medium text-primary underline"
      >
        Procurement report
      </Link>
      <ResourceList<PurchaseOrderEntry>
        title="Purchase orders"
        path="procurement/orders"
        searchLabel="Search by reference or supplier"
        filters={{ status }}
        filterControls={
          <FilterSelect
            label="Status"
            value={status}
            onChange={setStatus}
            all="Any status"
            options={choices(PURCHASE_ORDER_STATUSES)}
          />
        }
        create={
          can('procurement.manage')
            ? { label: 'New order', onClick: () => setCreating(true) }
            : undefined
        }
        renderItem={(order) => (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <Link
                href={`${href('purchase-orders')}/${order.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {order.reference}: {order.supplier.name}
              </Link>
              <p className="text-muted-foreground">
                {order.currency} {order.total} · {order.facility.name}
                {order.expectedOn && ` · expected ${formatDay(order.expectedOn)}`}
                {order.invoices && order.invoices !== 'NONE'
                  ? ` · supplier invoice ${humanise(order.invoices).toLowerCase()}`
                  : ''}
              </p>
            </div>
            <State value={order.status} />
          </div>
        )}
      />
      {creating && <OrderDialog onClose={() => setCreating(false)} />}
    </>
  );
}

function ReceiveDialog({ order, onClose }: { order: PurchaseOrderDetail; onClose: () => void }) {
  const save = useSave();
  const options = useInventoryOptions();
  if (!options.data) return null;
  const due = order.lines.filter((line) => line.received < line.quantity);
  return (
    <RowsDialog
      title="Receive goods"
      description={`${order.reference}. Clear the quantity of anything that did not arrive.`}
      submitLabel="Record receipt"
      rowName="Item"
      rowLabels={due.map(
        (line) => `${line.description}: ${line.quantity - line.received} still due`,
      )}
      fields={[
        {
          name: 'locationId',
          label: 'Into location',
          type: 'select',
          placeholder: 'Choose a location',
          options: options.data.locations
            .filter((l) => l.active && l.facilityId === order.facility.id)
            .map((l) => ({ value: l.id, label: l.name })),
        },
        { name: 'deliveryNote', label: 'Supplier’s delivery note number' },
      ]}
      columns={[
        { name: 'quantity', label: 'Quantity received', type: 'number' },
        { name: 'batchNumber', label: 'Batch number' },
        { name: 'expiresOn', label: 'Expiry date', type: 'date' },
      ]}
      rows={due.map((line) => ({ quantity: String(line.quantity - line.received) }))}
      schema={goodsReceiptSchema}
      toBody={(head, rows) => ({
        locationId: head.locationId ?? '',
        deliveryNote: head.deliveryNote ?? '',
        version: order.version,
        lines: due.flatMap((line, index) => {
          const row = rows[index]!;
          return row.quantity?.trim()
            ? [
                {
                  orderLineId: line.id,
                  quantity: Number(row.quantity),
                  batchNumber: row.batchNumber ?? '',
                  expiresOn: row.expiresOn ?? '',
                },
              ]
            : [];
        }),
      })}
      onSubmit={(body) =>
        save('POST', `/procurement/orders/${order.id}/receipts`, body, 'Goods received.')
      }
      onClose={onClose}
    />
  );
}

function ReturnDialog({ order, onClose }: { order: PurchaseOrderDetail; onClose: () => void }) {
  const save = useSave();
  return (
    <RowsDialog
      title="Return goods"
      description={`${order.reference}. Enter a quantity only for what is going back.`}
      submitLabel="Record return"
      rowName="Item"
      rowLabels={order.returnable.map(
        (line) =>
          `${line.description}${line.batchNumber ? `, batch ${line.batchNumber}` : ''} at ` +
          `${line.location}: up to ${line.quantity} ${line.unit}`,
      )}
      fields={[
        { name: 'reason', label: 'Why it is going back' },
        { name: 'supplierReference', label: 'Supplier’s return number' },
      ]}
      columns={[{ name: 'quantity', label: 'Quantity returned', type: 'number' }]}
      rows={order.returnable.map(() => ({}))}
      schema={supplierReturnSchema}
      toBody={(head, rows) => ({
        reason: head.reason ?? '',
        supplierReference: head.supplierReference ?? '',
        lines: order.returnable.flatMap((line, index) => {
          const quantity = rows[index]?.quantity?.trim();
          return quantity ? [{ movementId: line.movementId, quantity: Number(quantity) }] : [];
        }),
      })}
      onSubmit={(body) =>
        save('POST', `/procurement/orders/${order.id}/returns`, body, 'Return recorded.')
      }
      onClose={onClose}
    />
  );
}

export function OrderView({ order }: { order: PurchaseOrderDetail }) {
  const { can } = useUser();
  const save = useSave();
  const [open, setOpen] = useState<'edit' | 'receive' | 'close' | 'return' | null>(null);
  const close = () => setOpen(null);
  const receiving = order.status === 'APPROVED' || order.status === 'PARTIALLY_RECEIVED';
  const closes = receiving || order.status === 'DRAFT';
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <PageTitle title={`Order ${order.reference}`} description={order.supplier.name} />
        <State value={order.status} />
      </div>
      <div className="flex flex-wrap gap-2">
        {order.status === 'DRAFT' && can('procurement.manage') && (
          <Button variant="secondary" onClick={() => setOpen('edit')}>
            Edit draft
          </Button>
        )}
        {order.status === 'DRAFT' && can('procurement.approve') && !order.createdByMe && (
          <ActionButton
            label="Approve order"
            path={`/procurement/orders/${order.id}/approval`}
            body={{ version: order.version }}
            message="Order approved."
          />
        )}
        {receiving && can('inventory.manage') && (
          <Button onClick={() => setOpen('receive')}>Receive goods</Button>
        )}
        {closes && can('procurement.manage') && (
          <Button variant="secondary" onClick={() => setOpen('close')}>
            {order.status === 'PARTIALLY_RECEIVED' ? 'Close short' : 'Cancel order'}
          </Button>
        )}
      </div>
      <Panel title="Order">
        <Facts
          items={[
            ['Facility', order.facility.name],
            ['Total', `${order.currency} ${order.total}`],
            ['Expected', order.expectedOn && formatDay(order.expectedOn)],
            ['Prepared by', order.createdBy],
            ['Approved by', order.approvedBy ?? 'Not yet'],
            ['From request', order.request?.reference ?? 'None'],
            ['Supplier invoice', order.invoices ? humanise(order.invoices) : 'None'],
            ['Note', order.note],
            ...(order.closeReason
              ? [['Closed because', order.closeReason] as [string, string]]
              : []),
          ]}
        />
      </Panel>
      <Panel title="Lines">
        <ul aria-label="Order lines" className="divide-y text-sm">
          {order.lines.map((line) => (
            <li key={line.id} className="flex flex-wrap justify-between gap-2 py-2">
              <span className="font-medium">{line.description}</span>
              <span>
                {line.quantity} {line.unit} at {line.unitPrice} · {line.received} received
              </span>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Goods received">
        {order.receipts.length === 0 ? (
          <EmptyState title="Nothing received yet" />
        ) : (
          <ul aria-label="Goods received" className="divide-y text-sm">
            {order.receipts.map((receipt) => (
              <li key={receipt.id} className="py-2">
                <p className="font-medium">
                  {receipt.reference} · delivery note {receipt.deliveryNote}
                </p>
                <p>{receipt.lines.map((l) => `${l.quantity} × ${l.description}`).join(', ')}</p>
                <p className="text-muted-foreground">
                  {receipt.by} · {formatDateTime(receipt.at)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {(order.returnable.length > 0 || order.returns.length > 0) && (
        <Panel
          title="Returned to the supplier"
          action={
            can('procurement.manage') && order.returnable.length > 0 ? (
              <Button variant="secondary" onClick={() => setOpen('return')}>
                Return goods
              </Button>
            ) : undefined
          }
        >
          {order.returns.length === 0 ? (
            <EmptyState title="Nothing returned" />
          ) : (
            <ul aria-label="Returned to the supplier" className="divide-y text-sm">
              {order.returns.map((sent) => (
                <li key={sent.id} className="py-2">
                  <p className="font-medium">
                    {sent.reference}
                    {sent.supplierReference && ` · supplier reference ${sent.supplierReference}`}
                  </p>
                  <p>
                    {sent.lines.map((l) => `${l.quantity} ${l.unit} ${l.description}`).join(', ')}
                  </p>
                  <p>{sent.reason}</p>
                  <p className="text-muted-foreground">
                    {sent.by} · {formatDateTime(sent.at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
      {open === 'return' && <ReturnDialog order={order} onClose={close} />}
      {open === 'edit' && <OrderDialog order={order} onClose={close} />}
      {open === 'receive' && <ReceiveDialog order={order} onClose={close} />}
      {open === 'close' && (
        <EntityDialog
          title={order.status === 'PARTIALLY_RECEIVED' ? 'Close short' : 'Cancel order'}
          submitLabel="Confirm"
          schema={closeProcurementSchema}
          fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
          defaults={{ reason: '', version: order.version }}
          onSubmit={(body) =>
            save('POST', `/procurement/orders/${order.id}/closure`, body, 'Order closed.')
          }
          onClose={close}
        />
      )}
    </>
  );
}

const supplierShape = {
  name: z.string(),
  contactName: z.string(),
  email: z.string(),
  phone: z.string(),
  address: z.string(),
  note: z.string(),
  categories: z.string(),
};

const withCategories = (values: Record<string, unknown>) => ({
  ...values,
  categories: String(values.categories ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean),
});

export function SuppliersPage() {
  const { can, href } = useUser();
  const manages = can('suppliers.manage');
  const save = useSave();
  const suppliers = useRecords<SupplierEntry[]>('procurement/suppliers');
  const [open, setOpen] = useState<{ supplier?: SupplierEntry } | null>(null);
  const supplier = open?.supplier;
  const defaults = {
    name: supplier?.name ?? '',
    contactName: supplier?.contactName ?? '',
    email: supplier?.email ?? '',
    phone: supplier?.phone ?? '',
    address: supplier?.address ?? '',
    note: supplier?.note ?? '',
    categories: supplier?.categories.join(', ') ?? '',
  };
  return (
    <div className="grid gap-4">
      <PageTitle title="Suppliers" description="Contacts and how their deliveries have gone." />
      {manages && (
        <Button className="justify-self-start" onClick={() => setOpen({})}>
          Add supplier
        </Button>
      )}
      <RecordList title="Supplier list" query={suppliers} empty="No supplier recorded">
        {(row) => (
          <>
            <div className="min-w-0">
              <Link
                href={`${href('suppliers')}/${row.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {row.name}
              </Link>
              {row.categories.length > 0 && <p>{row.categories.join(', ')}</p>}
              <p className="text-muted-foreground">
                {[row.contactName, row.email, row.phone].filter(Boolean).join(' · ') ||
                  'No contact recorded'}
              </p>
              <p>
                {row.performance.orders} delivered orders
                {row.performance.filledPercent !== null &&
                  ` · ${row.performance.filledPercent}% of quantity supplied`}
                {row.performance.onTimePercent !== null &&
                  ` · ${row.performance.onTimePercent}% on time`}
              </p>
            </div>
            <span className="flex items-center gap-2">
              {!row.active && <Badge>Not used</Badge>}
              {manages && (
                <Button
                  variant="secondary"
                  aria-label={`Edit supplier: ${row.name}`}
                  onClick={() => setOpen({ supplier: row })}
                >
                  Edit
                </Button>
              )}
            </span>
          </>
        )}
      </RecordList>
      {open && (
        <EntityDialog
          title={supplier ? 'Edit supplier' : 'Add supplier'}
          submitLabel="Save supplier"
          schema={
            supplier
              ? formSchema(
                  { ...supplierShape, active: z.boolean(), version: z.number() },
                  updateSupplierSchema,
                  withCategories,
                )
              : formSchema(supplierShape, createSupplierSchema, withCategories)
          }
          fields={[
            { name: 'name', label: 'Name' },
            { name: 'contactName', label: 'Contact person' },
            { name: 'email', label: 'Email', type: 'email' },
            { name: 'phone', label: 'Phone', type: 'tel' },
            { name: 'address', label: 'Address' },
            { name: 'categories', label: 'Categories', hint: 'Separate with commas.' },
            { name: 'note', label: 'Note', type: 'textarea' },
            ...(supplier
              ? [
                  {
                    name: 'active',
                    label: 'In use',
                    type: 'boolean' as const,
                    options: [
                      { value: 'true', label: 'Yes' },
                      { value: 'false', label: 'No' },
                    ],
                  },
                ]
              : []),
          ]}
          defaults={
            supplier
              ? { ...defaults, active: supplier.active, version: supplier.version }
              : defaults
          }
          onSubmit={(body) =>
            save(
              supplier ? 'PUT' : 'POST',
              supplier ? `/procurement/suppliers/${supplier.id}` : '/procurement/suppliers',
              withCategories(body as Record<string, unknown>),
              'Supplier saved.',
            )
          }
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
