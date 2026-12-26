'use client';

import type {
  AssetDetail,
  AssetEntry,
  ContractorEntry,
  MaintenanceOptions,
  MaintenanceRequestEntry,
  ScheduleEntry,
  WorkOrderDetail,
  WorkOrderEntry,
} from '@carenest/types';
import { Badge, Button, EmptyState } from '@carenest/ui';
import {
  answerRequestSchema,
  ASSET_CATEGORIES,
  ASSET_CONDITIONS,
  CHECK_RESULTS,
  completeWorkOrderSchema,
  createAssetSchema,
  createContractorSchema,
  createScheduleSchema,
  createWorkOrderSchema,
  MAINTENANCE_PRIORITIES,
  MAINTENANCE_REQUEST_STATUSES,
  maintenanceRequestSchema,
  retireAssetSchema,
  transferAssetSchema,
  updateAssetSchema,
  updateContractorSchema,
  updateScheduleSchema,
  updateWorkOrderSchema,
  verifyWorkOrderSchema,
  WORK_ORDER_KINDS,
  workOrderCostSchema,
  workOrderStepSchema,
  DISPOSAL_METHODS,
} from '@carenest/validation';
import Link from 'next/link';
import { useState } from 'react';
import { z } from 'zod';
import { ActionButton, formSchema, toList } from '@/components/forms/actions';
import { RecordDocuments } from '@/components/forms/record-documents';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { RecordList, useRecords } from '@/components/forms/record-list';
import { RowsDialog } from '@/components/forms/rows-dialog';
import { Tabs } from '@/components/navigation/tabs';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { PageTitle, Panel } from '@/features/platform/section';
import { choices, Facts, FilterSelect, formatDay, today } from '@/features/residents/shared';
import { useOwnFacility } from '@/features/schedule/shared';
import { formatDateTime, humanise } from '@/lib/format';

const useOptions = () => useRecords<MaintenanceOptions>('maintenance/options');
const yesNo = [
  { value: 'false', label: 'No' },
  { value: 'true', label: 'Yes' },
];

/** The facility field and the rooms and assets that follow from it. */
function usePlaceFields(fixed?: string) {
  const options = useOptions();
  const own = useOwnFacility();
  const data = options.data;
  const facilities = data?.facilities ?? [];
  const here =
    (rows: { id: string; name: string; facilityId: string }[]) =>
    (values: Record<string, unknown>) =>
      rows
        .filter((row) => row.facilityId === (fixed ?? values.facilityId))
        .map((row) => ({ value: row.id, label: row.name }));
  const facility: FieldConfig = {
    name: 'facilityId',
    label: 'Facility',
    type: 'select',
    placeholder: 'Choose a facility',
    options: facilities.map((f) => ({ value: f.id, label: f.name })),
    resets: ['roomId', 'assetId', 'bedId', 'vehicleId'],
  };
  const room: FieldConfig = {
    name: 'roomId',
    label: 'Room',
    type: 'select',
    placeholder: 'No particular room',
    options: here(data?.rooms ?? []),
  };
  const asset: FieldConfig = {
    name: 'assetId',
    label: 'Asset',
    type: 'select',
    placeholder: 'No particular asset',
    options: here(data?.assets ?? []),
  };
  const bed: FieldConfig = {
    name: 'bedId',
    label: 'Bed',
    type: 'select',
    placeholder: 'No particular bed',
    options: here(data?.beds ?? []),
  };
  const vehicle: FieldConfig = {
    name: 'vehicleId',
    label: 'Vehicle',
    type: 'select',
    placeholder: 'No vehicle',
    options: here(data?.vehicles ?? []),
  };
  const area: FieldConfig = { name: 'area', label: 'Building area, if not a room' };
  return {
    data,
    facility,
    room,
    asset,
    bed,
    vehicle,
    area,
    facilityId: own ?? (facilities.length === 1 ? facilities[0]!.id : null),
  };
}

const orderShape = {
  title: z.string(),
  priority: z.string(),
  assigneeId: z.string().nullable(),
  contractorId: z.string().nullable(),
  dueOn: z.string(),
  takesRoomOut: z.boolean(),
};

function peopleFields(data: MaintenanceOptions): FieldConfig[] {
  return [
    {
      name: 'assigneeId',
      label: 'Technician',
      type: 'select',
      placeholder: 'Not assigned',
      options: data.staff.map((s) => ({ value: s.id, label: s.name })),
    },
    {
      name: 'contractorId',
      label: 'Contractor',
      type: 'select',
      placeholder: 'None',
      options: data.contractors.map((c) => ({ value: c.id, label: c.name })),
    },
  ];
}

