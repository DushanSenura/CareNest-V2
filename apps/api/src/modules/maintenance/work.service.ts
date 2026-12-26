/**
 * Maintenance requests, work orders, routines and contractors. Work is verified by someone other
 * than whoever completed it, and a room taken out of use is returned when no work holds it.
 */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  ContractorEntry,
  MaintenanceOptions,
  MaintenanceReport,
  MaintenanceRequestEntry,
  MaintenanceSummary,
  ScheduleEntry,
  WorkOrderDetail,
  WorkOrderEntry,
} from '@carenest/types';
import type {
  AnswerRequestInput,
  CompleteWorkOrderInput,
  CreateContractorInput,
  CreateScheduleInput,
  CreateWorkOrderInput,
  DateRange,
  MaintenanceQuery,
  MaintenanceRequestInput,
  UpdateContractorInput,
  UpdateScheduleInput,
  UpdateWorkOrderInput,
  VerifyWorkOrderInput,
  WorkOrderCostInput,
  WorkOrderQuery,
  WorkOrderStepInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { MaintenanceRequestStatus, WorkOrderStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { CareAccess, named, residentName, rule } from '../care/common.js';
import { invalid } from '../hr/common.js';
import { StaffDirectory } from '../incidents/staff.js';
import { lock, organizationOf, ownFacilities, ownFacility } from '../residents/facility.js';
import { fromDate, namesOf, nextReference, toDate } from '../residents/records.js';

const facility = { select: { id: true, name: true } } as const;
const place = {
  facility,
  room: { select: { id: true, number: true } },
  asset: { select: { id: true, name: true, tag: true } },
} as const;
/** Requests and orders can also name a bed; routines cannot. */
const workPlace = {
  ...place,
  bed: { select: { id: true, label: true, room: { select: { number: true } } } },
} as const;
const bedRef = (bed: { id: string; label: string; room: { number: string } } | null) =>
  bed ? { id: bed.id, name: `Room ${bed.room.number}, bed ${bed.label}` } : null;
const vehicleRef = (vehicle: { id: string; name: string; registration: string } | null) =>
  vehicle ? { id: vehicle.id, name: `${vehicle.name} (${vehicle.registration})` } : null;
const roomRef = (room: { id: string; number: string } | null) =>
  room ? { id: room.id, name: room.number } : null;
const assetRef = (asset: { id: string; name: string; tag: string } | null) =>
  asset ? { id: asset.id, name: `${asset.name} (${asset.tag})` } : null;

const orderInclude = {
  ...workPlace,
  vehicle: { select: { id: true, name: true, registration: true } },
  contractor: { select: { id: true, name: true } },
} satisfies Prisma.WorkOrderInclude;
type OrderRow = Prisma.WorkOrderGetPayload<{ include: typeof orderInclude }>;

const OPEN: WorkOrderStatus[] = ['OPEN', 'IN_PROGRESS', 'ON_HOLD'];
/** Work in these states keeps a room it took out of use. */
const HOLDING: WorkOrderStatus[] = ['IN_PROGRESS', 'ON_HOLD', 'COMPLETED'];
const ROOM_MARK = 'Out of use for maintenance';

@Injectable()
export class WorkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
    private readonly staff: StaffDirectory,
  ) {}

  private record(
    actor: Principal,
    action: string,
    resourceType: string,
    id: string,
    facilityId: string | null,
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
    metadata?: Record<string, string | null>,
  ) {
    return this.access.record(
      actor,
      action,
      resourceType,
      id,
      { organizationId: organizationOf(actor), facilityId: facilityId as string },
      meta,
      tx,
      metadata,
      'MAINTENANCE',
    );
  }

  private runs(actor: Principal) {
    return actor.permissions.has('maintenance.read') || actor.permissions.has('maintenance.manage');
  }

  private async facilityIds(actor: Principal) {
    return (await ownFacilities(this.prisma, actor)).map((row) => row.id);
  }

  async options(actor: Principal): Promise<MaintenanceOptions> {
    const organizationId = organizationOf(actor);
    const facilities = await ownFacilities(this.prisma, actor);
    const ids = facilities.map((row) => row.id);
    const runs = this.runs(actor) || actor.permissions.has('assets.read');
    const [beds, vehicles] = await Promise.all([
      this.prisma.bed.findMany({
        where: { room: { facilityId: { in: ids } }, archivedAt: null },
        select: { id: true, label: true, roomId: true, room: true },
        orderBy: [{ room: { number: 'asc' } }, { label: 'asc' }],
        take: 2000,
      }),
      this.prisma.vehicle.findMany({
        where: { facilityId: { in: ids }, status: { not: 'RETIRED' } },
        orderBy: { name: 'asc' },
      }),
    ]);
    const [rooms, assets, contractors, suppliers, staff] = await Promise.all([
      this.prisma.room.findMany({
        where: { facilityId: { in: ids } },
        select: { id: true, number: true, facilityId: true },
        orderBy: { number: 'asc' },
      }),
      this.prisma.asset.findMany({
        where: { facilityId: { in: ids }, retiredOn: null },
        select: { id: true, name: true, tag: true, facilityId: true },
        orderBy: { name: 'asc' },
        take: 2000,
      }),
      runs
        ? this.prisma.contractor.findMany({
            where: { organizationId, active: true },
            select: { id: true, name: true },
            orderBy: { name: 'asc' },
          })
        : [],
      actor.permissions.has('assets.manage')
        ? this.prisma.supplier.findMany({
            where: { organizationId, active: true },
            select: { id: true, name: true },
            orderBy: { name: 'asc' },
          })
        : [],
      actor.permissions.has('maintenance.manage')
        ? this.prisma.user.findMany({
            where: this.staff.where(
              organizationId,
              actor.scope.facilityId ?? null,
              'maintenance.manage',
            ),
            select: { ...named.select, assignments: { select: { facilityId: true } } },
          })
        : [],
    ]);
    return {
      facilities: facilities.map(({ id, name, today }) => ({ id, name, today })),
      rooms: rooms.map((row) => ({ id: row.id, name: row.number, facilityId: row.facilityId })),
      assets: assets.map((row) => ({
        id: row.id,
        name: `${row.name} (${row.tag})`,
        facilityId: row.facilityId,
      })),
      beds: beds.map((row) => ({
        id: row.id,
        name: `Room ${row.room.number}, bed ${row.label}`,
        roomId: row.roomId,
        facilityId: row.room.facilityId,
      })),
      vehicles: vehicles.map((row) => ({
        id: row.id,
        name: `${row.name} (${row.registration})`,
        facilityId: row.facilityId,
      })),
      contractors,
      suppliers,
      staff: staff.map((row) => ({
        ...residentName(row),
        facilityId: row.assignments[0]?.facilityId ?? null,
      })),
    };
  }

  /** A bed says which room it is in. */
  private async roomOf(
    tx: Prisma.TransactionClient,
    input: { roomId?: string | null; bedId?: string | null },
  ) {
    if (input.roomId) return input.roomId;
    if (!input.bedId) return null;
    return (await tx.bed.findUniqueOrThrow({ where: { id: input.bedId } })).roomId;
  }

  private async assertPlace(
    tx: Prisma.TransactionClient,
    facilityId: string,
    input: {
      roomId?: string | null;
      assetId?: string | null;
      bedId?: string | null;
      vehicleId?: string | null;
    },
  ) {
    if (input.bedId) {
      const bed = await tx.bed.findFirst({
        where: { id: input.bedId, archivedAt: null, room: { facilityId } },
      });
      if (!bed || (input.roomId && bed.roomId !== input.roomId)) {
        throw invalid('bedId', 'Choose a bed of this room and facility.');
      }
    }
    if (
      input.vehicleId &&
      !(await tx.vehicle.count({ where: { id: input.vehicleId, facilityId } }))
    ) {
      throw invalid('vehicleId', 'Choose a vehicle of this facility.');
    }
    if (input.roomId && !(await tx.room.count({ where: { id: input.roomId, facilityId } }))) {
      throw invalid('roomId', 'Choose a room of this facility.');
    }
    if (
      input.assetId &&
      !(await tx.asset.count({ where: { id: input.assetId, facilityId, retiredOn: null } }))
    ) {
      throw invalid('assetId', 'Choose an asset of this facility.');
    }
  }

  // Requests

  async requests(actor: Principal, query: MaintenanceQuery) {
    const where: Prisma.MaintenanceRequestWhereInput = {
      facilityId: { in: await this.facilityIds(actor) },
      // Someone who only reports faults sees their own reports.
      requestedById: this.runs(actor) ? undefined : actor.userId,
      status: query.status as MaintenanceRequestStatus | undefined,
      priority: query.priority,
      ...(query.search
        ? {
            OR: [{ reference: contains(query.search) }, { title: contains(query.search) }],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.maintenanceRequest.findMany({
        where,
        include: {
          ...workPlace,
          vehicle: { select: { id: true, name: true, registration: true } },
          orders: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.maintenanceRequest.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.requestedById),
    );
    const items: MaintenanceRequestEntry[] = rows.map((row) => ({
      id: row.id,
      reference: row.reference,
      facility: row.facility,
      title: row.title,
      description: row.description,
      priority: row.priority,
      room: roomRef(row.room),
      asset: assetRef(row.asset),
      bed: bedRef(row.bed),
      vehicle: vehicleRef(row.vehicle),
      area: row.area,
      status: row.status,
      requestedBy: names(row.requestedById),
      requestedByMe: row.requestedById === actor.userId,
      decisionNote: row.decisionNote,
      workOrder: row.orders[0]
        ? {
            id: row.orders[0].id,
            reference: row.orders[0].reference,
            status: row.orders[0].status,
          }
        : null,
      createdAt: row.createdAt.toISOString(),
      version: row.version,
    }));
    return new Page(items, total, query);
  }

  async report(actor: Principal, input: MaintenanceRequestInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const own = await ownFacility(tx, actor, input.facilityId);
      await this.assertPlace(tx, own.id, input);
      const row = await tx.maintenanceRequest.create({
        data: {
          ...input,
          roomId: await this.roomOf(tx, input),
          assetId: input.assetId ?? null,
          organizationId: own.organizationId,
          reference: await nextReference(tx, own.organizationId, 'MR'),
          requestedById: actor.userId,
        },
      });
      await this.record(
        actor,
        'maintenance.requested',
        'maintenance_request',
        row.id,
        own.id,
        meta,
        tx,
      );
      return { id: row.id, reference: row.reference };
    });
  }

  async answer(actor: Principal, id: string, input: AnswerRequestInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const ids = await this.facilityIds(actor);
      if (!(await tx.maintenanceRequest.count({ where: { id, facilityId: { in: ids } } }))) {
        throw new NotFoundException('Request not found.');
      }
      await lock(tx, `maintenance_request.${id}`);
      const row = await tx.maintenanceRequest.findUniqueOrThrow({ where: { id } });
      const mine = row.requestedById === actor.userId;
      if (input.decision === 'DECLINED' && !actor.permissions.has('maintenance.manage')) {
        throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Only maintenance declines.' });
      }
      if (input.decision === 'CANCELLED' && !mine) {
        throw new NotFoundException('Request not found.');
      }
      if (row.version !== input.version) throw new ConflictException(versionConflict());
      if (row.status !== 'OPEN') throw rule('INVALID_STATE', 'That request is already handled.');
      await tx.maintenanceRequest.update({
        where: { id },
        data: { status: input.decision, decisionNote: input.note, version: { increment: 1 } },
      });
      await this.record(
        actor,
        'maintenance.request_answered',
        'maintenance_request',
        id,
        row.facilityId,
        meta,
        tx,
        { status: input.decision },
      );
    });
  }

  // Work orders

  private async presentOrders(rows: OrderRow[], actor: Principal): Promise<WorkOrderEntry[]> {
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => (row.assigneeId ? [row.assigneeId] : [])),
    );
    const places = await ownFacilities(this.prisma, actor);
    return rows.map((row) => {
      const today = places.find((p) => p.id === row.facilityId)!.today;
      return {
        id: row.id,
        reference: row.reference,
        facility: row.facility,
        title: row.title,
        kind: row.kind,
        priority: row.priority,
        room: roomRef(row.room),
        asset: assetRef(row.asset),
        bed: bedRef(row.bed),
        vehicle: vehicleRef(row.vehicle),
        area: row.area,
        assignee: row.assigneeId ? { id: row.assigneeId, name: names(row.assigneeId) } : null,
        contractor: row.contractor,
        dueOn: fromDate(row.dueOn),
        overdue: OPEN.includes(row.status) && fromDate(row.dueOn) < today,
        takesRoomOut: row.takesRoomOut,
        status: row.status,
        version: row.version,
      };
    });
  }

  /**
   * Maintenance staff see every order of their place. Others see only work arising from their own
   * requests.
   */
  private orderScope(actor: Principal, facilityIds: string[]): Prisma.WorkOrderWhereInput {
    return {
      facilityId: { in: facilityIds },
      ...(this.runs(actor) ? {} : { request: { requestedById: actor.userId } }),
    };
  }

  async orders(actor: Principal, query: WorkOrderQuery) {
    const today = await this.access.todayFor(actor);
    const where: Prisma.WorkOrderWhereInput = {
      AND: [
        this.orderScope(actor, await this.facilityIds(actor)),
        {
          status: query.status,
          kind: query.kind,
          assetId: query.assetId,
          roomId: query.roomId,
        },
        query.state === 'open' ? { status: { in: [...OPEN, 'COMPLETED'] } } : {},
        query.state === 'overdue' ? { status: { in: OPEN }, dueOn: { lt: toDate(today) } } : {},
        query.state === 'mine' ? { assigneeId: actor.userId, status: { in: OPEN } } : {},
        query.search
          ? {
              OR: [{ reference: contains(query.search) }, { title: contains(query.search) }],
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.workOrder.findMany({
        where,
        include: orderInclude,
        orderBy: [{ dueOn: query.state ? 'asc' : 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.workOrder.count({ where }),
    ]);
    return new Page(await this.presentOrders(rows, actor), total, query);
  }

  async order(actor: Principal, id: string): Promise<WorkOrderDetail> {
    const row = await this.prisma.workOrder.findFirst({
      where: { AND: [{ id }, this.orderScope(actor, await this.facilityIds(actor))] },
      include: {
        ...orderInclude,
        request: true,
        checks: { orderBy: { position: 'asc' } },
        costs: { orderBy: { createdAt: 'asc' } },
        events: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!row) throw new NotFoundException('Work order not found.');
    const [entry] = await this.presentOrders([row], actor);
    const names = await namesOf(this.prisma, [
      ...row.events.map((event) => event.userId),
      ...row.costs.map((cost) => cost.recordedById),
      ...[row.completedById, row.verifiedById, row.request?.requestedById].filter(
        (value): value is string => !!value,
      ),
    ]);
    return {
      ...entry!,
      request: row.request
        ? {
            id: row.request.id,
            reference: row.request.reference,
            requestedBy: names(row.request.requestedById),
          }
        : null,
      outcome: row.outcome,
      completedBy: row.completedById ? names(row.completedById) : null,
      verifiedBy: row.verifiedById ? names(row.verifiedById) : null,
      mayVerify: row.status === 'COMPLETED' && row.completedById !== actor.userId,
      checks: row.checks.map(({ position, label, result, note }) => ({
        position,
        label,
        result,
        note,
      })),
      costs: row.costs.map((cost) => ({
        id: cost.id,
        description: cost.description,
        amount: cost.amount.toFixed(2),
        currency: cost.currency,
        by: names(cost.recordedById),
      })),
      events: row.events.map((event) => ({
        id: event.id,
        status: event.status,
        note: event.note,
        by: names(event.userId),
        at: event.createdAt.toISOString(),
      })),
    };
  }

  private async assertPeople(
    tx: Prisma.TransactionClient,
    organizationId: string,
    facilityId: string,
    input: { assigneeId?: string | null; contractorId?: string | null },
  ) {
    if (
      input.assigneeId &&
      !(await this.staff.has(
        { organizationId, facilityId },
        input.assigneeId,
        'maintenance.manage',
      ))
    ) {
      throw invalid('assigneeId', 'Choose a technician of this facility.');
    }
    if (
      input.contractorId &&
      !(await tx.contractor.count({
        where: { id: input.contractorId, organizationId, active: true },
      }))
    ) {
      throw invalid('contractorId', 'Choose a current contractor.');
    }
  }

  private event(
    tx: Prisma.TransactionClient,
    actor: Principal,
    orderId: string,
    status: WorkOrderStatus,
    note: string | null,
  ) {
    return tx.workOrderEvent.create({ data: { orderId, status, note, userId: actor.userId } });
  }

  async createOrder(actor: Principal, input: CreateWorkOrderInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const own = await ownFacility(tx, actor, input.facilityId);
      await this.assertPlace(tx, own.id, input);
      await this.assertPeople(tx, own.organizationId, own.id, input);
      if (input.dueOn < own.today) throw invalid('dueOn', 'Choose today or later.');
      let vehicleId = input.vehicleId ?? null;
      if (input.requestId) {
        await lock(tx, `maintenance_request.${input.requestId}`);
        const request = await tx.maintenanceRequest.findFirst({
          where: { id: input.requestId, facilityId: own.id, status: 'OPEN' },
        });
        if (!request) throw invalid('requestId', 'Choose an open request of this facility.');
        vehicleId ??= request.vehicleId;
        await tx.maintenanceRequest.update({
          where: { id: request.id },
          data: { status: 'ACCEPTED', version: { increment: 1 } },
        });
      }
      const { checklist, ...fields } = input;
      const row = await tx.workOrder.create({
        data: {
          ...fields,
          requestId: input.requestId ?? null,
          roomId: await this.roomOf(tx, input),
          assetId: input.assetId ?? null,
          vehicleId,
          assigneeId: input.assigneeId ?? null,
          contractorId: input.contractorId ?? null,
          organizationId: own.organizationId,
          reference: await nextReference(tx, own.organizationId, 'WO'),
          dueOn: toDate(input.dueOn),
          createdById: actor.userId,
          checks: { create: checklist.map((label, position) => ({ label, position })) },
        },
      });
      await this.event(tx, actor, row.id, 'OPEN', null);
      await this.record(actor, 'work_order.opened', 'work_order', row.id, own.id, meta, tx);
      return { id: row.id, reference: row.reference };
    });
  }

  private async locked(
    tx: Prisma.TransactionClient,
    actor: Principal,
    id: string,
    version: number,
    allowed: WorkOrderStatus[],
  ) {
    const places = await ownFacilities(tx, actor);
    const where = {
      AND: [
        { id },
        this.orderScope(
          actor,
          places.map((p) => p.id),
        ),
      ],
    };
    if (!(await tx.workOrder.findFirst({ where }))) {
      throw new NotFoundException('Work order not found.');
    }
    await lock(tx, `work_order.${id}`);
    const row = await tx.workOrder.findUniqueOrThrow({
      where: { id },
      include: { checks: true, request: true },
    });
    if (row.version !== version) throw new ConflictException(versionConflict());
    if (!allowed.includes(row.status)) {
      throw rule('INVALID_STATE', 'That is not possible at this stage of the work.');
    }
    return { row, today: places.find((p) => p.id === row.facilityId)!.today };
  }

  async updateOrder(
    actor: Principal,
    id: string,
    { version, ...input }: UpdateWorkOrderInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const { row } = await this.locked(tx, actor, id, version, OPEN);
      await this.assertPeople(tx, row.organizationId, row.facilityId, input);
      if (input.takesRoomOut && !row.roomId) {
        throw invalid('takesRoomOut', 'This work has no room.');
      }
      if (row.status !== 'OPEN' && input.takesRoomOut !== row.takesRoomOut) {
        throw rule('WORK_STARTED', 'Whether the room is out of use is fixed once work starts.');
      }
      await tx.workOrder.update({
        where: { id },
        data: {
          ...input,
          assigneeId: input.assigneeId ?? null,
          contractorId: input.contractorId ?? null,
          dueOn: toDate(input.dueOn),
          version: { increment: 1 },
        },
      });
      await this.record(actor, 'work_order.updated', 'work_order', id, row.facilityId, meta, tx);
    });
  }

  /** Takes a room out of use, which is refused while anyone lives in it. */
  private async takeRoom(tx: Prisma.TransactionClient, roomId: string) {
    await lock(tx, `room.${roomId}`);
    const occupied = await tx.bedAllocation.count({ where: { endsOn: null, bed: { roomId } } });
    if (occupied) {
      throw rule('ROOM_OCCUPIED', 'Move the residents out before taking the room out of use.');
    }
    await tx.room.updateMany({
      where: { id: roomId, inService: true },
      data: { inService: false, note: ROOM_MARK, version: { increment: 1 } },
    });
  }

  /** Returns a room that maintenance took out, once no other work holds it. */
  private async returnRoom(tx: Prisma.TransactionClient, roomId: string, orderId: string) {
    await lock(tx, `room.${roomId}`);
    const held = await tx.workOrder.count({
      where: { id: { not: orderId }, roomId, takesRoomOut: true, status: { in: HOLDING } },
    });
    if (held) return;
    // A room taken out for another reason stays out.
    await tx.room.updateMany({
      where: { id: roomId, inService: false, note: ROOM_MARK },
      data: { inService: true, note: null, version: { increment: 1 } },
    });
  }

  async step(actor: Principal, id: string, input: WorkOrderStepInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const allowed: Record<typeof input.status, WorkOrderStatus[]> = {
        IN_PROGRESS: ['OPEN', 'ON_HOLD'],
        ON_HOLD: ['IN_PROGRESS'],
        CANCELLED: OPEN,
      };
      const { row } = await this.locked(tx, actor, id, input.version, allowed[input.status]);
      if (input.status === 'IN_PROGRESS' && row.takesRoomOut) await this.takeRoom(tx, row.roomId!);
      await tx.workOrder.update({
        where: { id },
        data: { status: input.status, version: { increment: 1 } },
      });
      if (input.status === 'CANCELLED') {
        if (row.takesRoomOut) await this.returnRoom(tx, row.roomId!, id);
        // The fault is still there, so the request is open again.
        if (row.requestId) {
          await tx.maintenanceRequest.update({
            where: { id: row.requestId },
            data: { status: 'OPEN', version: { increment: 1 } },
          });
        }
      }
      await this.event(tx, actor, id, input.status, input.note ?? null);
      await this.record(actor, 'work_order.updated', 'work_order', id, row.facilityId, meta, tx, {
        status: input.status,
      });
    });
  }

  async complete(actor: Principal, id: string, input: CompleteWorkOrderInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const { row } = await this.locked(tx, actor, id, input.version, ['IN_PROGRESS']);
      for (const check of row.checks) {
        const answer = input.checks.find((c) => c.position === check.position);
        if (!answer) throw rule('CHECKLIST_INCOMPLETE', 'Answer every item on the checklist.');
        await tx.workOrderCheck.update({
          where: { id: check.id },
          data: { result: answer.result, note: answer.note ?? null },
        });
      }
      await tx.workOrder.update({
        where: { id },
        data: {
          status: 'COMPLETED',
          outcome: input.outcome,
          completedById: actor.userId,
          completedAt: new Date(),
          version: { increment: 1 },
        },
      });
      if (row.assetId) {
        if (input.condition) {
          await tx.asset.update({
            where: { id: row.assetId },
            data: { condition: input.condition, version: { increment: 1 } },
          });
        }
        await tx.assetEvent.create({
          data: {
            assetId: row.assetId,
            kind: 'SERVICED',
            note: `${row.reference}: ${input.outcome}`.slice(0, 1000),
            userId: actor.userId,
          },
        });
      }
      await this.event(tx, actor, id, 'COMPLETED', input.outcome);
      await this.record(actor, 'work_order.completed', 'work_order', id, row.facilityId, meta, tx);
    });
  }

  async verify(actor: Principal, id: string, input: VerifyWorkOrderInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const { row } = await this.locked(tx, actor, id, input.version, ['COMPLETED']);
      if (row.completedById === actor.userId) {
        throw new ForbiddenException({
          code: 'OWN_RECORD',
          message: 'Someone else must verify work you completed.',
        });
      }
      const status = input.accepted ? 'VERIFIED' : 'IN_PROGRESS';
      await tx.workOrder.update({
        where: { id },
        data: {
          status,
          ...(input.accepted
            ? { verifiedById: actor.userId, verifiedAt: new Date() }
            : { completedById: null, completedAt: null }),
          version: { increment: 1 },
        },
      });
      if (input.accepted) {
        if (row.takesRoomOut) await this.returnRoom(tx, row.roomId!, id);
        if (row.requestId) {
          await tx.maintenanceRequest.update({
            where: { id: row.requestId },
            data: { status: 'DONE', version: { increment: 1 } },
          });
        }
      }
      await this.event(tx, actor, id, status, input.note ?? null);
      await this.record(actor, 'work_order.verified', 'work_order', id, row.facilityId, meta, tx, {
        status,
      });
    });
  }

  async addCost(actor: Principal, id: string, input: WorkOrderCostInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const ids = await this.facilityIds(actor);
      const row = await tx.workOrder.findFirst({ where: { id, facilityId: { in: ids } } });
      if (!row) throw new NotFoundException('Work order not found.');
      if (row.status === 'CANCELLED') throw rule('INVALID_STATE', 'That work was cancelled.');
      const cost = await tx.workOrderCost.create({
        data: { ...input, orderId: id, recordedById: actor.userId },
      });
      await this.record(
        actor,
        'work_order.cost_recorded',
        'work_order',
        id,
        row.facilityId,
        meta,
        tx,
      );
      return { id: cost.id };
    });
  }

  // Routines

  async schedules(actor: Principal): Promise<ScheduleEntry[]> {
    const places = await ownFacilities(this.prisma, actor);
    const rows = await this.prisma.maintenanceSchedule.findMany({
      where: { facilityId: { in: places.map((p) => p.id) } },
      include: place,
      orderBy: [{ active: 'desc' }, { nextDueOn: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id,
      facility: row.facility,
      title: row.title,
      kind: row.kind,
      room: roomRef(row.room),
      asset: assetRef(row.asset),
      everyDays: row.everyDays,
      nextDueOn: fromDate(row.nextDueOn),
      due:
        row.active && fromDate(row.nextDueOn) <= places.find((p) => p.id === row.facilityId)!.today,
      checklist: row.checklist,
      active: row.active,
      version: row.version,
    }));
  }

  async createSchedule(actor: Principal, input: CreateScheduleInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const own = await ownFacility(tx, actor, input.facilityId);
      await this.assertPlace(tx, own.id, input);
      const row = await tx.maintenanceSchedule.create({
        data: {
          ...input,
          roomId: input.roomId ?? null,
          assetId: input.assetId ?? null,
          organizationId: own.organizationId,
          nextDueOn: toDate(input.nextDueOn),
        },
      });
      await this.record(
        actor,
        'maintenance.schedule_created',
        'maintenance_schedule',
        row.id,
        own.id,
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  async updateSchedule(
    actor: Principal,
    id: string,
    { version, ...input }: UpdateScheduleInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const ids = await this.facilityIds(actor);
      const row = await tx.maintenanceSchedule.findFirst({
        where: { id, facilityId: { in: ids } },
      });
      if (!row) throw new NotFoundException('Routine not found.');
      await this.assertPlace(tx, row.facilityId, input);
      const changed = await tx.maintenanceSchedule.updateMany({
        where: { id, version },
        data: {
          ...input,
          roomId: input.roomId ?? null,
          assetId: input.assetId ?? null,
          nextDueOn: toDate(input.nextDueOn),
          version: { increment: 1 },
        },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await this.record(
        actor,
        'maintenance.schedule_updated',
        'maintenance_schedule',
        id,
        row.facilityId,
        meta,
        tx,
      );
    });
  }

  /** Opens one work order for each routine that has fallen due and has none open. */
  async openDue(actor: Principal, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const places = await ownFacilities(tx, actor);
      await lock(tx, `maintenance.due.${organizationOf(actor)}`);
      const rows = await tx.maintenanceSchedule.findMany({
        where: {
          active: true,
          OR: places.map((p) => ({ facilityId: p.id, nextDueOn: { lte: toDate(p.today) } })),
          orders: { none: { status: { in: [...OPEN, 'COMPLETED'] } } },
        },
      });
      for (const row of rows) {
        const { today } = places.find((p) => p.id === row.facilityId)!;
        const order = await tx.workOrder.create({
          data: {
            organizationId: row.organizationId,
            facilityId: row.facilityId,
            reference: await nextReference(tx, row.organizationId, 'WO'),
            title: row.title,
            kind: row.kind,
            priority: 'NORMAL',
            scheduleId: row.id,
            roomId: row.roomId,
            assetId: row.assetId,
            dueOn: row.nextDueOn,
            createdById: actor.userId,
            checks: { create: row.checklist.map((label, position) => ({ label, position })) },
          },
        });
        let next = fromDate(row.nextDueOn);
        while (next <= today) next = addDays(next, row.everyDays);
        await tx.maintenanceSchedule.update({
          where: { id: row.id },
          data: { nextDueOn: toDate(next), version: { increment: 1 } },
        });
        await this.event(tx, actor, order.id, 'OPEN', 'Opened from a routine');
        await this.record(
          actor,
          'work_order.opened',
          'work_order',
          order.id,
          row.facilityId,
          meta,
          tx,
        );
      }
      return { created: rows.length };
    });
  }

  // Contractors

  async contractors(actor: Principal): Promise<ContractorEntry[]> {
    const rows = await this.prisma.contractor.findMany({
      where: { organizationId: organizationOf(actor) },
      orderBy: [{ active: 'desc' }, { name: 'asc' }],
    });
    return rows.map(({ id, name, trade, phone, email, active, version }) => ({
      id,
      name,
      trade,
      phone,
      email,
      active,
      version,
    }));
  }

  async createContractor(actor: Principal, input: CreateContractorInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.contractor.create({
        data: { ...input, organizationId: organizationOf(actor) },
      });
      await this.record(actor, 'contractor.created', 'contractor', row.id, null, meta, tx);
      return { id: row.id };
    });
  }

  async updateContractor(
    actor: Principal,
    id: string,
    { version, ...input }: UpdateContractorInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const where = { id, organizationId: organizationOf(actor) };
      if (!(await tx.contractor.findFirst({ where }))) {
        throw new NotFoundException('Contractor not found.');
      }
      const changed = await tx.contractor.updateMany({
        where: { id, version },
        data: { ...input, version: { increment: 1 } },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'contractor.updated', 'contractor', id, null, meta, tx);
    });
  }

  // Overview

  async summary(actor: Principal): Promise<MaintenanceSummary> {
    const places = await ownFacilities(this.prisma, actor);
    const ids = places.map((p) => p.id);
    const today = places[0]?.today ?? fromDate(new Date());
    const [requests, orders, due, broken, warranties] = await this.prisma.$transaction([
      this.prisma.maintenanceRequest.findMany({
        where: { facilityId: { in: ids }, status: 'OPEN' },
        select: { priority: true },
      }),
      this.prisma.workOrder.findMany({
        where: { facilityId: { in: ids }, status: { in: [...OPEN, 'COMPLETED'] } },
        select: { status: true, priority: true, dueOn: true, assigneeId: true },
      }),
      this.prisma.maintenanceSchedule.count({
        where: { facilityId: { in: ids }, active: true, nextDueOn: { lte: toDate(today) } },
      }),
      this.prisma.asset.count({
        where: { facilityId: { in: ids }, retiredOn: null, condition: 'OUT_OF_ORDER' },
      }),
      this.prisma.asset.count({
        where: {
          facilityId: { in: ids },
          retiredOn: null,
          warrantyExpiresOn: { gte: toDate(today), lte: toDate(addDays(today, 60)) },
        },
      }),
    ]);
    const open = orders.filter((row) => OPEN.includes(row.status));
    return {
      openRequests: requests.length,
      urgent: [...requests, ...open].filter((row) => row.priority === 'URGENT').length,
      openOrders: open.length,
      overdue: open.filter((row) => fromDate(row.dueOn) < today).length,
      assignedToMe: open.filter((row) => row.assigneeId === actor.userId).length,
      awaitingVerification: orders.filter((row) => row.status === 'COMPLETED').length,
      schedulesDue: this.runs(actor) ? due : null,
      assetsOutOfOrder: broken,
      warrantiesEnding: warranties,
    };
  }

  async maintenanceReport(actor: Principal, range: DateRange): Promise<MaintenanceReport> {
    const ids = await this.facilityIds(actor);
    const between = { gte: toDate(range.from), lt: toDate(addDays(range.to, 1)) };
    const [raised, completed, costs] = await this.prisma.$transaction([
      this.prisma.maintenanceRequest.count({
        where: { facilityId: { in: ids }, createdAt: between },
      }),
      this.prisma.workOrder.findMany({
        where: { facilityId: { in: ids }, completedAt: between },
        select: { kind: true, dueOn: true, completedAt: true },
      }),
      this.prisma.workOrderCost.findMany({
        where: { order: { facilityId: { in: ids } }, createdAt: between },
        select: { amount: true, currency: true },
      }),
    ]);
    const sum = (currency: string) =>
      costs
        .filter((row) => row.currency === currency)
        .reduce((total, row) => total.add(row.amount), new Prisma.Decimal(0));
    return {
      ...range,
      raised,
      completed: completed.length,
      onTime: completed.filter((row) => fromDate(row.completedAt!) <= fromDate(row.dueOn)).length,
      byKind: [...new Set(completed.map((row) => row.kind))].sort().map((kind) => ({
        kind,
        count: completed.filter((row) => row.kind === kind).length,
      })),
      costs: [...new Set(costs.map((row) => row.currency))].sort().map((currency) => ({
        currency,
        amount: sum(currency).toFixed(2),
      })),
    };
  }
}
