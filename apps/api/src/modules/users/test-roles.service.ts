/**
 * Role testing: a platform administrator adds roles at a chosen place to their own account, then
 * switches to them with the ordinary role selector. It exists for development and test
 * installations only. The environment refuses it in production, and a grant made this way is
 * ignored wherever it is switched off, so copying a database cannot carry the access along.
 */
import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { type Role, ROLE_DETAILS, ROLES } from '@carenest/permissions';
import type { TestRoleOverview } from '@carenest/types';
import type { AddTestRoleInput } from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ENV, type Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { invalid } from '../hr/common.js';
import { lock } from '../residents/facility.js';
import { assignmentOrder, assignmentSelect, toAssignment } from './assignment.js';

const TENANT_ROLES = ROLES.filter((role) => role !== 'SUPER_ADMIN');

/** Where a role of each level is placed, given what was chosen. Null if something is missing. */
export function placeFor(
  role: Role,
  chosen: { organizationId: string; facilityId: string | null; branchId: string | null },
) {
  const { level } = ROLE_DETAILS[role];
  const { organizationId, facilityId, branchId } = chosen;
  if (level === 'organization') return { organizationId, facilityId: null, branchId: null };
  if (!facilityId) return null;
  if (level === 'facility') return { organizationId, facilityId, branchId: null };
  return branchId ? { organizationId, facilityId, branchId } : null;
}

@Injectable()
export class TestRolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private assertEnabled(): void {
    if (!this.env.ROLE_TESTING_ENABLED) {
      throw new ForbiddenException({
        code: 'ROLE_TESTING_DISABLED',
        message: 'Role testing is switched off on this installation.',
      });
    }
  }

  async overview(actor: Principal): Promise<TestRoleOverview> {
    const enabled = this.env.ROLE_TESTING_ENABLED;
    if (!enabled) return { enabled, items: [], organizations: [] };
    const [items, organizations] = await Promise.all([
      this.prisma.userRole.findMany({
        where: { userId: actor.userId, testing: true },
        select: assignmentSelect,
        orderBy: assignmentOrder,
      }),
      this.prisma.organization.findMany({
        where: { status: 'ACTIVE' },
        orderBy: { name: 'asc' },
        take: 200,
        select: {
          id: true,
          name: true,
          facilities: {
            where: { status: 'ACTIVE' },
            orderBy: { name: 'asc' },
            select: {
              id: true,
              name: true,
              branches: {
                where: { status: 'ACTIVE' },
                orderBy: { name: 'asc' },
                select: { id: true, name: true },
              },
            },
          },
        },
      }),
    ]);
    return { enabled, items: items.map(toAssignment), organizations };
  }

  private record(
    actor: Principal,
    action: string,
    place: { organizationId: string | null; facilityId: string | null },
    role: string,
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
  ) {
    return this.audit.record(
      {
        category: 'SECURITY',
        action,
        resourceType: 'user',
        resourceId: actor.userId,
        severity: 'CRITICAL',
        ...this.audit.actor(actor),
        organizationId: place.organizationId,
        facilityId: place.facilityId,
        metadata: { role },
      },
      meta,
      tx,
    );
  }

  /** Adds one role, or every role the chosen place can hold. Existing grants are left alone. */
  async add(actor: Principal, input: AddTestRoleInput, meta: RequestMeta) {
    this.assertEnabled();
    const { organizationId } = input;
    const facilityId = input.facilityId ?? null;
    const branchId = input.branchId ?? null;
    const found = branchId
      ? await this.prisma.branch.findFirst({
          where: { id: branchId, facilityId: facilityId ?? '', organizationId },
        })
      : facilityId
        ? await this.prisma.facility.findFirst({ where: { id: facilityId, organizationId } })
        : await this.prisma.organization.findUnique({ where: { id: organizationId } });
    if (!found) throw invalid('organizationId', 'Choose an organization, facility and branch.');
    const all = input.role === 'ALL';
    const wanted = all ? TENANT_ROLES : TENANT_ROLES.filter((role) => role === input.role);
    // The platform role and unknown names are not offered.
    if (!wanted.length) throw invalid('role', 'Choose a role.');
    const grants = wanted.flatMap((role) => {
      const place = placeFor(role, { organizationId, facilityId, branchId });
      return place ? [{ roleKey: role, ...place }] : [];
    });
    if (all ? !branchId : !grants.length) {
      const level = all ? 'branch' : ROLE_DETAILS[wanted[0]!].level;
      throw invalid(
        level === 'branch' && facilityId ? 'branchId' : 'facilityId',
        `Choose a ${level === 'branch' && facilityId ? 'branch' : 'facility'}.`,
      );
    }
    return this.prisma.$transaction(async (tx) => {
      await lock(tx, `account.${actor.userId}`);
      let added = 0;
      for (const grant of grants) {
        const held = await tx.userRole.findFirst({ where: { userId: actor.userId, ...grant } });
        if (held) continue;
        await tx.userRole.create({ data: { ...grant, userId: actor.userId, testing: true } });
        await this.record(actor, 'security.test_role_added', grant, grant.roleKey, meta, tx);
        added += 1;
      }
      return { added };
    });
  }

  /** Removes one of the caller's own test roles, or all of them. */
  async remove(actor: Principal, id: string | null, meta: RequestMeta) {
    this.assertEnabled();
    return this.prisma.$transaction(async (tx) => {
      await lock(tx, `account.${actor.userId}`);
      const rows = await tx.userRole.findMany({
        where: { userId: actor.userId, testing: true, id: id ?? undefined },
      });
      if (id && !rows.length) throw new NotFoundException('Test role not found.');
      for (const row of rows) {
        await tx.userRole.delete({ where: { id: row.id } });
        await this.record(actor, 'security.test_role_removed', row, row.roleKey, meta, tx);
      }
      return { removed: rows.length };
    });
  }
}