function NewOrderDialog({
  request,
  onClose,
}: {
  request?: MaintenanceRequestEntry;
  onClose: () => void;
}) {
  const save = useSave();
  const place = usePlaceFields(request?.facility.id);
  if (!place.data) return null;
  const toBody = (values: Record<string, unknown>) => ({
    ...values,
    facilityId: request?.facility.id ?? values.facilityId,
    requestId: request?.id ?? null,
    checklist: toList(values.checklist),
  });
  return (
    <EntityDialog
      title="New work order"
      description={request ? `${request.reference}: ${request.title}` : undefined}
      submitLabel="Open work order"
      schema={formSchema(
        {
          ...orderShape,
          facilityId: z.string().nullable(),
          kind: z.string(),
          roomId: z.string().nullable(),
          assetId: z.string().nullable(),
          bedId: z.string().nullable(),
          vehicleId: z.string().nullable(),
          area: z.string(),
          checklist: z.string(),
        },
        createWorkOrderSchema,
        toBody,
      )}
      fields={[
        ...(request ? [] : [place.facility]),
        { name: 'title', label: 'Work to be done' },
        { name: 'kind', label: 'Kind', type: 'select', options: choices(WORK_ORDER_KINDS) },
        {
          name: 'priority',
          label: 'Priority',
          type: 'select',
          options: choices(MAINTENANCE_PRIORITIES),
        },
        place.room,
        place.bed,
        place.asset,
        place.vehicle,
        place.area,
        { name: 'dueOn', label: 'Due', type: 'date' },
        {
          name: 'takesRoomOut',
          label: 'Take the room out of use while working',
          type: 'boolean',
          options: yesNo,
        },
        ...peopleFields(place.data),
        {
          name: 'checklist',
          label: 'Checklist',
          type: 'textarea',
          hint: 'One item per line.',
        },
      ]}
      defaults={{
        facilityId: request?.facility.id ?? place.facilityId,
        title: request?.title ?? '',
        kind: 'REPAIR',
        priority: request?.priority ?? 'NORMAL',
        roomId: request?.room?.id ?? null,
        assetId: request?.asset?.id ?? null,
        bedId: request?.bed?.id ?? null,
        vehicleId: request?.vehicle?.id ?? null,
        area: request?.area ?? '',
        dueOn: today(),
        takesRoomOut: false,
        assigneeId: null,
        contractorId: null,
        checklist: '',
      }}
      onSubmit={(values) =>
        save(
          'POST',
          '/maintenance/orders',
          toBody(values as Record<string, unknown>),
          'Work order opened.',
        )
      }
      onClose={onClose}
    />
  );
}

function ReportDialog({ onClose }: { onClose: () => void }) {
  const save = useSave();
  const place = usePlaceFields();
  if (!place.data) return null;
  return (
    <EntityDialog
      title="Report a maintenance problem"
      description="For anything dangerous or urgent, also tell someone straight away."
      submitLabel="Send report"
      schema={formSchema(
        {
          facilityId: z.string().nullable(),
          title: z.string(),
          description: z.string(),
          priority: z.string(),
          roomId: z.string().nullable(),
          assetId: z.string().nullable(),
          bedId: z.string().nullable(),
          area: z.string(),
        },
        maintenanceRequestSchema,
      )}
      fields={[
        place.facility,
        { name: 'title', label: 'What is wrong' },
        { name: 'description', label: 'Details', type: 'textarea' },
        {
          name: 'priority',
          label: 'Priority',
          type: 'select',
          options: choices(MAINTENANCE_PRIORITIES),
        },
        place.room,
        place.bed,
        place.asset,
        place.area,
      ]}
      defaults={{
        facilityId: place.facilityId,
        title: '',
        description: '',
        priority: 'NORMAL',
        roomId: null,
        assetId: null,
        bedId: null,
        area: '',
      }}
      onSubmit={(body) => save('POST', '/maintenance/requests', body, 'Report sent.')}
      onClose={onClose}
    />
  );
}

