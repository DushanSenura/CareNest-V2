import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { BranchSummary, FacilitySummary, OrganizationSummary } from '@carenest/types';
import type {
  BranchQuery,
  CreateBranchInput,
  CreateFacilityInput,
  CreateOrganizationInput,
  FacilityQuery,
  PaginationQuery,
  UpdateBranchInput,
  UpdateFacilityInput,
  UpdateOrganizationInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { branchScope, facilityScope, organizationScope } from '../../common/security/scope.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { SubscriptionLimits } from '../subscriptions/limits.js';

const organizationInclude = { _count: { select: { facilities: true } } } as const;
const facilityInclude = {
  organization: { select: { name: true } },
  _count: { select: { branches: true, userRoles: true } },
} as const;
const branchInclude = {
  facility: { select: { name: true } },
  _count: { select: { userRoles: true } },
} as const;

type OrganizationRow = Prisma.OrganizationGetPayload<{ include: typeof organizationInclude }>;
type FacilityRow = Prisma.FacilityGetPayload<{ include: typeof facilityInclude }>;
type BranchRow = Prisma.BranchGetPayload<{ include: typeof branchInclude }>;

const contact = (row: OrganizationRow | FacilityRow | BranchRow) => ({
  addressLine: row.addressLine,
  contactEmail: row.contactEmail,
  contactPhone: row.contactPhone,
  status: row.status,
  version: row.version,
});

const toOrganization = (row: OrganizationRow): OrganizationSummary => ({
  ...contact(row),
  id: row.id,
  name: row.name,
  slug: row.slug,
  facilityCount: row._count.facilities,
});

const toFacility = (row: FacilityRow): FacilitySummary => ({
  ...contact(row),
  id: row.id,
  organizationId: row.organizationId,
  organizationName: row.organization.name,
  code: row.code,
  name: row.name,
  timezone: row.timezone,
  capacity: row.capacity,
  branchCount: row._count.branches,
  userCount: row._count.userRoles,
});

const toBranch = (row: BranchRow): BranchSummary => ({
  ...contact(row),
  id: row.id,
  organizationId: row.organizationId,
  facilityId: row.facilityId,
  facilityName: row.facility.name,
  code: row.code,
  name: row.name,
  userCount: row._count.userRoles,
});

const outOfScope = (message: string) => new ForbiddenException({ code: 'OUT_OF_SCOPE', message });

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly limits: SubscriptionLimits,
  ) {}

  // Organizations

  async listOrganizations(actor: Principal, query: PaginationQuery) {
    const where: Prisma.OrganizationWhereInput = {
      AND: [organizationScope(actor), query.search ? { name: contains(query.search) } : {}],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.organization.findMany({
        where,
        include: organizationInclude,
        orderBy: [{ name: query.sortOrder }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.organization.count({ where }),
    ]);
    return new Page(rows.map(toOrganization), total, query);
  }

  async getOrganization(actor: Principal, id: string) {
    return toOrganization(await this.findOrganization(actor, id));
  }

  createOrganization(actor: Principal, input: CreateOrganizationInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.organization.create({ data: input, include: organizationInclude });
      await this.record(actor, 'organization.created', 'organization', row.id, row.id, meta, tx);
      return toOrganization(row);
    });
  }

  async updateOrganization(
    actor: Principal,
    id: string,
    { version, ...changes }: UpdateOrganizationInput,
    meta: RequestMeta,
  ) {
    await this.findOrganization(actor, id);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.organization.updateMany({
        where: { id, version },
        data: { ...changes, version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'organization.updated', 'organization', id, id, meta, tx, changes);
      return toOrganization(
        await tx.organization.findUniqueOrThrow({ where: { id }, include: organizationInclude }),
      );
    });
  }

  // Facilities

  async listFacilities(actor: Principal, query: FacilityQuery) {
    const where: Prisma.FacilityWhereInput = {
      AND: [
        facilityScope(actor),
        { organizationId: query.organizationId },
        query.search
          ? { OR: [{ name: contains(query.search) }, { code: contains(query.search) }] }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.facility.findMany({
        where,
        include: facilityInclude,
        orderBy: [{ name: query.sortOrder }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.facility.count({ where }),
    ]);
    return new Page(rows.map(toFacility), total, query);
  }

  async getFacility(actor: Principal, id: string) {
    return toFacility(await this.findFacility(actor, id));
  }

  async createFacility(actor: Principal, input: CreateFacilityInput, meta: RequestMeta) {
    if (actor.scope.facilityId) {
      throw outOfScope('Only organization-wide administrators can add facilities.');
    }
    await this.findOrganization(actor, input.organizationId);
    return this.prisma.$transaction(async (tx) => {
      await this.limits.assertCanAdd(tx, input.organizationId, 'facilities');
      const row = await tx.facility.create({ data: input, include: facilityInclude });
      await this.record(
        actor,
        'facility.created',
        'facility',
        row.id,
        row.organizationId,
        meta,
        tx,
      );
      return toFacility(row);
    });
  }

  async updateFacility(
    actor: Principal,
    id: string,
    { version, ...changes }: UpdateFacilityInput,
    meta: RequestMeta,
  ) {
    const current = await this.findFacility(actor, id);
    if (changes.status && changes.status !== current.status && actor.scope.facilityId) {
      throw outOfScope('Only organization-wide administrators can change facility status.');
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.facility.updateMany({
        where: { id, version },
        data: { ...changes, version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await this.record(
        actor,
        'facility.updated',
        'facility',
        id,
        current.organizationId,
        meta,
        tx,
        changes,
      );
      return toFacility(
        await tx.facility.findUniqueOrThrow({ where: { id }, include: facilityInclude }),
      );
    });
  }

  // Branches

  async listBranches(actor: Principal, query: BranchQuery) {
    const where: Prisma.BranchWhereInput = {
      AND: [
        branchScope(actor),
        { organizationId: query.organizationId, facilityId: query.facilityId },
        query.search
          ? { OR: [{ name: contains(query.search) }, { code: contains(query.search) }] }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.branch.findMany({
        where,
        include: branchInclude,
        orderBy: [{ name: query.sortOrder }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.branch.count({ where }),
    ]);
    return new Page(rows.map(toBranch), total, query);
  }

  async getBranch(actor: Principal, id: string) {
    return toBranch(await this.findBranch(actor, id));
  }

  async createBranch(actor: Principal, input: CreateBranchInput, meta: RequestMeta) {
    if (actor.scope.branchId) throw outOfScope('A branch administrator cannot add branches.');
    const facility = await this.findFacility(actor, input.facilityId);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.branch.create({
        // The organization comes from the verified facility, never from the client.
        data: { ...input, organizationId: facility.organizationId },
        include: branchInclude,
      });
      await this.record(actor, 'branch.created', 'branch', row.id, row.organizationId, meta, tx);
      return toBranch(row);
    });
  }

  async updateBranch(
    actor: Principal,
    id: string,
    { version, ...changes }: UpdateBranchInput,
    meta: RequestMeta,
  ) {
    const current = await this.findBranch(actor, id);
    if (changes.status && changes.status !== current.status && actor.scope.branchId) {
      throw outOfScope('A branch administrator cannot change branch status.');
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.branch.updateMany({
        where: { id, version },
        data: { ...changes, version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await this.record(
        actor,
        'branch.updated',
        'branch',
        id,
        current.organizationId,
        meta,
        tx,
        changes,
      );
      return toBranch(await tx.branch.findUniqueOrThrow({ where: { id }, include: branchInclude }));
    });
  }

  private async findOrganization(actor: Principal, id: string): Promise<OrganizationRow> {
    const row = await this.prisma.organization.findFirst({
      where: { AND: [{ id }, organizationScope(actor)] },
      include: organizationInclude,
    });
    if (!row) throw new NotFoundException('Organization not found.');
    return row;
  }

  private async findFacility(actor: Principal, id: string): Promise<FacilityRow> {
    const row = await this.prisma.facility.findFirst({
      where: { AND: [{ id }, facilityScope(actor)] },
      include: facilityInclude,
    });
    if (!row) throw new NotFoundException('Facility not found.');
    return row;
  }

  private async findBranch(actor: Principal, id: string): Promise<BranchRow> {
    const row = await this.prisma.branch.findFirst({
      where: { AND: [{ id }, branchScope(actor)] },
      include: branchInclude,
    });
    if (!row) throw new NotFoundException('Branch not found.');
    return row;
  }

  private record(
    actor: Principal,
    action: string,
    resourceType: 'organization' | 'facility' | 'branch',
    resourceId: string,
    organizationId: string,
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
    changes?: object,
  ) {
    const status = (changes as { status?: string } | undefined)?.status;
    return this.audit.record(
      {
        category: 'ORGANIZATION',
        action,
        resourceType,
        resourceId,
        organizationId,
        facilityId: resourceType === 'facility' ? resourceId : null,
        ...this.audit.actor(actor),
        metadata: changes
          ? { fields: Object.keys(changes), ...(status ? { status } : {}) }
          : undefined,
      },
      meta,
      tx,
    );
  }
}
