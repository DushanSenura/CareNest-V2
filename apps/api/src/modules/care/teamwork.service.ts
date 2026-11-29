/** Care tasks and shift handover. */
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CareTaskSummary, HandoverEntry, Named } from '@carenest/types';
import type {
  CreateHandoverInput,
  CreateTaskInput,
  HandoverQuery,
  TaskQuery,
  TaskStatusInput,
  UpdateTaskInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { placeFilter, resolvePlace } from '../residents/access.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { CareAccess, named, residentName, rule } from './common.js';
import { nowIn } from './schedule.js';

const taskInclude = { resident: named, department: { select: { id: true, name: true } } } as const;
type TaskRow = Prisma.CareTaskGetPayload<{ include: typeof taskInclude }>;

const invalid = (path: string, message: string) =>
  new BadRequestException({ code: 'VALIDATION_FAILED', message, details: [{ path, message }] });

@Injectable()
export class TeamworkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
  ) {}

  // Tasks

  /** Managers see the tasks of their place; everyone else sees their own. */
  private taskScope(actor: Principal): Prisma.CareTaskWhereInput {
    return {
      AND: [
        placeFilter(actor),
        actor.permissions.has('tasks.manage')
          ? {}
          : {
              OR: [
                { assigneeId: actor.userId },
                // A team task belongs to everyone currently employed in its department.
                {
                  department: {
                    employees: { some: { userId: actor.userId, status: { not: 'OFFBOARDED' } } },
                  },
                },
              ],
            },
      ],
    };
  }

  /** One task the caller may see. */
  async task(actor: Principal, id: string): Promise<CareTaskSummary> {
    const row = await this.prisma.careTask.findFirst({
      where: { AND: [{ id }, this.taskScope(actor)] },
      include: taskInclude,
    });
    if (!row) throw new NotFoundException('Task not found.');
    const [summary] = await this.present(actor, [row]);
    return summary!;
  }

  place(id: string) {
    return this.prisma.careTask.findUniqueOrThrow({ where: { id } });
  }

  async tasks(actor: Principal, query: TaskQuery) {
    const today = await this.access.todayFor(actor);
    const where: Prisma.CareTaskWhereInput = {
      AND: [
        this.taskScope(actor),
        {
          status: query.status,
          assigneeId: query.mine === 'true' ? actor.userId : undefined,
        },
        query.overdue === 'true'
          ? { dueOn: { lt: toDate(today) }, status: { in: ['OPEN', 'IN_PROGRESS'] } }
          : {},
        query.search ? { title: contains(query.search) } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.careTask.findMany({
        where,
        include: taskInclude,
        orderBy: [{ dueOn: 'asc' }, { dueTime: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.careTask.count({ where }),
    ]);
    return new Page(await this.present(actor, rows), total, query);
  }

  /** Staff who can be given a task at a facility, narrowed to those who can reach the resident. */
  async assignees(actor: Principal, facilityId: string, residentId?: string): Promise<Named[]> {
    const { organizationId } = actor.scope;
    const place = await this.prisma.facility.findFirst({
      where: {
        id: actor.scope.facilityId ? actor.scope.facilityId : facilityId,
        organizationId: organizationId ?? undefined,
      },
    });
    if (!organizationId || !place || place.id !== facilityId) {
      throw new NotFoundException('Facility not found.');
    }
    const users = await this.prisma.user.findMany({
      where: this.eligible(organizationId, facilityId, residentId),
      select: named.select,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 500,
    });
    return users.map(residentName);
  }

  async createTask(actor: Principal, input: CreateTaskInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const at = await resolvePlace(tx, actor, input.facilityId, input.branchId);
      let { branchId } = at;
      if (input.residentId) {
        const resident = await this.residentAt(tx, actor, input.residentId, at.facilityId);
        branchId = resident.branchId;
      }
      await this.assertAssignee(
        tx,
        at.organizationId,
        at.facilityId,
        input.assigneeId,
        input.residentId,
      );
      await this.assertTeam(tx, at.facilityId, input.departmentId);
      const { dueOn, ...fields } = input;
      const row = await tx.careTask.create({
        data: {
          ...fields,
          branchId,
          organizationId: at.organizationId,
          dueOn: toDate(dueOn),
          createdById: actor.userId,
        },
      });
      await tx.taskEvent.create({
        data: { taskId: row.id, kind: 'CREATED', userId: actor.userId },
      });
      await this.access.record(actor, 'task.created', 'task', row.id, row, meta, tx);
      return { id: row.id };
    });
  }

  async updateTask(
    actor: Principal,
    id: string,
    { version, dueOn, ...fields }: UpdateTaskInput,
    meta: RequestMeta,
  ) {
    const row = await this.findTask(actor, id);
    if (fields.assigneeId && fields.assigneeId !== row.assigneeId) {
      await this.assertAssignee(
        this.prisma,
        row.organizationId,
        row.facilityId,
        fields.assigneeId,
        row.residentId,
      );
    }
    await this.assertTeam(this.prisma, row.facilityId, fields.departmentId);
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.careTask.updateMany({
        where: { id, version, status: { in: ['OPEN', 'IN_PROGRESS'] } },
        data: { ...fields, dueOn: toDate(dueOn), version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await tx.taskEvent.create({
        data: { taskId: id, kind: 'UPDATED', userId: actor.userId },
      });
      await this.access.record(actor, 'task.updated', 'task', id, row, meta, tx);
    });
  }

  async setStatus(actor: Principal, id: string, input: TaskStatusInput, meta: RequestMeta) {
    const row = await this.findTask(actor, id);
    if (input.status === 'CANCELLED' && !actor.permissions.has('tasks.manage')) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Only a manager can cancel a task.',
      });
    }
    if (row.status === 'DONE' || row.status === 'CANCELLED') {
      throw rule('TASK_CLOSED', 'This task is already closed.');
    }
    const done = input.status === 'DONE';
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.careTask.updateMany({
        where: { id, version: input.version, status: { in: ['OPEN', 'IN_PROGRESS'] } },
        data: {
          status: input.status,
          outcomeNote: input.note,
          completedById: done ? actor.userId : null,
          completedAt: done ? new Date() : null,
          version: { increment: 1 },
        },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await tx.taskEvent.create({
        data: { taskId: id, kind: 'STATUS_CHANGED', detail: input.status, userId: actor.userId },
      });
      if (done && row.recurrence !== 'NONE') {
        // The next occurrence follows the due date, and is never created already late.
        const step = row.recurrence === 'DAILY' ? 1 : 7;
        const { today } = await this.today(tx, row.facilityId);
        let next = addDays(fromDate(row.dueOn), step);
        while (next < today) next = addDays(next, step);
        await tx.careTask.create({
          data: {
            organizationId: row.organizationId,
            facilityId: row.facilityId,
            branchId: row.branchId,
            residentId: row.residentId,
            title: row.title,
            description: row.description,
            priority: row.priority,
            dueOn: toDate(next),
            dueTime: row.dueTime,
            recurrence: row.recurrence,
            assigneeId: row.assigneeId,
            departmentId: row.departmentId,
            previousId: row.id,
            createdById: row.createdById,
          },
        });
      }
      await this.access.record(actor, 'task.status_changed', 'task', id, row, meta, tx, {
        status: input.status,
      });
    });
  }

  // Handover

  async handovers(actor: Principal, query: HandoverQuery) {
    this.access.assertProfiles(actor);
    const where: Prisma.HandoverWhereInput = {
      AND: [
        placeFilter(actor),
        { facilityId: query.facilityId },
        query.search ? { summary: contains(query.search) } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.handover.findMany({
        where,
        include: {
          // Resident notes are limited to the people this role looks after.
          items: {
            where: { resident: this.access.residents(actor) },
            include: { resident: named },
            orderBy: [{ attention: 'desc' }, { id: 'asc' }],
          },
          acknowledgements: true,
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.handover.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.createdById, ...row.acknowledgements.map((a) => a.userId)]),
    );
    const facilities = await this.prisma.facility.findMany({
      where: { id: { in: rows.map((row) => row.facilityId) } },
      select: { id: true, name: true },
    });
    return new Page(
      rows.map((row): HandoverEntry => ({
        id: row.id,
        facility: facilities.find((item) => item.id === row.facilityId)!,
        shiftDate: fromDate(row.shiftDate),
        period: row.period,
        summary: row.summary,
        createdBy: names(row.createdById),
        createdAt: row.createdAt.toISOString(),
        items: row.items.map((item) => ({
          id: item.id,
          resident: residentName(item.resident),
          note: item.note,
          attention: item.attention,
        })),
        acknowledgedBy: row.acknowledgements.map((a) => names(a.userId)),
        acknowledged:
          row.createdById === actor.userId ||
          row.acknowledgements.some((a) => a.userId === actor.userId),
      })),
      total,
      query,
    );
  }

  async createHandover(actor: Principal, input: CreateHandoverInput, meta: RequestMeta) {
    this.access.assertProfiles(actor);
    return this.prisma.$transaction(async (tx) => {
      const at = await resolvePlace(tx, actor, input.facilityId, input.branchId);
      for (const item of input.items) {
        await this.residentAt(tx, actor, item.residentId, at.facilityId);
      }
      const { facility, today } = await this.today(tx, at.facilityId);
      if (input.shiftDate > today || input.shiftDate < addDays(today, -1)) {
        throw invalid('shiftDate', 'A handover is written for today or yesterday.');
      }
      const { items, shiftDate, ...fields } = input;
      const row = await tx.handover.create({
        data: {
          ...fields,
          branchId: at.branchId,
          organizationId: facility.organizationId,
          shiftDate: toDate(shiftDate),
          createdById: actor.userId,
          items: { create: items },
        },
      });
      await this.access.record(actor, 'handover.created', 'handover', row.id, row, meta, tx);
      return { id: row.id };
    });
  }

  async acknowledge(actor: Principal, id: string, meta: RequestMeta) {
    this.access.assertProfiles(actor);
    const row = await this.prisma.handover.findFirst({
      where: { AND: [{ id }, placeFilter(actor)] },
    });
    if (!row) throw new NotFoundException('Handover not found.');
    await this.prisma.$transaction(async (tx) => {
      const key = { handoverId_userId: { handoverId: id, userId: actor.userId } };
      if (await tx.handoverAcknowledgement.findUnique({ where: key })) return;
      await tx.handoverAcknowledgement.create({
        data: { handoverId: id, userId: actor.userId },
      });
      await this.access.record(actor, 'handover.acknowledged', 'handover', id, row, meta, tx);
    });
  }

  // Internals

  private async today(tx: Prisma.TransactionClient, facilityId: string) {
    const facility = await tx.facility.findUniqueOrThrow({ where: { id: facilityId } });
    return { facility, today: nowIn(facility.timezone).date };
  }

  private async residentAt(
    tx: Prisma.TransactionClient,
    actor: Principal,
    residentId: string,
    facilityId: string,
  ) {
    // Managers without resident access may still name people in their directory.
    const resident = await tx.resident.findFirst({
      where: {
        AND: [
          { id: residentId, facilityId },
          actor.permissions.has('residents.read')
            ? this.access.residents(actor)
            : placeFilter(actor),
          { status: { in: ['ACTIVE', 'TEMPORARILY_ABSENT', 'HOSPITALIZED'] } },
        ],
      },
    });
    if (!resident) throw new NotFoundException('Resident not found.');
    return resident;
  }

  private eligible(
    organizationId: string,
    facilityId: string,
    residentId?: string | null,
  ): Prisma.UserWhereInput {
    return {
      status: 'ACTIVE',
      AND: [
        {
          assignments: {
            some: {
              organizationId,
              OR: [{ facilityId: null }, { facilityId }],
              role: { permissions: { some: { permissionKey: 'tasks.update_assigned' } } },
            },
          },
        },
        // A caregiver can only be given tasks about someone assigned to them.
        residentId
          ? {
              OR: [
                { careFor: { some: { residentId, endedAt: null } } },
                { assignments: { none: { roleKey: 'CAREGIVER' } } },
              ],
            }
          : {},
      ],
    };
  }

  private async assertAssignee(
    db: Prisma.TransactionClient,
    organizationId: string,
    facilityId: string,
    userId: string | null | undefined,
    residentId: string | null | undefined,
  ) {
    if (!userId) return;
    const found = await db.user.count({
      where: { AND: [{ id: userId }, this.eligible(organizationId, facilityId, residentId)] },
    });
    if (!found) {
      throw invalid('assigneeId', 'That person cannot be given this task.');
    }
  }

  private async assertTeam(
    db: Prisma.TransactionClient,
    facilityId: string,
    departmentId: string | null | undefined,
  ) {
    if (
      departmentId &&
      !(await db.department.count({
        where: { id: departmentId, facilityId, status: 'ACTIVE' },
      }))
    ) {
      throw invalid('departmentId', 'Choose a department of this facility.');
    }
  }

  private async findTask(actor: Principal, id: string) {
    const row = await this.prisma.careTask.findFirst({
      where: { AND: [{ id }, this.taskScope(actor)] },
    });
    if (!row) throw new NotFoundException('Task not found.');
    return row;
  }

  private async present(actor: Principal, rows: TaskRow[]): Promise<CareTaskSummary[]> {
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.assigneeId, row.completedById].filter((id): id is string => !!id)),
    );
    const facilities = await this.prisma.facility.findMany({
      where: { id: { in: rows.map((row) => row.facilityId) } },
      select: { id: true, name: true, timezone: true },
    });
    const seesNames =
      actor.permissions.has('residents.read') || actor.permissions.has('residents.read_directory');
    return rows.map((row) => {
      const facility = facilities.find((item) => item.id === row.facilityId)!;
      return {
        id: row.id,
        facility: { id: facility.id, name: facility.name },
        resident: row.resident && seesNames ? residentName(row.resident) : null,
        title: row.title,
        description: row.description,
        priority: row.priority,
        dueOn: fromDate(row.dueOn),
        dueTime: row.dueTime,
        recurrence: row.recurrence,
        assignee: row.assigneeId ? { id: row.assigneeId, name: names(row.assigneeId) } : null,
        department: row.department,
        status: row.status,
        overdue:
          (row.status === 'OPEN' || row.status === 'IN_PROGRESS') &&
          fromDate(row.dueOn) < nowIn(facility.timezone).date,
        outcomeNote: row.outcomeNote,
        completedBy: row.completedById ? names(row.completedById) : null,
        version: row.version,
      };
    });
  }
}