export function MaintenanceRequestsPage() {
  const { can, href } = useUser();
  const save = useSave();
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState<
    | { kind: 'report' }
    | { kind: 'order'; request: MaintenanceRequestEntry }
    | { kind: 'answer'; request: MaintenanceRequestEntry; decision: 'DECLINED' | 'CANCELLED' }
    | null
  >(null);
  const close = () => setOpen(null);
  return (
    <>
      <ResourceList<MaintenanceRequestEntry>
        title="Maintenance requests"
        path="maintenance/requests"
        searchLabel="Search requests"
        filters={{ status }}
        filterControls={
          <FilterSelect
            label="Status"
            value={status}
            onChange={setStatus}
            all="Any status"
            options={choices(MAINTENANCE_REQUEST_STATUSES)}
          />
        }
        create={
          can('maintenance.request')
            ? { label: 'Report a problem', onClick: () => setOpen({ kind: 'report' }) }
            : undefined
        }
        renderItem={(request) => (
          <div className="grid w-full gap-2 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium">
                  {request.reference}: {request.title}
                </p>
                <p>{request.description}</p>
                <p className="text-muted-foreground">
                  {request.requestedBy} · {request.facility.name}
                  {request.room && ` · room ${request.room.name}`}
                  {request.asset && ` · ${request.asset.name}`}
                  {request.bed && ` · ${request.bed.name}`}
                  {request.vehicle && ` · ${request.vehicle.name}`}
                  {request.area && ` · ${request.area}`} · {formatDateTime(request.createdAt)}
                </p>
                {request.decisionNote && <p>Note: {request.decisionNote}</p>}
                {request.workOrder && (
                  <Link
                    href={`${href('work-orders')}/${request.workOrder.id}`}
                    className="inline-flex min-h-11 items-center font-medium text-primary underline"
                  >
                    {request.workOrder.reference} ·{' '}
                    {humanise(request.workOrder.status).toLowerCase()}
                  </Link>
                )}
              </div>
              <span className="flex flex-wrap gap-2">
                <State value={request.priority} />
                <State value={request.status} />
              </span>
            </div>
            {request.status === 'OPEN' && (
              <div className="flex flex-wrap gap-2">
                {can('maintenance.manage') && (
                  <>
                    <Button
                      variant="secondary"
                      aria-label={`Open work order: ${request.reference}`}
                      onClick={() => setOpen({ kind: 'order', request })}
                    >
                      Open work order
                    </Button>
                    <Button
                      variant="secondary"
                      aria-label={`Decline: ${request.reference}`}
                      onClick={() => setOpen({ kind: 'answer', request, decision: 'DECLINED' })}
                    >
                      Decline
                    </Button>
                  </>
                )}
                {request.requestedByMe && (
                  <Button
                    variant="secondary"
                    aria-label={`Withdraw: ${request.reference}`}
                    onClick={() => setOpen({ kind: 'answer', request, decision: 'CANCELLED' })}
                  >
                    Withdraw
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      />
      {open?.kind === 'report' && <ReportDialog onClose={close} />}
      {open?.kind === 'order' && <NewOrderDialog request={open.request} onClose={close} />}
      {open?.kind === 'answer' && (
        <EntityDialog
          title={open.decision === 'DECLINED' ? 'Decline request' : 'Withdraw request'}
          description={open.request.reference}
          submitLabel="Confirm"
          schema={answerRequestSchema}
          fields={[{ name: 'note', label: 'Reason', type: 'textarea' }]}
          defaults={{ decision: open.decision, note: '', version: open.request.version }}
          onSubmit={(body) =>
            save(
              'POST',
              `/maintenance/requests/${open.request.id}/answer`,
              body,
              'Request updated.',
            )
          }
          onClose={close}
        />
      )}
    </>
  );
}

export function WorkOrdersPage() {
  const { can, href } = useUser();
  const [state, setState] = useState('open');
  const [creating, setCreating] = useState(false);
  return (
    <>
      <ResourceList<WorkOrderEntry>
        title="Work orders"
        path="maintenance/orders"
        searchLabel="Search work orders"
        filters={{ state }}
        filterControls={
          <FilterSelect
            label="Show"
            value={state}
            onChange={setState}
            all="All work"
            options={[
              { value: 'open', label: 'Not finished' },
              { value: 'overdue', label: 'Overdue' },
              { value: 'mine', label: 'Assigned to me' },
            ]}
          />
        }
        create={
          can('maintenance.manage')
            ? { label: 'New work order', onClick: () => setCreating(true) }
            : undefined
        }
        renderItem={(order) => (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <Link
                href={`${href('work-orders')}/${order.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {order.reference}: {order.title}
              </Link>
              <p className="text-muted-foreground">
                {humanise(order.kind)} · due {formatDay(order.dueOn)} · {order.facility.name}
                {order.room && ` · room ${order.room.name}`}
                {order.asset && ` · ${order.asset.name}`}
                {order.bed && ` · ${order.bed.name}`}
                {order.vehicle && ` · ${order.vehicle.name}`}
                {order.area && ` · ${order.area}`}
                {order.assignee && ` · ${order.assignee.name}`}
              </p>
            </div>
            <span className="flex flex-wrap gap-2">
              {order.overdue && <Badge tone="danger">Overdue</Badge>}
              <State value={order.priority} />
              <State value={order.status} />
            </span>
          </div>
        )}
      />
      {creating && <NewOrderDialog onClose={() => setCreating(false)} />}
    </>
  );
}

type Step = 'edit' | 'start' | 'hold' | 'cancel' | 'complete' | 'accept' | 'reject' | 'cost';

function StepDialog({
  step,
  order,
  onClose,
}: {
  step: Step;
  order: WorkOrderDetail;
  onClose: () => void;
}) {
  const save = useSave();
  const options = useOptions();
  const base = `/maintenance/orders/${order.id}`;
  const { version } = order;
  const description = `${order.reference}: ${order.title}`;
  if (step === 'edit') {
    if (!options.data) return null;
    return (
      <EntityDialog
        title="Edit work order"
        description={description}
        submitLabel="Save work order"
        schema={formSchema({ ...orderShape, version: z.number() }, updateWorkOrderSchema)}
        fields={[
          { name: 'title', label: 'Work to be done' },
          {
            name: 'priority',
            label: 'Priority',
            type: 'select',
            options: choices(MAINTENANCE_PRIORITIES),
          },
          { name: 'dueOn', label: 'Due', type: 'date' },
          ...(order.room && order.status === 'OPEN'
            ? [
                {
                  name: 'takesRoomOut',
                  label: 'Take the room out of use while working',
                  type: 'boolean' as const,
                  options: yesNo,
                },
              ]
            : []),
          ...peopleFields(options.data),
        ]}
        defaults={{
          title: order.title,
          priority: order.priority,
          dueOn: order.dueOn,
          takesRoomOut: order.takesRoomOut,
          assigneeId: order.assignee?.id ?? null,
          contractorId: order.contractor?.id ?? null,
          version,
        }}
        onSubmit={(body) => save('PUT', base, body, 'Work order saved.')}
        onClose={onClose}
      />
    );
  }
  if (step === 'start' || step === 'hold' || step === 'cancel') {
    const status = { start: 'IN_PROGRESS', hold: 'ON_HOLD', cancel: 'CANCELLED' }[step];
    const title = { start: 'Start work', hold: 'Put on hold', cancel: 'Cancel work' }[step];
    return (
      <EntityDialog
        title={title}
        description={description}
        submitLabel="Confirm"
        schema={workOrderStepSchema}
        fields={[{ name: 'note', label: step === 'start' ? 'Note' : 'Reason', type: 'textarea' }]}
        defaults={{ status, note: '', version }}
        onSubmit={(body) => save('POST', `${base}/step`, body, 'Work order updated.')}
        onClose={onClose}
      />
    );
  }
  if (step === 'complete') {
    return (
      <RowsDialog
        title="Complete work"
        description={`${description}. Someone else then verifies it.`}
        submitLabel="Record completion"
        rowName="Check"
        rowLabels={order.checks.map((check) => check.label)}
        fields={[
          { name: 'outcome', label: 'What was done' },
          ...(order.asset
            ? [
                {
                  name: 'condition',
                  label: 'Condition of the asset now',
                  type: 'select' as const,
                  placeholder: 'Unchanged',
                  options: choices(ASSET_CONDITIONS),
                },
              ]
            : []),
        ]}
        columns={[
          {
            name: 'result',
            label: 'Result',
            type: 'select',
            placeholder: 'Choose',
            options: choices(CHECK_RESULTS),
          },
          { name: 'note', label: 'Note' },
        ]}
        rows={order.checks.map(() => ({}))}
        schema={completeWorkOrderSchema}
        toBody={(head, rows) => ({
          outcome: head.outcome ?? '',
          condition: head.condition ?? '',
          version,
          checks: order.checks.map((check, index) => ({
            position: check.position,
            result: rows[index]!.result ?? '',
            note: rows[index]!.note ?? '',
          })),
        })}
        onSubmit={(body) => save('POST', `${base}/completion`, body, 'Work completed.')}
        onClose={onClose}
      />
    );
  }
  if (step === 'cost') {
    return (
      <EntityDialog
        title="Record a cost"
        description={`${description}. For the maintenance record; finance records the payment.`}
        submitLabel="Save cost"
        schema={formSchema(
          { description: z.string(), amount: z.number().nullable(), currency: z.string() },
          workOrderCostSchema,
        )}
        fields={[
          { name: 'description', label: 'What for' },
          { name: 'amount', label: 'Amount', type: 'number' },
          { name: 'currency', label: 'Currency', hint: 'Three letters, for example LKR.' },
        ]}
        defaults={{ description: '', amount: null, currency: order.costs[0]?.currency ?? '' }}
        onSubmit={(body) => save('POST', `${base}/costs`, body, 'Cost recorded.')}
        onClose={onClose}
      />
    );
  }
  const accepted = step === 'accept';
  return (
    <EntityDialog
      title={accepted ? 'Verify completed work' : 'Send back'}
      description={description}
      submitLabel={accepted ? 'Confirm the work' : 'Send back'}
      schema={verifyWorkOrderSchema}
      fields={[{ name: 'note', label: accepted ? 'Note' : 'What is wrong', type: 'textarea' }]}
      defaults={{ accepted, note: '', version }}
      onSubmit={(body) => save('POST', `${base}/verification`, body, 'Verification recorded.')}
      onClose={onClose}
    />
  );
}

export function WorkOrderView({ order }: { order: WorkOrderDetail }) {
  const { can } = useUser();
  const [step, setStep] = useState<Step | null>(null);
  const manages = can('maintenance.manage');
  const open = ['OPEN', 'IN_PROGRESS', 'ON_HOLD'].includes(order.status);
  const button = (next: Step, label: string) => (
    <Button variant="secondary" onClick={() => setStep(next)}>
      {label}
    </Button>
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <PageTitle title={`Work order ${order.reference}`} description={order.title} />
        <State value={order.status} />
      </div>
      <div className="flex flex-wrap gap-2">
        {manages && open && (
          <>
            {order.status !== 'IN_PROGRESS' && button('start', 'Start work')}
            {order.status === 'IN_PROGRESS' && button('complete', 'Complete work')}
            {order.status === 'IN_PROGRESS' && button('hold', 'Put on hold')}
            {button('edit', 'Edit')}
            {button('cancel', 'Cancel work')}
          </>
        )}
        {order.mayVerify && (
          <>
            {button('accept', 'Verify work')}
            {button('reject', 'Send back')}
          </>
        )}
        {manages && order.status !== 'CANCELLED' && button('cost', 'Record cost')}
      </div>
      <Panel title="Details">
        <Facts
          items={[
            ['Facility', order.facility.name],
            ['Kind', humanise(order.kind)],
            ['Priority', humanise(order.priority)],
            ['Due', formatDay(order.dueOn)],
            ['Room', order.room?.name ?? 'None'],
            ['Asset', order.asset?.name ?? 'None'],
            ['Bed', order.bed?.name ?? 'None'],
            ['Vehicle', order.vehicle?.name ?? 'None'],
            ['Building area', order.area ?? 'None'],
            ['Room out of use while working', order.takesRoomOut ? 'Yes' : 'No'],
            ['Technician', order.assignee?.name ?? 'Not assigned'],
            ['Contractor', order.contractor?.name ?? 'None'],
            [
              'Requested by',
              order.request
                ? `${order.request.requestedBy} (${order.request.reference})`
                : 'No request',
            ],
            ['Outcome', order.outcome ?? 'Not yet'],
            ['Completed by', order.completedBy ?? 'Not yet'],
            ['Verified by', order.verifiedBy ?? 'Not yet'],
          ]}
        />
      </Panel>
      {order.checks.length > 0 && (
        <Panel title="Checklist">
          <ul aria-label="Checklist" className="divide-y text-sm">
            {order.checks.map((check) => (
              <li key={check.position} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  {check.label}
                  {check.note && ` · ${check.note}`}
                </span>
                <span className="font-medium">
                  {check.result ? humanise(check.result) : 'Not answered'}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel title="Costs">
        {order.costs.length === 0 ? (
          <EmptyState title="No cost recorded" />
        ) : (
          <ul aria-label="Costs" className="divide-y text-sm">
            {order.costs.map((cost) => (
              <li key={cost.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  {cost.description} · {cost.by}
                </span>
                <span className="font-medium">
                  {cost.currency} {cost.amount}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="History">
        <ol aria-label="Work history" className="divide-y text-sm">
          {order.events.map((event) => (
            <li key={event.id} className="py-2">
              <p className="font-medium">{humanise(event.status)}</p>
              {event.note && <p>{event.note}</p>}
              <p className="text-muted-foreground">
                {event.by} · {formatDateTime(event.at)}
              </p>
            </li>
          ))}
        </ol>
      </Panel>
      {step && <StepDialog step={step} order={order} onClose={() => setStep(null)} />}
    </>
  );
}

const assetShape = {
  tag: z.string(),
  name: z.string(),
  category: z.string(),
  serialNumber: z.string(),
  roomId: z.string().nullable(),
  location: z.string(),
  supplierId: z.string().nullable(),
  purchasedOn: z.string(),
  purchaseCost: z.number().nullable(),
  currency: z.string(),
  warrantyExpiresOn: z.string(),
  condition: z.string(),
  note: z.string(),
  assignedTo: z.string(),
};

function AssetDialog({ asset, onClose }: { asset?: AssetEntry; onClose: () => void }) {
  const save = useSave();
  const place = usePlaceFields(asset?.facility.id);
  if (!place.data) return null;
  const defaults = {
    tag: asset?.tag ?? '',
    name: asset?.name ?? '',
    category: asset?.category ?? 'OTHER',
    serialNumber: asset?.serialNumber ?? '',
    roomId: asset?.room?.id ?? null,
    location: asset?.location ?? '',
    supplierId: asset?.supplier?.id ?? null,
    purchasedOn: asset?.purchasedOn ?? '',
    purchaseCost: asset?.purchaseCost ? Number(asset.purchaseCost) : null,
    currency: asset?.currency ?? '',
    warrantyExpiresOn: asset?.warrantyExpiresOn ?? '',
    condition: asset?.condition ?? 'GOOD',
    note: asset?.note ?? '',
    assignedTo: asset?.assignedTo ?? '',
  };
  return (
    <EntityDialog
      title={asset ? 'Edit asset' : 'Register an asset'}
      submitLabel="Save asset"
      schema={
        asset
          ? formSchema({ ...assetShape, version: z.number() }, updateAssetSchema)
          : formSchema({ ...assetShape, facilityId: z.string().nullable() }, createAssetSchema)
      }
      fields={[
        ...(asset ? [] : [place.facility]),
        { name: 'tag', label: 'Asset tag', hint: 'Printed on the item and in its QR code.' },
        { name: 'name', label: 'Name' },
        { name: 'category', label: 'Category', type: 'select', options: choices(ASSET_CATEGORIES) },
        {
          name: 'condition',
          label: 'Condition',
          type: 'select',
          options: choices(ASSET_CONDITIONS),
        },
        { name: 'serialNumber', label: 'Serial number' },
        place.room,
        { name: 'location', label: 'Other location' },
        { name: 'assignedTo', label: 'Assigned to (person or department)' },
        {
          name: 'supplierId',
          label: 'Supplier',
          type: 'select',
          placeholder: 'Not recorded',
          options: place.data.suppliers.map((s) => ({ value: s.id, label: s.name })),
        },
        { name: 'purchasedOn', label: 'Purchased on', type: 'date' },
        { name: 'purchaseCost', label: 'Purchase cost', type: 'number' },
        { name: 'currency', label: 'Currency' },
        { name: 'warrantyExpiresOn', label: 'Warranty ends', type: 'date' },
        { name: 'note', label: 'Note', type: 'textarea' },
      ]}
      defaults={
        asset
          ? { ...defaults, version: asset.version }
          : { ...defaults, facilityId: place.facilityId }
      }
      onSubmit={(body) =>
        save(
          asset ? 'PUT' : 'POST',
          asset ? `/assets/${asset.id}` : '/assets',
          body,
          'Asset saved.',
        )
      }
      onClose={onClose}
    />
  );
}

export function AssetsPage() {
  const { can, href } = useUser();
  const [state, setState] = useState('current');
  const [adding, setAdding] = useState(false);
  return (
    <>
      <ResourceList<AssetEntry>
        title="Asset register"
        path="assets"
        searchLabel="Search by tag, name or serial number"
        filters={{ state }}
        filterControls={
          <FilterSelect
            label="Show"
            value={state}
            onChange={setState}
            all="In use"
            options={[
              { value: 'attention', label: 'Needs attention' },
              { value: 'retired', label: 'Retired' },
            ]}
          />
        }
        create={
          can('assets.manage')
            ? { label: 'Register asset', onClick: () => setAdding(true) }
            : undefined
        }
        renderItem={(asset) => (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <Link
                href={`${href('assets')}/${asset.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {asset.name} ({asset.tag})
              </Link>
              <p className="text-muted-foreground">
                {humanise(asset.category)} · {asset.facility.name}
                {asset.room && ` · room ${asset.room.name}`}
                {asset.location && ` · ${asset.location}`}
                {asset.warrantyExpiresOn && ` · warranty to ${formatDay(asset.warrantyExpiresOn)}`}
              </p>
            </div>
            <span className="flex flex-wrap gap-2">
              {asset.underRepair && <Badge tone="warning">Under repair</Badge>}
              {asset.retiredOn ? (
                <Badge>Retired</Badge>
              ) : (
                <State
                  value={asset.condition === 'GOOD' ? 'OK' : asset.condition}
                  label={humanise(asset.condition)}
                />
              )}
            </span>
          </div>
        )}
      />
      {adding && <AssetDialog onClose={() => setAdding(false)} />}
    </>
  );
}

export function AssetView({ asset }: { asset: AssetDetail }) {
  const { can, href } = useUser();
  const save = useSave();
  const options = useOptions();
  const place = usePlaceFields();
  const [open, setOpen] = useState<'edit' | 'move' | 'retire' | null>(null);
  const close = () => setOpen(null);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <PageTitle title={asset.name} description={`Tag ${asset.tag}`} />
        {asset.retiredOn && <Badge>Retired {formatDay(asset.retiredOn)}</Badge>}
      </div>
      {can('assets.manage') && !asset.retiredOn && (
        <div className="flex flex-wrap gap-2 print:hidden">
          <Button variant="secondary" onClick={() => setOpen('edit')}>
            Edit
          </Button>
          <Button variant="secondary" onClick={() => setOpen('move')}>
            Move
          </Button>
          <Button variant="secondary" onClick={() => setOpen('retire')}>
            Retire
          </Button>
        </div>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-[2fr_1fr]">
        <Panel title="Details">
          <Facts
            items={[
              ['Category', humanise(asset.category)],
              ['Condition', humanise(asset.condition)],
              ['Facility', asset.facility.name],
              ['Room', asset.room?.name ?? 'None'],
              ['Location', asset.location],
              ['Assigned to', asset.assignedTo ?? 'Nobody'],
              ...(asset.disposalMethod
                ? [['Disposal', humanise(asset.disposalMethod)] as [string, string]]
                : []),
              ['Serial number', asset.serialNumber],
              ['Supplier', asset.supplier?.name],
              ['Purchased', asset.purchasedOn && formatDay(asset.purchasedOn)],
              ['Cost', asset.purchaseCost && `${asset.currency} ${asset.purchaseCost}`],
              ['Warranty ends', asset.warrantyExpiresOn && formatDay(asset.warrantyExpiresOn)],
              ['Note', asset.note],
            ]}
          />
        </Panel>
        <Panel
          title="QR tag"
          action={
            <Button variant="secondary" className="print:hidden" onClick={() => window.print()}>
              Print
            </Button>
          }
        >
          <div className="grid justify-items-center gap-2">
            {/* A data URL made by the server; the image optimiser cannot process it. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={asset.qr}
              alt={`QR code for asset tag ${asset.tag}`}
              width={200}
              height={200}
              className="rounded bg-white p-2"
            />
            <p className="font-semibold">{asset.tag}</p>
          </div>
        </Panel>
      </div>
      <RecordDocuments
        documents={asset.documents}
        uploadPath={`/assets/${asset.id}/documents`}
        documentPath="/assets/documents"
        manages={can('assets.manage')}
      />
      <Panel title="Work on this asset">
        {asset.workOrders.length === 0 ? (
          <EmptyState title="No work recorded" />
        ) : (
          <ul aria-label="Work on this asset" className="divide-y text-sm">
            {asset.workOrders.map((order) => (
              <li key={order.id} className="flex flex-wrap items-center justify-between gap-2">
                <Link
                  href={`${href('work-orders')}/${order.id}`}
                  className="inline-flex min-h-11 items-center font-medium text-primary underline"
                >
                  {order.reference}: {order.title}
                </Link>
                <State value={order.status} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="History">
        <ol aria-label="Asset history" className="divide-y text-sm">
          {asset.events.map((event) => (
            <li key={event.id} className="py-2">
              <p className="font-medium">{humanise(event.kind)}</p>
              <p>{event.note}</p>
              <p className="text-muted-foreground">
                {event.by} · {formatDateTime(event.at)}
              </p>
            </li>
          ))}
        </ol>
      </Panel>
      {open === 'edit' && <AssetDialog asset={asset} onClose={close} />}
      {open === 'move' && options.data && (
        <EntityDialog
          title="Move asset"
          submitLabel="Move asset"
          schema={formSchema(
            {
              facilityId: z.string().nullable(),
              roomId: z.string().nullable(),
              location: z.string(),
              reason: z.string(),
              version: z.number(),
            },
            transferAssetSchema,
          )}
          fields={[
            place.facility,
            place.room,
            { name: 'location', label: 'Other location' },
            { name: 'reason', label: 'Reason' },
          ]}
          defaults={{
            facilityId: asset.facility.id,
            roomId: asset.room?.id ?? null,
            location: asset.location ?? '',
            reason: '',
            version: asset.version,
          }}
          onSubmit={(body) => save('POST', `/assets/${asset.id}/transfer`, body, 'Asset moved.')}
          onClose={close}
        />
      )}
      {open === 'retire' && (
        <EntityDialog
          title="Retire asset"
          description="The record is kept. Its routine maintenance stops."
          submitLabel="Retire asset"
          schema={retireAssetSchema}
          fields={[
            {
              name: 'disposalMethod',
              label: 'What happens to it',
              type: 'select',
              options: choices(DISPOSAL_METHODS),
            },
            { name: 'reason', label: 'Reason', type: 'textarea' },
          ]}
          defaults={{ disposalMethod: 'SCRAPPED', reason: '', version: asset.version }}
          onSubmit={(body) =>
            save('POST', `/assets/${asset.id}/retirement`, body, 'Asset retired.')
          }
          onClose={close}
        />
      )}
    </>
  );
}

const scheduleShape = {
  title: z.string(),
  kind: z.string(),
  roomId: z.string().nullable(),
  assetId: z.string().nullable(),
  everyDays: z.number().nullable(),
  nextDueOn: z.string(),
  checklist: z.string(),
};
const scheduleBody = (values: Record<string, unknown>) => ({
  ...values,
  checklist: toList(values.checklist),
});

function Schedules() {
  const { can } = useUser();
  const manages = can('maintenance.manage');
  const save = useSave();
  const schedules = useRecords<ScheduleEntry[]>('maintenance/schedules');
  const [open, setOpen] = useState<{ schedule?: ScheduleEntry } | null>(null);
  const schedule = open?.schedule;
  const place = usePlaceFields(schedule?.facility.id);
  const defaults = {
    title: schedule?.title ?? '',
    kind: schedule?.kind ?? 'PREVENTIVE',
    roomId: schedule?.room?.id ?? null,
    assetId: schedule?.asset?.id ?? null,
    everyDays: schedule?.everyDays ?? 30,
    nextDueOn: schedule?.nextDueOn ?? today(),
    checklist: schedule?.checklist.join('\n') ?? '',
  };
  return (
    <div className="grid gap-3">
      {manages && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setOpen({})}>Add routine</Button>
          <ActionButton
            label="Open work for due routines"
            path="/maintenance/due-work"
            message="Work orders opened for routines that are due."
          />
        </div>
      )}
      <RecordList title="Routines" query={schedules} empty="No routine set up">
        {(row) => (
          <>
            <div className="min-w-0">
              <p className="font-medium">{row.title}</p>
              <p className="text-muted-foreground">
                {humanise(row.kind)} every {row.everyDays} days · next {formatDay(row.nextDueOn)} ·{' '}
                {row.facility.name}
                {row.asset && ` · ${row.asset.name}`}
                {row.room && ` · room ${row.room.name}`}
              </p>
            </div>
            <span className="flex items-center gap-2">
              {row.due && <Badge tone="warning">Due</Badge>}
              {!row.active && <Badge>Stopped</Badge>}
              {manages && (
                <Button
                  variant="secondary"
                  aria-label={`Edit routine: ${row.title}`}
                  onClick={() => setOpen({ schedule: row })}
                >
                  Edit
                </Button>
              )}
            </span>
          </>
        )}
      </RecordList>
      {open && place.data && (
        <EntityDialog
          title={schedule ? 'Edit routine' : 'Add routine'}
          submitLabel="Save routine"
          schema={
            schedule
              ? formSchema(
                  { ...scheduleShape, active: z.boolean(), version: z.number() },
                  updateScheduleSchema,
                  scheduleBody,
                )
              : formSchema(
                  { ...scheduleShape, facilityId: z.string().nullable() },
                  createScheduleSchema,
                  scheduleBody,
                )
          }
          fields={[
            ...(schedule ? [] : [place.facility]),
            { name: 'title', label: 'Routine' },
            { name: 'kind', label: 'Kind', type: 'select', options: choices(WORK_ORDER_KINDS) },
            place.room,
            place.asset,
            { name: 'everyDays', label: 'Repeat every (days)', type: 'number' },
            { name: 'nextDueOn', label: 'Next due', type: 'date' },
            { name: 'checklist', label: 'Checklist', type: 'textarea', hint: 'One item per line.' },
            ...(schedule
              ? [{ name: 'active', label: 'Running', type: 'boolean' as const, options: yesNo }]
              : []),
          ]}
          defaults={
            schedule
              ? { ...defaults, active: schedule.active, version: schedule.version }
              : { ...defaults, facilityId: place.facilityId }
          }
          onSubmit={(values) =>
            save(
              schedule ? 'PUT' : 'POST',
              schedule ? `/maintenance/schedules/${schedule.id}` : '/maintenance/schedules',
              scheduleBody(values as Record<string, unknown>),
              'Routine saved.',
            )
          }
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

const contractorShape = {
  name: z.string(),
  trade: z.string(),
  phone: z.string(),
  email: z.string(),
};

function Contractors() {
  const { can } = useUser();
  const manages = can('maintenance.manage');
  const save = useSave();
  const contractors = useRecords<ContractorEntry[]>('maintenance/contractors');
  const [open, setOpen] = useState<{ contractor?: ContractorEntry } | null>(null);
  const contractor = open?.contractor;
  const defaults = {
    name: contractor?.name ?? '',
    trade: contractor?.trade ?? '',
    phone: contractor?.phone ?? '',
    email: contractor?.email ?? '',
  };
  return (
    <div className="grid gap-3">
      {manages && (
        <Button className="justify-self-start" onClick={() => setOpen({})}>
          Add contractor
        </Button>
      )}
      <RecordList title="Contractor list" query={contractors} empty="No contractor recorded">
        {(row) => (
          <>
            <div>
              <p className="font-medium">{row.name}</p>
              <p className="text-muted-foreground">
                {[row.trade, row.phone, row.email].filter(Boolean).join(' · ')}
              </p>
            </div>
            <span className="flex items-center gap-2">
              {!row.active && <Badge>Not used</Badge>}
              {manages && (
                <Button
                  variant="secondary"
                  aria-label={`Edit contractor: ${row.name}`}
                  onClick={() => setOpen({ contractor: row })}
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
          title={contractor ? 'Edit contractor' : 'Add contractor'}
          submitLabel="Save contractor"
          schema={
            contractor
              ? formSchema(
                  { ...contractorShape, active: z.boolean(), version: z.number() },
                  updateContractorSchema,
                )
              : formSchema(contractorShape, createContractorSchema)
          }
          fields={[
            { name: 'name', label: 'Name' },
            { name: 'trade', label: 'Trade' },
            { name: 'phone', label: 'Phone', type: 'tel' },
            { name: 'email', label: 'Email', type: 'email' },
            ...(contractor
              ? [{ name: 'active', label: 'In use', type: 'boolean' as const, options: yesNo }]
              : []),
          ]}
          defaults={
            contractor
              ? { ...defaults, active: contractor.active, version: contractor.version }
              : defaults
          }
          onSubmit={(body) =>
            save(
              contractor ? 'PUT' : 'POST',
              contractor ? `/maintenance/contractors/${contractor.id}` : '/maintenance/contractors',
              body,
              'Contractor saved.',
            )
          }
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

export function PlanningPage() {
  return (
    <div className="grid gap-4">
      <PageTitle
        title="Maintenance planning"
        description="Routine servicing and inspections, and the contractors who help."
      />
      <Tabs
        label="Maintenance planning"
        tabs={[
          { key: 'routines', label: 'Routines', content: <Schedules /> },
          { key: 'contractors', label: 'Contractors', content: <Contractors /> },
        ]}
      />
    </div>
  );
}
