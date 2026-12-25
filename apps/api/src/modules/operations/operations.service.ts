import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  DepartmentSummary,
  FacilityCapacity,
  FacilityServiceSummary,
  FacilitySettingsDetail,
  Named,
  OperationsSummary,
  OrganizationSummary,
} from '@carenest/types';
import type {
  CreateDepartmentInput,
  CreateServiceInput,
  FacilitySettingsInput,
  OrganizationProfileInput,
  UnitQuery,
  UpdateDepartmentInput,
  UpdateServiceInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { facilityScope } from '../../common/security/scope.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { OCCUPYING, placeFilter, residentScope } from '../residents/access.js';
import { ref } from '../residents/records.js';

const departmentInclude = {
  facility: { select: { id: true, name: true } },
  branch: { select: { id: true, name: true } },
  head: { select: { id: true, firstName: true, lastName: true } },
} as const;
const serviceInclude = { facility: { select: { id: true, name: true } } } as const;

type DepartmentRow = Prisma.DepartmentGetPayload<{ include: typeof departmentInclude }>;
type ServiceRow = Prisma.FacilityServiceGetPayload<{ include: typeof serviceInclude }>;

const toDepartment = (row: DepartmentRow): DepartmentSummary => ({
  id: row.id,
  facility: ref(row.facility)!,
  branch: ref(row.branch),
  code: row.code,
  name: row.name,
  description: row.description,
  head: row.head && { id: row.head.id, name: `${row.head.firstName} ${row.head.lastName}` },
  status: row.status,
  version: row.version,
});

const toService = (row: ServiceRow): FacilityServiceSummary => ({
  id: row.id,
  facility: ref(row.facility)!,
  name: row.name,
  category: row.category,
  description: row.description,
  status: row.status,
  version: row.version,
});

const outOfScope = (message: string) => new ForbiddenException({ code: 'OUT_OF_SCOPE', message });

@Injectable()
export class OperationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Facilities and branches the caller works in: for the choices on forms and filters. */
  async places(actor: Principal): Promise<(Named & { branches: Named[] })[]> {
    const { branchId } = actor.scope;
    return this.prisma.facility.findMany({
      where: { AND: [facilityScope(actor), { status: 'ACTIVE' }] },
      select: {
        id: true,
        name: true,
        branches: {
          where: { status: 'ACTIVE', ...(branchId ? { id: branchId } : {}) },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
      take: 500,
    });
  }

  /** Live counts for the caller's scope. Sections the role may not see are null. */
  async summary(actor: Principal): Promise<OperationsSummary> {
    const may = (...permissions: Parameters<Principal['permissions']['has']>[0][]) =>
      permissions.some((permission) => actor.permissions.has(permission));
    const { branchId } = actor.scope;
    const residentsVisible = may('residents.read', 'residents.read_directory');
    const facilities = await this.prisma.facility.findMany({
      where: facilityScope(actor),
      include: {
        settings: true,
        _count: {
          select: {
            branches: branchId ? { where: { id: branchId } } : true,
            departments: { where: { status: 'ACTIVE', ...(branchId ? { branchId } : {}) } },
            services: { where: { status: 'ACTIVE' } },
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    const byFacility = residentsVisible
      ? await this.prisma.resident.groupBy({
          by: ['facilityId', 'status'],
          where: residentScope(actor),
          _count: { _all: true },
        })
      : [];
    const waiting = may('admissions.read')
      ? await this.prisma.resident.groupBy({
          by: ['facilityId'],
          where: { AND: [placeFilter(actor), { status: 'PENDING_ADMISSION' }] },
          _count: { _all: true },
        })
      : null;

    const capacity: FacilityCapacity[] = facilities.map((facility) => ({
      id: facility.id,
      name: facility.name,
      status: facility.status,
      admissionsOpen: facility.settings?.admissionsOpen ?? true,
      // Capacity belongs to the whole facility, so it says nothing about one branch.
      capacity: branchId ? null : facility.capacity,
      occupied: residentsVisible
        ? byFacility
            .filter(
              (row) =>
                row.facilityId === facility.id &&
                (OCCUPYING as readonly string[]).includes(row.status),
            )
            .reduce((sum, row) => sum + row._count._all, 0)
        : null,
      awaitingAdmission:
        waiting && (waiting.find((row) => row.facilityId === facility.id)?._count._all ?? 0),
      branches: facility._count.branches,
      departments: facility._count.departments,
      services: facility._count.services,
    }));
    const total = (key: 'branches' | 'departments' | 'services') =>
      capacity.reduce((sum, facility) => sum + facility[key], 0);

    const statuses = new Map<string, number>();
    for (const row of byFacility) {
      statuses.set(row.status, (statuses.get(row.status) ?? 0) + row._count._all);
    }

    return {
      facilities: facilities.length,
      branches: total('branches'),
      departments: total('departments'),
      services: total('services'),
      capacity,
      staff: may('staff.read', 'staff.manage') ? await this.staff(actor) : null,
      residents: residentsVisible
        ? ([...statuses].map(([status, count]) => ({ status, count })) as NonNullable<
            OperationsSummary['residents']
          >)
        : null,
      admissions: may('admissions.read') ? await this.admissionCounts(actor) : null,
    };
  }

  private async staff(actor: Principal) {
    const rows = await this.prisma.userRole.groupBy({
      by: ['roleKey'],
      where: {
        AND: [
          placeFilter(actor),
          { roleKey: { notIn: ['SUPER_ADMIN', 'GUEST'] }, user: { status: 'ACTIVE' } },
        ],
      },
      _count: { _all: true },
    });
    return rows
      .map((row) => ({ role: row.roleKey, accounts: row._count._all }))
      .sort((a, b) => b.accounts - a.accounts || a.role.localeCompare(b.role));
  }

  private async admissionCounts(actor: Principal) {
    const [openEnquiries, applications] = await Promise.all([
      this.prisma.admissionEnquiry.count({
        where: { AND: [placeFilter(actor), { status: { in: ['OPEN', 'FOLLOW_UP'] } }] },
      }),
      this.prisma.admissionApplication.groupBy({
        by: ['status'],
        where: placeFilter(actor),
        _count: { _all: true },
      }),
    ]);
    return {
      openEnquiries,
      applications: applications.map((row) => ({ status: row.status, count: row._count._all })),
    };
  }

  // Departments

  async listDepartments(actor: Principal, query: UnitQuery) {
    const { branchId } = actor.scope;
    const where: Prisma.DepartmentWhereInput = {
      AND: [
        this.unitFilter(actor),
        // Facility-wide departments also serve each branch.
        branchId ? { OR: [{ branchId }, { branchId: null }] } : {},
        { facilityId: query.facilityId },
        query.search
          ? { OR: [{ name: contains(query.search) }, { code: contains(query.search) }] }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.department.findMany({
        where,
        include: departmentInclude,
        orderBy: [{ name: query.sortOrder }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.department.count({ where }),
    ]);
    return new Page(rows.map(toDepartment), total, query);
  }

  async headOptions(actor: Principal, facilityId: string): Promise<Named[]> {
    const facility = await this.facility(actor, facilityId);
    const users = await this.prisma.user.findMany({
      where: this.staffOf(facility),
      select: { id: true, firstName: true, lastName: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 500,
    });
    return users.map((user) => ({ id: user.id, name: `${user.firstName} ${user.lastName}` }));
  }

  async createDepartment(actor: Principal, input: CreateDepartmentInput, meta: RequestMeta) {
    const facility = await this.facility(actor, input.facilityId);
    this.assertBranch(actor, input.branchId);
    if (input.branchId) {
      const branch = await this.prisma.branch.findFirst({
        where: { id: input.branchId, facilityId: facility.id },
      });
      if (!branch) throw new NotFoundException('Branch not found.');
    }
    await this.assertHead(facility, input.headUserId);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.department.create({
        data: { ...input, organizationId: facility.organizationId },
        include: departmentInclude,
      });
      await this.record(actor, 'department.created', 'department', row.id, facility, meta, tx);
      return toDepartment(row);
    });
  }

  async updateDepartment(
    actor: Principal,
    id: string,
    { version, ...changes }: UpdateDepartmentInput,
    meta: RequestMeta,
  ) {
    const current = await this.prisma.department.findFirst({
      where: { AND: [{ id }, this.unitFilter(actor)] },
    });
    if (!current) throw new NotFoundException('Department not found.');
    this.assertBranch(actor, current.branchId);
    const facility = await this.facility(actor, current.facilityId);
    if (changes.headUserId && changes.headUserId !== current.headUserId) {
      await this.assertHead(facility, changes.headUserId);
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.department.updateMany({
        where: { id, version },
        data: { ...changes, version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'department.updated', 'department', id, facility, meta, tx);
      return toDepartment(
        await tx.department.findUniqueOrThrow({ where: { id }, include: departmentInclude }),
      );
    });
  }

  // Facility services

  async listServices(actor: Principal, query: UnitQuery) {
    const where: Prisma.FacilityServiceWhereInput = {
      AND: [
        this.unitFilter(actor),
        { facilityId: query.facilityId },
        query.search ? { name: contains(query.search) } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.facilityService.findMany({
        where,
        include: serviceInclude,
        orderBy: [{ name: query.sortOrder }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.facilityService.count({ where }),
    ]);
    return new Page(rows.map(toService), total, query);
  }

  async createService(actor: Principal, input: CreateServiceInput, meta: RequestMeta) {
    const facility = await this.facility(actor, input.facilityId);
    // A service belongs to the whole facility.
    this.assertBranch(actor, null);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.facilityService.create({
        data: { ...input, organizationId: facility.organizationId },
        include: serviceInclude,
      });
      await this.record(actor, 'service.created', 'service', row.id, facility, meta, tx);
      return toService(row);
    });
  }

  async updateService(
    actor: Principal,
    id: string,
    { version, ...changes }: UpdateServiceInput,
    meta: RequestMeta,
  ) {
    const current = await this.prisma.facilityService.findFirst({
      where: { AND: [{ id }, this.unitFilter(actor)] },
    });
    if (!current) throw new NotFoundException('Service not found.');
    this.assertBranch(actor, null);
    const facility = await this.facility(actor, current.facilityId);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.facilityService.updateMany({
        where: { id, version },
        data: { ...changes, version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'service.updated', 'service', id, facility, meta, tx);
      return toService(
        await tx.facilityService.findUniqueOrThrow({ where: { id }, include: serviceInclude }),
      );
    });
  }

  // Facility settings

  async settings(actor: Principal, facilityId: string): Promise<FacilitySettingsDetail> {
    await this.facility(actor, facilityId);
    const row = await this.prisma.facilitySettings.findUnique({ where: { facilityId } });
    return {
      facilityId,
      admissionsOpen: row?.admissionsOpen ?? true,
      visitingFrom: row?.visitingFrom ?? null,
      visitingTo: row?.visitingTo ?? null,
      emergencyPhone: row?.emergencyPhone ?? null,
      operatingNotes: row?.operatingNotes ?? null,
      morningFrom: row?.morningFrom ?? null,
      morningTo: row?.morningTo ?? null,
      afternoonFrom: row?.afternoonFrom ?? null,
      afternoonTo: row?.afternoonTo ?? null,
      eveningFrom: row?.eveningFrom ?? null,
      eveningTo: row?.eveningTo ?? null,
      nightFrom: row?.nightFrom ?? null,
      nightTo: row?.nightTo ?? null,
      version: row?.version ?? 0,
    };
  }

  async saveSettings(
    actor: Principal,
    facilityId: string,
    { version, ...values }: FacilitySettingsInput,
    meta: RequestMeta,
  ) {
    const facility = await this.facility(actor, facilityId);
    this.assertBranch(actor, null);
    await this.prisma.$transaction(async (tx) => {
      if (version === 0) {
        // A concurrent first save loses on the primary key.
        await tx.facilitySettings.create({
          data: { ...values, facilityId, organizationId: facility.organizationId },
        });
      } else {
        const updated = await tx.facilitySettings.updateMany({
          where: { facilityId, version },
          data: { ...values, version: { increment: 1 } },
        });
        if (updated.count !== 1) throw new ConflictException(versionConflict());
      }
      await this.record(
        actor,
        'facility.settings_saved',
        'facility',
        facilityId,
        facility,
        meta,
        tx,
      );
    });
    return this.settings(actor, facilityId);
  }

  // Organization profile

  async organization(actor: Principal): Promise<OrganizationSummary> {
    const { organizationId } = actor.scope;
    const row = organizationId
      ? await this.prisma.organization.findUnique({
          where: { id: organizationId },
          include: { _count: { select: { facilities: true } } },
        })
      : null;
    if (!row) throw new NotFoundException('Organization not found.');
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      addressLine: row.addressLine,
      contactEmail: row.contactEmail,
      contactPhone: row.contactPhone,
      status: row.status,
      version: row.version,
      facilityCount: row._count.facilities,
      archivedAt: row.archivedAt?.toISOString() ?? null,
    };
  }

  /** Name and contact details only: status stays with platform administrators. */
  async saveOrganization(
    actor: Principal,
    { version, ...changes }: OrganizationProfileInput,
    meta: RequestMeta,
  ) {
    const { organizationId, facilityId } = actor.scope;
    if (!organizationId || facilityId) {
      throw outOfScope('Only organization-wide administrators can edit the organization.');
    }
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.organization.updateMany({
        where: { id: organizationId, version },
        data: { ...changes, version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await this.audit.record(
        {
          category: 'ORGANIZATION',
          action: 'organization.profile_updated',
          resourceType: 'organization',
          resourceId: organizationId,
          organizationId,
          ...this.audit.actor(actor),
          metadata: { fields: Object.keys(changes) },
        },
        meta,
        tx,
      );
    });
    return this.organization(actor);
  }

  // Internals

  /** Organization and facility of the caller; platform administrators see all. */
  private unitFilter(actor: Principal): {
    organizationId?: string;
    facilityId?: string;
    id?: { in: string[] };
  } {
    if (actor.role === 'SUPER_ADMIN') return {};
    const { organizationId, facilityId } = actor.scope;
    if (!organizationId) return { id: { in: [] } };
    return { organizationId, ...(facilityId ? { facilityId } : {}) };
  }

  private async facility(actor: Principal, id: string) {
    const row = await this.prisma.facility.findFirst({
      where: { AND: [{ id }, facilityScope(actor)] },
    });
    if (!row) throw new NotFoundException('Facility not found.');
    return row;
  }

  /** A branch-scoped role changes only what belongs to its branch. */
  private assertBranch(actor: Principal, branchId: string | null | undefined) {
    if (actor.scope.branchId && branchId !== actor.scope.branchId) {
      throw outOfScope('Your role covers one branch only.');
    }
  }

  private staffOf(facility: { id: string; organizationId: string }): Prisma.UserWhereInput {
    return {
      status: 'ACTIVE',
      assignments: {
        some: {
          organizationId: facility.organizationId,
          roleKey: { not: 'GUEST' },
          OR: [{ facilityId: null }, { facilityId: facility.id }],
        },
      },
    };
  }

  private async assertHead(
    facility: { id: string; organizationId: string },
    userId: string | null | undefined,
  ) {
    if (!userId) return;
    const found = await this.prisma.user.count({
      where: { AND: [{ id: userId }, this.staffOf(facility)] },
    });
    if (!found) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'The head of department must work at this facility.',
        details: [{ path: 'headUserId', message: 'Choose someone who works at this facility' }],
      });
    }
  }

  private record(
    actor: Principal,
    action: string,
    resourceType: 'department' | 'service' | 'facility',
    resourceId: string,
    facility: { id: string; organizationId: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
  ) {
    return this.audit.record(
      {
        category: 'ORGANIZATION',
        action,
        resourceType,
        resourceId,
        organizationId: facility.organizationId,
        facilityId: facility.id,
        ...this.audit.actor(actor),
      },
      meta,
      tx,
    );
  }
}
