/**
 * Access control: administrators widen or narrow what a role, or one person, may do within an
 * organization. The grants in code stay the starting point; every change here is a recorded
 * override on top of them. What cannot be handed out, and who may change whom, is decided here and
 * not by the page.
 */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  isFixed,
  isRole,
  MANAGEABLE_ROLES,
  PERMISSIONS,
  type Permission,
  PRIVILEGED_ROLES,
  ROLE_DETAILS,
  ROLE_PERMISSIONS,
  type Role,
} from '@carenest/permissions';
import type {
  AccessDetail,
  AccessMemberEntry,
  AccessOrganization,
  AccessOverrideEntry,
  AccessRoleEntry,
} from '@carenest/types';
import type { AccessMemberQuery, ResetAccessInput, UpdateAccessInput } from '@carenest/validation';
import { contains, Page, pageArgs } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { namesOf } from '../residents/records.js';
import { applyOverrides, assertCompatiblePermissions, type OverrideRow } from './effective.js';

const forbidden = (code: string, message: string) => new ForbiddenException({ code, message });

type Subject = { kind: 'ROLE'; roleKey: Role } | { kind: 'USER'; userId: string };

@Injectable()
export class AccessControlService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // Who and what

  /** The roles an organization has, within what the signed-in person may change. */
  private editableRoles(actor: Principal): Role[] {
    return MANAGEABLE_ROLES[actor.role].filter((role) => ROLE_DETAILS[role].level !== 'platform');
  }

  /** The permissions the signed-in person may switch on. Nobody may give what they lack. */
  private grantable(actor: Principal): Permission[] {
    return PERMISSIONS.filter(
      (key) => !isFixed(key) && (actor.role === 'SUPER_ADMIN' || actor.permissions.has(key)),
    );
  }

  /** The organization to work in: an administrator's own, or the one a platform administrator chose. */
  private async organizationOf(actor: Principal, chosen?: string): Promise<AccessOrganization> {
    const own = actor.scope.organizationId;
    if (own) {
      if (chosen && chosen !== own) {
        throw forbidden('OUT_OF_SCOPE', 'You can change access in your own organization only.');
      }
    } else if (!chosen) {
      throw new ConflictException({
        code: 'ORGANIZATION_REQUIRED',
        message: 'Choose the organization first.',
      });
    }
    const organization = await this.prisma.organization.findUnique({
      where: { id: own ?? chosen! },
      select: { id: true, name: true },
    });
    if (!organization) throw new NotFoundException('Organization not found.');
    return organization;
  }

  async organizations(actor: Principal): Promise<AccessOrganization[]> {
    if (actor.scope.organizationId) {
      return [await this.organizationOf(actor)];
    }
    return this.prisma.organization.findMany({
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
      take: 500,
    });
  }

  async roles(actor: Principal, organizationId?: string): Promise<AccessRoleEntry[]> {
    const organization = await this.organizationOf(actor, organizationId);
    const keys = this.editableRoles(actor);
    const [members, changes] = await Promise.all([
      this.prisma.userRole.groupBy({
        by: ['roleKey'],
        where: { organizationId: organization.id, roleKey: { in: keys }, testing: false },
        _count: { _all: true },
      }),
      this.prisma.accessOverride.groupBy({
        by: ['roleKey'],
        where: { organizationId: organization.id, subject: 'ROLE' },
        _count: { _all: true },
      }),
    ]);
    return keys.map((key) => ({
      key,
      label: ROLE_DETAILS[key].label,
      members: members.find((row) => row.roleKey === key)?._count._all ?? 0,
      changes: changes.find((row) => row.roleKey === key)?._count._all ?? 0,
    }));
  }

  async members(actor: Principal, query: AccessMemberQuery) {
    const organization = await this.organizationOf(actor, query.organizationId);
    const keys = this.editableRoles(actor);
    const where: Prisma.UserWhereInput = {
      id: { not: actor.userId },
      assignments: {
        some: { organizationId: organization.id, roleKey: { in: keys }, testing: false },
      },
      ...(query.search
        ? {
            OR: [
              { email: contains(query.search) },
              { firstName: contains(query.search) },
              { lastName: contains(query.search) },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        include: {
          assignments: {
            where: { organizationId: organization.id, testing: false },
            select: { roleKey: true },
          },
          _count: { select: { accessOverrides: { where: { organizationId: organization.id } } } },
        },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.user.count({ where }),
    ]);
    const items: AccessMemberEntry[] = rows.map((row) => ({
      id: row.id,
      name: `${row.firstName} ${row.lastName}`,
      email: row.email,
      status: row.status,
      roles: [...new Set(row.assignments.map((item) => item.roleKey))]
        .filter(isRole)
        .map((key) => ({ key, label: ROLE_DETAILS[key].label })),
      changes: row._count.accessOverrides,
    }));
    return new Page(items, total, query);
  }

  // Reading one subject

  /** Checks that the signed-in person may change this subject, and returns who it is. */
  private async subjectOf(actor: Principal, organizationId: string, subject: Subject) {
    const editable = this.editableRoles(actor);
    if (subject.kind === 'ROLE') {
      if (!editable.includes(subject.roleKey)) {
        throw forbidden('FORBIDDEN', 'You cannot change the access of that role.');
      }
      const members = await this.prisma.userRole.count({
        where: { organizationId, roleKey: subject.roleKey, testing: false },
      });
      return { roles: [subject.roleKey], members, person: null };
    }
    if (subject.userId === actor.userId) {
      throw forbidden('OWN_ACCESS', 'Nobody changes their own access. Ask another administrator.');
    }
    const person = await this.prisma.user.findFirst({
      where: {
        id: subject.userId,
        assignments: { some: { organizationId, roleKey: { in: editable }, testing: false } },
      },
      include: { assignments: { where: { organizationId, testing: false } } },
    });
    if (!person) throw new NotFoundException('Member not found.');
    // Someone who also holds a role this person may not manage is not theirs to change.
    const roles = [...new Set(person.assignments.map((item) => item.roleKey))].filter(isRole);
    if (roles.some((role) => !editable.includes(role))) {
      throw forbidden('FORBIDDEN', 'You cannot change the access of that member.');
    }
    return { roles, members: 0, person };
  }

  private baseOf(roles: readonly Role[]): Set<Permission> {
    return new Set(roles.flatMap((role) => [...ROLE_PERMISSIONS[role]]));
  }

  private async roleOverrides(organizationId: string, roles: readonly Role[]) {
    return this.prisma.accessOverride.findMany({
      where: { organizationId, subject: 'ROLE', roleKey: { in: [...roles] } },
      select: { subject: true, effect: true, permissionKey: true, roleKey: true },
    });
  }

  async detail(actor: Principal, subject: Subject, organizationId?: string): Promise<AccessDetail> {
    const organization = await this.organizationOf(actor, organizationId);
    return this.detailIn(actor, organization.id, subject);
  }

  private async detailIn(
    actor: Principal,
    organizationId: string,
    subject: Subject,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<AccessDetail> {
    const who = await this.subjectOf(actor, organizationId, subject);
    const roleRows = await db.accessOverride.findMany({
      where: { organizationId, subject: 'ROLE', roleKey: { in: who.roles } },
      select: { subject: true, effect: true, permissionKey: true },
    });
    const own =
      subject.kind === 'USER'
        ? await db.accessOverride.findMany({
            where: { organizationId, subject: 'USER', userId: subject.userId },
            orderBy: { permissionKey: 'asc' },
          })
        : await db.accessOverride.findMany({
            where: { organizationId, subject: 'ROLE', roleKey: subject.roleKey },
            orderBy: { permissionKey: 'asc' },
          });
    const base = this.baseOf(who.roles);
    // For a person, the base already includes what their roles were changed to.
    const beforeOwn = subject.kind === 'USER' ? applyOverrides(base, roleRows) : base;
    const ownRows: OverrideRow[] = own.map((row) => ({
      subject: subject.kind,
      effect: row.effect,
      permissionKey: row.permissionKey,
    }));
    const effective = applyOverrides(beforeOwn, ownRows);
    const names = await namesOf(
      db,
      own.map((row) => row.createdById),
    );
    const overrides: AccessOverrideEntry[] = own.map((row) => ({
      permission: row.permissionKey,
      effect: row.effect,
      reason: row.reason,
      by: names(row.createdById),
      at: row.createdAt.toISOString(),
    }));
    return {
      organizationId,
      subject:
        subject.kind === 'ROLE'
          ? {
              kind: 'ROLE',
              key: subject.roleKey,
              label: ROLE_DETAILS[subject.roleKey].label,
              members: who.members,
            }
          : {
              kind: 'USER',
              id: who.person!.id,
              name: `${who.person!.firstName} ${who.person!.lastName}`,
              email: who.person!.email,
              roles: who.roles.map((key) => ({ key, label: ROLE_DETAILS[key].label })),
            },
      base: [...beforeOwn].sort(),
      overrides,
      effective: [...effective].sort(),
      grantable: this.grantable(actor),
    };
  }

  // Changing one subject

  async update(
    actor: Principal,
    subject: Subject,
    input: UpdateAccessInput,
    meta: RequestMeta,
    organizationId?: string,
  ): Promise<AccessDetail> {
    const organization = await this.organizationOf(actor, organizationId);
    const grantable = new Set<string>(this.grantable(actor));
    const seen = new Set<string>();
    for (const change of input.changes) {
      if (seen.has(change.permission)) {
        throw new ConflictException({
          code: 'DUPLICATE_CHANGE',
          message: `${change.permission} appears twice.`,
        });
      }
      seen.add(change.permission);
      if (isFixed(change.permission)) {
        throw forbidden('FIXED_PERMISSION', `${change.permission} cannot be changed here.`);
      }
      if (change.effect === 'GRANT' && !grantable.has(change.permission)) {
        throw forbidden(
          'CANNOT_GRANT',
          `You cannot give ${change.permission}: you do not hold it yourself.`,
        );
      }
    }
    return this.prisma.$transaction(async (tx) => {
      const who = await this.subjectOf(actor, organization.id, subject);
      const key =
        subject.kind === 'ROLE'
          ? { subject: 'ROLE' as const, roleKey: subject.roleKey, userId: null }
          : { subject: 'USER' as const, roleKey: null, userId: subject.userId };
      for (const change of input.changes) {
        const where = {
          organizationId: organization.id,
          ...key,
          permissionKey: change.permission,
        };
        if (change.effect === 'DEFAULT') {
          await tx.accessOverride.deleteMany({ where });
          continue;
        }
        const existing = await tx.accessOverride.findFirst({ where });
        if (existing) {
          await tx.accessOverride.update({
            where: { id: existing.id },
            data: { effect: change.effect, reason: input.reason, createdById: actor.userId },
          });
        } else {
          await tx.accessOverride.create({
            data: {
              ...where,
              effect: change.effect,
              reason: input.reason,
              createdById: actor.userId,
            },
          });
        }
      }
      const after = await this.detailIn(actor, organization.id, subject, tx);
      assertCompatiblePermissions(new Set(after.effective));
      if (subject.kind === 'ROLE') {
        await this.assertMembersCompatible(organization.id, subject.roleKey, tx);
      }
      await this.record(actor, subject, who.roles, organization.id, meta, tx, {
        changes: input.changes.map((change) => `${change.permission}:${change.effect}`),
        reason: input.reason,
      });
      return after;
    });
  }

  async reset(
    actor: Principal,
    subject: Subject,
    input: ResetAccessInput,
    meta: RequestMeta,
    organizationId?: string,
  ): Promise<AccessDetail> {
    const organization = await this.organizationOf(actor, organizationId);
    return this.prisma.$transaction(async (tx) => {
      const who = await this.subjectOf(actor, organization.id, subject);
      const removed = await tx.accessOverride.deleteMany({
        where: {
          organizationId: organization.id,
          ...(subject.kind === 'ROLE'
            ? { subject: 'ROLE', roleKey: subject.roleKey }
            : { subject: 'USER', userId: subject.userId }),
        },
      });
      // Putting grants back can complete a forbidden pair as surely as adding one.
      if (subject.kind === 'ROLE') {
        await this.assertMembersCompatible(organization.id, subject.roleKey, tx);
      }
      await this.record(actor, subject, who.roles, organization.id, meta, tx, {
        changes: [`reset:${removed.count}`],
        reason: input.reason,
      });
      return this.detailIn(actor, organization.id, subject, tx);
    });
  }

  /** A role's change also lands on members who have changes of their own. */
  private async assertMembersCompatible(
    organizationId: string,
    roleKey: Role,
    tx: Prisma.TransactionClient,
  ) {
    const own = await tx.accessOverride.findMany({
      where: {
        organizationId,
        subject: 'USER',
        user: { assignments: { some: { organizationId, roleKey, testing: false } } },
      },
      select: { userId: true, subject: true, effect: true, permissionKey: true },
    });
    if (!own.length) return;
    const forRole = applyOverrides(
      this.baseOf([roleKey]),
      await tx.accessOverride.findMany({
        where: { organizationId, subject: 'ROLE', roleKey },
        select: { subject: true, effect: true, permissionKey: true },
      }),
    );
    for (const userId of new Set(own.map((row) => row.userId))) {
      assertCompatiblePermissions(
        applyOverrides(
          forRole,
          own.filter((row) => row.userId === userId),
        ),
      );
    }
  }

  private record(
    actor: Principal,
    subject: Subject,
    roles: readonly Role[],
    organizationId: string,
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
    metadata: { changes: string[]; reason: string },
  ) {
    return this.audit.record(
      {
        category: 'SECURITY',
        action: subject.kind === 'ROLE' ? 'access.role_changed' : 'access.member_changed',
        resourceType: subject.kind === 'ROLE' ? 'role' : 'user',
        resourceId: subject.kind === 'ROLE' ? subject.roleKey : subject.userId,
        ...this.audit.actor(actor),
        organizationId,
        // Changing what a privileged role may do is a critical event, like granting the role.
        severity: roles.some((role) => PRIVILEGED_ROLES.includes(role)) ? 'CRITICAL' : 'WARNING',
        metadata: { ...metadata, roles: [...roles] },
      },
      meta,
      tx,
    );
  }
}
