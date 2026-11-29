/** Announcements to a platform, organization, facility, branch, department or set of roles. */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ROLE_DETAILS, type Role, ROLES } from '@carenest/permissions';
import type { AnnouncementEntry, AnnouncementOptions } from '@carenest/types';
import type { AnnouncementInput, AnnouncementQuery } from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Announcement, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { invalid } from '../hr/common.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { namesOf } from '../residents/records.js';

const roleLabel = (key: string) => ROLE_DETAILS[key as Role]?.label ?? key;

@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async options(actor: Principal): Promise<AnnouncementOptions> {
    const { organizationId, facilityId, branchId } = actor.scope;
    const units = organizationId
      ? await this.prisma.facility.findMany({
          where: { organizationId, ...(facilityId ? { id: facilityId } : {}) },
          select: {
            id: true,
            name: true,
            branches: {
              where: branchId ? { id: branchId } : {},
              select: { id: true, name: true },
            },
            departments: {
              where: branchId ? { branchId } : {},
              select: { id: true, name: true },
            },
          },
          orderBy: { name: 'asc' },
        })
      : [];
    return {
      wide: !facilityId,
      facilities: units.map(({ id, name }) => ({ id, name })),
      branches: units.flatMap((unit) => unit.branches.map((b) => ({ ...b, facilityId: unit.id }))),
      departments: units.flatMap((unit) =>
        unit.departments.map((d) => ({ ...d, facilityId: unit.id })),
      ),
      roles: ROLES.filter((role) => !!organizationId === (role !== 'SUPER_ADMIN')).map((key) => ({
        key,
        label: roleLabel(key),
      })),
    };
  }

  /** The caller's department, from their employment record. */
  private async department(userId: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { userId },
      select: { departmentId: true },
    });
    return employee?.departmentId ?? null;
  }

  /** Published, due, unexpired announcements addressed to the caller. */
  private async current(actor: Principal): Promise<Prisma.AnnouncementWhereInput> {
    const now = new Date();
    const { organizationId, facilityId, branchId } = actor.scope;
    const department = await this.department(actor.userId);
    return {
      status: 'PUBLISHED',
      publishAt: { lte: now },
      AND: [
        { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        { OR: [{ organizationId: null }, ...(organizationId ? [{ organizationId }] : [])] },
        // Organization-wide roles see every facility's announcements.
        facilityId ? { OR: [{ facilityId: null }, { facilityId }] } : {},
        branchId ? { OR: [{ branchId: null }, { branchId }] } : {},
        {
          OR: [{ departmentId: null }, ...(department ? [{ departmentId: department }] : [])],
        },
        // Family accounts see only what is addressed to them by name.
        actor.role === 'GUEST'
          ? { roles: { has: actor.role } }
          : { OR: [{ roles: { isEmpty: true } }, { roles: { has: actor.role } }] },
      ],
    };
  }

  /** Announcements the caller may manage: their own organization and place. */
  private managed(actor: Principal): Prisma.AnnouncementWhereInput {
    const { organizationId, facilityId, branchId } = actor.scope;
    return {
      organizationId,
      ...(facilityId ? { facilityId } : {}),
      ...(branchId ? { branchId } : {}),
    };
  }

  async list(actor: Principal, query: AnnouncementQuery) {
    const manage = query.view === 'managed';
    if (manage && !actor.permissions.has('announcements.manage')) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'You do not manage these.' });
    }
    const where: Prisma.AnnouncementWhereInput = {
      AND: [
        manage ? this.managed(actor) : await this.current(actor),
        query.search ? { title: contains(query.search) } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.announcement.findMany({
        where,
        include: { receipts: true },
        orderBy: [{ publishAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.announcement.count({ where }),
    ]);
    const [names, audience] = await Promise.all([
      namesOf(
        this.prisma,
        rows.map((row) => row.createdById),
      ),
      this.describe(rows),
    ]);
    const now = Date.now();
    const items: AnnouncementEntry[] = rows.map((row) => {
      const mine = row.receipts.find((receipt) => receipt.userId === actor.userId);
      return {
        id: row.id,
        title: row.title,
        body: row.body,
        audience: audience(row),
        publishAt: row.publishAt.toISOString(),
        expiresAt: row.expiresAt?.toISOString() ?? null,
        requiresAck: row.requiresAck,
        status: row.status,
        state:
          row.status === 'WITHDRAWN'
            ? 'WITHDRAWN'
            : row.publishAt.getTime() > now
              ? 'SCHEDULED'
              : row.expiresAt && row.expiresAt.getTime() <= now
                ? 'EXPIRED'
                : 'CURRENT',
        by: names(row.createdById),
        read: !!mine,
        acknowledged: !!mine?.acknowledgedAt,
        reach: manage
          ? {
              read: row.receipts.length,
              acknowledged: row.receipts.filter((r) => r.acknowledgedAt).length,
            }
          : null,
        mayWithdraw: manage && row.status === 'PUBLISHED',
        version: row.version,
      };
    });
    return new Page(items, total, query);
  }

  private async describe(rows: Announcement[]) {
    const ids = (key: 'organizationId' | 'facilityId' | 'branchId' | 'departmentId') => [
      ...new Set(rows.flatMap((row) => (row[key] ? [row[key]] : []))),
    ];
    const select = { id: true, name: true } as const;
    const [organizations, facilities, branches, departments] = await Promise.all([
      this.prisma.organization.findMany({ where: { id: { in: ids('organizationId') } }, select }),
      this.prisma.facility.findMany({ where: { id: { in: ids('facilityId') } }, select }),
      this.prisma.branch.findMany({ where: { id: { in: ids('branchId') } }, select }),
      this.prisma.department.findMany({ where: { id: { in: ids('departmentId') } }, select }),
    ]);
    const names = new Map(
      [...organizations, ...facilities, ...branches, ...departments].map((u) => [u.id, u.name]),
    );
    return (row: Announcement) => {
      const place = row.departmentId ?? row.branchId ?? row.facilityId ?? row.organizationId;
      const who = row.roles.length ? row.roles.map(roleLabel).join(', ') : 'All staff';
      return `${who} · ${place ? (names.get(place) ?? 'Unknown') : 'Whole platform'}`;
    };
  }

  async create(actor: Principal, input: AnnouncementInput, meta: RequestMeta) {
    const { organizationId, facilityId: ownFacility, branchId: ownBranch } = actor.scope;
    let facilityId = input.facilityId ?? ownFacility ?? null;
    const branchId = input.branchId ?? ownBranch ?? null;
    const departmentId = input.departmentId ?? null;
    if (!organizationId) {
      if (facilityId || branchId || departmentId) {
        throw invalid('facilityId', 'A platform announcement has no facility.');
      }
    } else {
      if (ownFacility && facilityId !== ownFacility) {
        throw invalid('facilityId', 'Address your own facility.');
      }
      if (ownBranch && branchId !== ownBranch) {
        throw invalid('branchId', 'Address your own branch.');
      }
      if (branchId) {
        const branch = await this.prisma.branch.findFirst({
          where: { id: branchId, organizationId },
        });
        if (!branch || (facilityId && branch.facilityId !== facilityId)) {
          throw invalid('branchId', 'Choose a branch of that facility.');
        }
        facilityId = branch.facilityId;
      }
      if (departmentId) {
        const department = await this.prisma.department.findFirst({
          where: { id: departmentId, organizationId },
        });
        if (
          !department ||
          (facilityId && department.facilityId !== facilityId) ||
          (ownBranch && department.branchId !== ownBranch)
        ) {
          throw invalid('departmentId', 'Choose a department of that place.');
        }
        facilityId = department.facilityId;
      }
      if (
        facilityId &&
        !(await this.prisma.facility.count({ where: { id: facilityId, organizationId } }))
      ) {
        throw invalid('facilityId', 'Choose a facility.');
      }
    }
    const unknown = input.roles.filter((role) => !(ROLES as readonly string[]).includes(role));
    if (unknown.length) throw invalid('roles', 'Choose roles from the list.');
    const publishAt = input.publishAt ? new Date(input.publishAt) : new Date();
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.announcement.create({
        data: {
          organizationId,
          facilityId,
          branchId,
          departmentId,
          roles: [...new Set(input.roles)],
          title: input.title,
          body: input.body,
          publishAt,
          expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
          requiresAck: input.requiresAck,
          createdById: actor.userId,
        },
      });
      await this.record(actor, 'announcement.published', created.id, meta, tx);
      return created;
    });
    if (publishAt.getTime() <= Date.now()) await this.dispatch(row.id);
    return { id: row.id };
  }

  private record(
    actor: Principal,
    action: string,
    id: string,
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
  ) {
    return this.audit.record(
      {
        category: 'COMMUNICATION',
        action,
        resourceType: 'announcement',
        resourceId: id,
        ...this.audit.actor(actor),
        organizationId: actor.scope.organizationId,
        facilityId: actor.scope.facilityId,
      },
      meta,
      tx,
    );
  }

  /** Notifies the audience of a due announcement, exactly once. */
  async dispatch(id: string): Promise<void> {
    const claimed = await this.prisma.announcement.updateMany({
      where: { id, notifiedAt: null, status: 'PUBLISHED', publishAt: { lte: new Date() } },
      data: { notifiedAt: new Date() },
    });
    if (claimed.count !== 1) return;
    const row = await this.prisma.announcement.findUniqueOrThrow({ where: { id } });
    const users = await this.prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        id: { not: row.createdById },
        assignments: {
          some: {
            ...(row.organizationId ? { organizationId: row.organizationId } : {}),
            ...(row.facilityId
              ? { OR: [{ facilityId: null }, { facilityId: row.facilityId }] }
              : {}),
            ...(row.branchId
              ? { AND: [{ OR: [{ branchId: null }, { branchId: row.branchId }] }] }
              : {}),
            roleKey: row.roles.length ? { in: row.roles } : { not: 'GUEST' },
          },
        },
        ...(row.departmentId ? { employee: { departmentId: row.departmentId } } : {}),
      },
      select: { id: true },
      take: 5000,
    });
    await this.notifications.send({
      userIds: users.map((user) => user.id),
      category: 'ANNOUNCEMENT',
      title: 'There is a new announcement',
      path: 'announcements',
    });
  }

  /** Called by the scheduler for announcements whose time has come. */
  async dispatchDue(): Promise<number> {
    const due = await this.prisma.announcement.findMany({
      where: { notifiedAt: null, status: 'PUBLISHED', publishAt: { lte: new Date() } },
      select: { id: true },
      take: 100,
    });
    for (const { id } of due) await this.dispatch(id);
    return due.length;
  }

  async withdraw(actor: Principal, id: string, version: number, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.announcement.findFirst({
        where: { AND: [{ id }, this.managed(actor)] },
      });
      if (!found) throw new NotFoundException('Announcement not found.');
      const changed = await tx.announcement.updateMany({
        where: { id, version, status: 'PUBLISHED' },
        data: { status: 'WITHDRAWN', version: { increment: 1 } },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'announcement.withdrawn', id, meta, tx);
    });
  }

  async read(actor: Principal, id: string, acknowledge: boolean) {
    const found = await this.prisma.announcement.findFirst({
      where: { AND: [{ id }, await this.current(actor)] },
    });
    if (!found) throw new NotFoundException('Announcement not found.');
    const key = { announcementId_userId: { announcementId: id, userId: actor.userId } };
    const acknowledgedAt = acknowledge ? new Date() : null;
    await this.prisma.announcementReceipt.upsert({
      where: key,
      create: { announcementId: id, userId: actor.userId, acknowledgedAt },
      update: acknowledge ? { acknowledgedAt } : {},
    });
  }
}
