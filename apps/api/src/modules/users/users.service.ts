import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  canManageRole,
  isRole,
  mayCoverOrganization,
  type Role,
  roleConflict,
  ROLE_DETAILS,
} from '@carenest/permissions';
import type {
  CreatedUser,
  PendingAccount,
  RoleApprovalSummary,
  UserSummary,
} from '@carenest/types';
import type {
  AssignRoleInput,
  CreateUserInput,
  UpdateUserInput,
  UserQuery,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta, TenantScope } from '../../common/security/principal.js';
import { userScope } from '../../common/security/scope.js';
import type { Prisma, RoleApproval, RoleApprovalKind } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { EmailQueue } from '../../infrastructure/queue/email.queue.js';
import { assertRoleKeepsDutiesApart } from '../access-control/effective.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { CredentialService } from '../auth/credential.service.js';
import { PasswordService } from '../auth/password.service.js';
import { type RevocationReason, SessionService } from '../auth/session.service.js';
import { SubscriptionLimits } from '../subscriptions/limits.js';
import { isPrivileged, needsSecondPerson, summariseApprovals, within } from './approval-rules.js';
import { assignmentOrder, assignmentSelect, toAssignment } from './assignment.js';

/** Explicit selection: password hashes and MFA secrets never leave the data layer. */
const userSelect = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  phone: true,
  status: true,
  lockedUntil: true,
  emailVerifiedAt: true,
  mfaEnabledAt: true,
  lastLoginAt: true,
  version: true,
  // Test roles are managed by their owner and give nobody else a say over the account.
  assignments: { where: { testing: false }, select: assignmentSelect, orderBy: assignmentOrder },
} satisfies Prisma.UserSelect;

type SelectedUser = Prisma.UserGetPayload<{ select: typeof userSelect }>;

type ResolvedAssignment = TenantScope & { roleKey: Role };

type RequestedAssignment = Pick<
  CreateUserInput,
  'role' | 'organizationId' | 'facilityId' | 'branchId'
>;

const invalidAssignment = (
  message = 'The selected organization, facility or branch is not valid.',
) => new BadRequestException({ code: 'INVALID_ASSIGNMENT', message });

const emailInUse = () =>
  new ConflictException({ code: 'EMAIL_IN_USE', message: 'That email address is already in use.' });

type Person = Pick<CreateUserInput, 'email' | 'firstName' | 'lastName' | 'phone'>;

/** Closes the request inside the transaction that carries it out, so it happens exactly once. */
type Claim = (tx: Prisma.TransactionClient) => Promise<void>;

/** Why a privileged grant went through on one person's word. */
const soleApprover = (role: string): Record<string, string> =>
  isPrivileged(role) ? { secondApproval: 'no_other_approver' } : {};

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly credentials: CredentialService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly email: EmailQueue,
    private readonly limits: SubscriptionLimits,
  ) {}

  async list(actor: Principal, query: UserQuery): Promise<Page<UserSummary>> {
    const filters: Prisma.UserRoleWhereInput = {
      roleKey: query.role,
      organizationId: query.organizationId,
      facilityId: query.facilityId,
      testing: false,
    };
    const where: Prisma.UserWhereInput = {
      // Filters can only narrow the caller's scope, never widen it.
      AND: [
        userScope(actor),
        { assignments: { some: filters } },
        { status: query.status },
        query.search
          ? {
              OR: [
                { email: contains(query.search) },
                { firstName: contains(query.search) },
                { lastName: contains(query.search) },
              ],
            }
          : {},
      ],
    };
    const [users, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: userSelect,
        orderBy: [{ lastName: query.sortOrder }, { firstName: query.sortOrder }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.user.count({ where }),
    ]);
    return new Page(
      users.map((user) => this.summarise(actor, user)),
      total,
      query,
    );
  }

  async get(actor: Principal, id: string): Promise<UserSummary> {
    return this.summarise(actor, await this.findVisible(actor, id));
  }

  async create(
    actor: Principal,
    input: CreateUserInput,
    meta: RequestMeta,
  ): Promise<CreatedUser | PendingAccount> {
    const assignment = await this.resolveAssignment(actor, input);
    if (await this.prisma.user.findUnique({ where: { email: input.email } })) throw emailInUse();
    if (await needsSecondPerson(this.prisma, assignment.roleKey, assignment, [actor.userId])) {
      return {
        pendingApproval: await this.requestApproval(
          actor,
          'CREATE_ACCOUNT',
          assignment,
          input,
          meta,
        ),
      };
    }
    const temporaryPassword = this.passwords.temporary();
    const user = await this.insertAccount(actor, input, assignment, temporaryPassword, meta, {
      metadata: soleApprover(assignment.roleKey),
    });
    await this.credentials.issueLink(user, 'EMAIL_VERIFICATION');
    return { user: this.summarise(actor, user), temporaryPassword };
  }

  /**
   * Carries out a request a second person approved. Everything is checked again as of now, against
   * the approver's own authority. A new account gets no password anyone has seen: its holder sets
   * one from the link sent to them.
   */
  async applyApproved(
    actor: Principal,
    request: RoleApproval,
    claim: Claim,
    meta: RequestMeta,
  ): Promise<void> {
    const role = request.roleKey as Role;
    const assignment = await this.resolveAssignment(actor, {
      role,
      organizationId: request.organizationId,
      facilityId: request.facilityId,
      branchId: request.branchId,
    });
    const audit = { requestedBy: request.requestedById, approvalId: request.id };

    if (request.kind === 'CREATE_ACCOUNT') {
      if (await this.prisma.user.findUnique({ where: { email: request.email } })) {
        throw emailInUse();
      }
      const user = await this.insertAccount(
        actor,
        request,
        assignment,
        this.passwords.temporary(),
        meta,
        { claim, metadata: audit },
      );
      await this.credentials.issueLink(user, 'EMAIL_VERIFICATION');
      await this.credentials.issueLink(user, 'PASSWORD_RESET');
      return;
    }

    const user = await this.findManageable(actor, request.userId!);
    if (user.version !== request.userVersion) {
      throw new ConflictException({
        code: 'REQUEST_OUT_OF_DATE',
        message: 'The account changed after this was asked for. Reject it and ask again.',
      });
    }
    const change = { expectedVersion: user.version, claim, metadata: audit };
    if (request.kind === 'ADD_ROLE') {
      this.assertCompatible(user.assignments, assignment);
      await this.grant(actor, user, assignment, meta, change);
    } else {
      await this.replacePrimary(actor, user, assignment, meta, change);
    }
  }

  async update(
    actor: Principal,
    id: string,
    input: UpdateUserInput,
    meta: RequestMeta,
  ): Promise<UserSummary> {
    const current = await this.findManageable(actor, id);
    const { version, ...changes } = input;
    const emailChanged = !!changes.email && changes.email !== current.email;
    if (emailChanged && (await this.prisma.user.findUnique({ where: { email: changes.email } }))) {
      throw emailInUse();
    }

    const user = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.updateMany({
        where: { id, version },
        data: {
          ...changes,
          ...(emailChanged ? { emailVerifiedAt: null } : {}),
          version: { increment: 1 },
        },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      if (emailChanged) {
        // Links already sent to the old address must stop working.
        await tx.accountToken.updateMany({
          where: { userId: id, usedAt: null },
          data: { usedAt: new Date() },
        });
        await this.sessions.revoke({ userId: id }, 'account_changed', tx);
      }
      const result = await tx.user.findUniqueOrThrow({ where: { id }, select: userSelect });
      await this.record(actor, 'account.updated', result, meta, tx, {
        metadata: { fields: Object.keys(changes) },
      });
      return result;
    });
    if (emailChanged) {
      await this.email.send({
        template: 'email-changed',
        to: current.email,
        firstName: user.firstName,
      });
      await this.credentials.issueLink(user, 'EMAIL_VERIFICATION');
    }
    return this.summarise(actor, user);
  }

  /** Replaces the primary role. */
  async assignRole(
    actor: Principal,
    id: string,
    input: AssignRoleInput,
    meta: RequestMeta,
  ): Promise<UserSummary> {
    const user = await this.findManageable(actor, id);
    const assignment = await this.resolveAssignment(actor, input);
    const primary = user.assignments.find((item) => item.isPrimary) ?? user.assignments[0]!;
    const unchanged =
      primary.roleKey === assignment.roleKey &&
      (['organizationId', 'facilityId', 'branchId'] as const).every(
        (key) => primary[key] === assignment[key],
      );
    if (!unchanged && (await this.waits(actor, user, assignment))) {
      return this.ask(actor, 'REPLACE_ROLE', user, assignment, input.version, meta);
    }
    return this.replacePrimary(actor, user, assignment, meta, {
      expectedVersion: input.version,
      metadata: unchanged ? {} : soleApprover(assignment.roleKey),
    });
  }

  /** Grants a further role. The person switches to it when they choose. */
  async addRole(
    actor: Principal,
    id: string,
    input: AssignRoleInput,
    meta: RequestMeta,
  ): Promise<UserSummary> {
    const user = await this.findManageable(actor, id);
    const assignment = await this.resolveAssignment(actor, input);
    this.assertCompatible(user.assignments, assignment);
    if (await this.waits(actor, user, assignment)) {
      return this.ask(actor, 'ADD_ROLE', user, assignment, input.version, meta);
    }
    return this.grant(actor, user, assignment, meta, {
      expectedVersion: input.version,
      metadata: soleApprover(assignment.roleKey),
    });
  }

  private grant(
    actor: Principal,
    user: SelectedUser,
    assignment: ResolvedAssignment,
    meta: RequestMeta,
    options: { expectedVersion: number; claim?: Claim; metadata: Record<string, string> },
  ): Promise<UserSummary> {
    return this.change(actor, user.id, meta, {
      action: 'account.role_granted',
      data: { version: { increment: 1 } },
      expectedVersion: options.expectedVersion,
      before: options.claim,
      also: async (tx) => {
        await assertRoleKeepsDutiesApart(
          tx,
          assignment.organizationId,
          user.id,
          assignment.roleKey,
        );
        await tx.userRole.create({ data: { ...assignment, userId: user.id } });
      },
      metadata: { role: assignment.roleKey, ...options.metadata },
      critical: isPrivileged(assignment.roleKey),
    });
  }

  private replacePrimary(
    actor: Principal,
    user: SelectedUser,
    assignment: ResolvedAssignment,
    meta: RequestMeta,
    options: { expectedVersion: number; claim?: Claim; metadata: Record<string, string> },
  ): Promise<UserSummary> {
    const primary = user.assignments.find((item) => item.isPrimary) ?? user.assignments[0]!;
    this.assertCompatible(
      user.assignments.filter((item) => item.id !== primary.id),
      assignment,
    );
    return this.change(actor, user.id, meta, {
      action: 'account.role_assigned',
      data: { version: { increment: 1 } },
      expectedVersion: options.expectedVersion,
      revoke: 'account_changed',
      before: options.claim,
      also: async (tx) => {
        await assertRoleKeepsDutiesApart(
          tx,
          assignment.organizationId,
          user.id,
          assignment.roleKey,
        );
        await tx.userRole.update({ where: { id: primary.id }, data: assignment });
      },
      metadata: { role: assignment.roleKey, previousRole: primary.roleKey, ...options.metadata },
      critical: isPrivileged(assignment.roleKey) || isPrivileged(primary.roleKey),
    });
  }

  /** Whether this grant has to wait, after refusing one that could never be carried out. */
  private async waits(
    actor: Principal,
    user: SelectedUser,
    assignment: ResolvedAssignment,
  ): Promise<boolean> {
    await assertRoleKeepsDutiesApart(
      this.prisma,
      assignment.organizationId,
      user.id,
      assignment.roleKey,
    );
    return needsSecondPerson(this.prisma, assignment.roleKey, assignment, [actor.userId, user.id]);
  }

  private async ask(
    actor: Principal,
    kind: RoleApprovalKind,
    user: SelectedUser,
    assignment: ResolvedAssignment,
    version: number,
    meta: RequestMeta,
  ): Promise<UserSummary> {
    if (user.version !== version) throw new ConflictException(versionConflict());
    const pendingApproval = await this.requestApproval(actor, kind, assignment, user, meta, user);
    return { ...this.summarise(actor, user), pendingApproval };
  }

  private async requestApproval(
    actor: Principal,
    kind: RoleApprovalKind,
    assignment: ResolvedAssignment,
    person: Person,
    meta: RequestMeta,
    target?: SelectedUser,
  ): Promise<RoleApprovalSummary> {
    const row = await this.prisma.$transaction(async (tx) => {
      const open = await tx.roleApproval.findFirst({
        where: {
          status: 'PENDING',
          roleKey: assignment.roleKey,
          email: { equals: person.email, mode: 'insensitive' },
        },
        select: { id: true },
      });
      if (open) {
        throw new ConflictException({
          code: 'APPROVAL_PENDING',
          message: 'That role is already waiting for approval for this person.',
        });
      }
      const created = await tx.roleApproval.create({
        data: {
          ...assignment,
          kind,
          userId: target?.id,
          userVersion: target?.version,
          email: person.email,
          firstName: person.firstName,
          lastName: person.lastName,
          phone: person.phone,
          requestedById: actor.userId,
        },
      });
      await this.audit.record(
        {
          category: 'SECURITY',
          action: 'account.role_approval_requested',
          resourceType: 'role_approval',
          resourceId: created.id,
          ...this.audit.actor(actor),
          organizationId: assignment.organizationId,
          facilityId: assignment.facilityId,
          severity: 'WARNING',
          metadata: { role: assignment.roleKey, kind },
        },
        meta,
        tx,
      );
      return created;
    });
    return (await summariseApprovals(this.prisma, actor, [row]))[0]!;
  }

  private async insertAccount(
    actor: Principal,
    person: Person,
    assignment: ResolvedAssignment,
    password: string,
    meta: RequestMeta,
    options: { claim?: Claim; metadata: Record<string, string> },
  ): Promise<SelectedUser> {
    const passwordHash = await this.passwords.hash(password);
    return this.prisma.$transaction(async (tx) => {
      await options.claim?.(tx);
      if (assignment.organizationId) {
        await this.limits.assertCanAdd(tx, assignment.organizationId, 'users');
      }
      const created = await tx.user.create({
        data: {
          email: person.email,
          firstName: person.firstName,
          lastName: person.lastName,
          phone: person.phone,
          passwordHash,
          mustChangePassword: true,
          assignments: { create: { ...assignment, isPrimary: true } },
        },
        select: userSelect,
      });
      await this.record(actor, 'account.created', created, meta, tx, {
        metadata: { role: assignment.roleKey, ...options.metadata },
        critical: isPrivileged(assignment.roleKey),
      });
      return created;
    });
  }

  async removeRole(
    actor: Principal,
    id: string,
    assignmentId: string,
    version: number,
    meta: RequestMeta,
  ): Promise<UserSummary> {
    const user = await this.findManageable(actor, id);
    const target = user.assignments.find((item) => item.id === assignmentId);
    if (!target) throw new NotFoundException('Role assignment not found.');
    const remaining = user.assignments.filter((item) => item.id !== assignmentId);
    if (remaining.length === 0) {
      throw new BadRequestException({
        code: 'LAST_ROLE',
        message: 'An account needs at least one role. Suspend the account instead.',
      });
    }
    return this.change(actor, id, meta, {
      action: 'account.role_removed',
      data: { version: { increment: 1 } },
      expectedVersion: version,
      revoke: 'account_changed',
      also: async (tx) => {
        await tx.userRole.delete({ where: { id: assignmentId } });
        if (target.isPrimary) {
          await tx.userRole.update({ where: { id: remaining[0]!.id }, data: { isPrimary: true } });
        }
      },
      metadata: { role: target.roleKey },
      critical: isPrivileged(target.roleKey),
    });
  }

  async setStatus(
    actor: Principal,
    id: string,
    status: 'ACTIVE' | 'SUSPENDED',
    meta: RequestMeta,
  ): Promise<UserSummary> {
    const target = await this.findManageable(actor, id);
    const suspending = status === 'SUSPENDED';
    const organizationId = target.assignments[0]?.organizationId;
    return this.change(actor, id, meta, {
      action: suspending ? 'account.suspended' : 'account.reactivated',
      data: {
        status,
        version: { increment: 1 },
        ...(suspending ? {} : { failedLoginCount: 0, lockedUntil: null }),
      },
      revoke: suspending ? 'account_changed' : undefined,
      // Reactivation takes a place under the plan again.
      before:
        !suspending && target.status === 'SUSPENDED' && organizationId
          ? (tx) => this.limits.assertCanAdd(tx, organizationId, 'users')
          : undefined,
    });
  }

  async unlock(actor: Principal, id: string, meta: RequestMeta): Promise<UserSummary> {
    await this.findManageable(actor, id);
    return this.change(actor, id, meta, {
      action: 'account.unlocked',
      data: { failedLoginCount: 0, lockedUntil: null },
    });
  }

  async revokeSessions(actor: Principal, id: string, meta: RequestMeta): Promise<UserSummary> {
    await this.findManageable(actor, id);
    return this.change(actor, id, meta, {
      action: 'account.sessions_revoked',
      data: {},
      revoke: 'account_changed',
    });
  }

  /** The link goes to the account holder; the administrator never learns a password. */
  async sendPasswordReset(actor: Principal, id: string, meta: RequestMeta): Promise<void> {
    const user = await this.findManageable(actor, id);
    if (user.status !== 'ACTIVE') {
      throw new BadRequestException({
        code: 'ACCOUNT_SUSPENDED',
        message: 'Reactivate the account first.',
      });
    }
    await this.record(actor, 'account.password_reset_sent', user, meta);
    await this.credentials.issueLink(user, 'PASSWORD_RESET');
  }

  private async change(
    actor: Principal,
    id: string,
    meta: RequestMeta,
    options: {
      action: string;
      data: Prisma.UserUpdateManyMutationInput;
      expectedVersion?: number;
      revoke?: RevocationReason;
      before?: (tx: Prisma.TransactionClient) => Promise<unknown>;
      also?: (tx: Prisma.TransactionClient) => Promise<unknown>;
      metadata?: Record<string, string>;
      critical?: boolean;
    },
  ): Promise<UserSummary> {
    const user = await this.prisma.$transaction(async (tx) => {
      await options.before?.(tx);
      // The version check also serializes concurrent role changes to one account.
      const updated = await tx.user.updateMany({
        where: { id, version: options.expectedVersion },
        data: options.data,
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await options.also?.(tx);
      if (options.revoke) await this.sessions.revoke({ userId: id }, options.revoke, tx);
      const result = await tx.user.findUniqueOrThrow({ where: { id }, select: userSelect });
      await this.record(actor, options.action, result, meta, tx, options);
      return result;
    });
    return this.summarise(actor, user);
  }

  /** Several roles must stay inside one organization and respect segregation of duties. */
  private assertCompatible(others: SelectedUser['assignments'], added: ResolvedAssignment): void {
    if (others.some((item) => item.organizationId !== added.organizationId)) {
      throw invalidAssignment('All roles of an account must belong to the same organization.');
    }
    const conflict = roleConflict([
      ...others.map((item) => item.roleKey).filter(isRole),
      added.roleKey,
    ]);
    if (conflict) {
      const [a, b] = conflict.map((role) => ROLE_DETAILS[role].label);
      throw new BadRequestException({
        code: 'ROLE_CONFLICT',
        message: `One person cannot be both ${a} and ${b}.`,
      });
    }
  }

  /** Checks the requested role and place against what the caller is allowed to grant. */
  private async resolveAssignment(
    actor: Principal,
    input: RequestedAssignment,
  ): Promise<ResolvedAssignment> {
    const { role } = input;
    if (!canManageRole(actor.role, role)) {
      throw new ForbiddenException({
        code: 'ROLE_NOT_ALLOWED',
        message: 'You cannot grant this role.',
      });
    }
    if (role === 'GUEST') {
      // A family account without a verified resident link would have no basis.
      throw invalidAssignment('Family accounts are created from family access.');
    }
    if (role === 'SUPER_ADMIN') {
      if (input.organizationId || input.facilityId || input.branchId) {
        throw invalidAssignment('Platform administrators are not tied to an organization.');
      }
      return { roleKey: role, organizationId: null, facilityId: null, branchId: null };
    }

    const organizationId = input.organizationId ?? actor.scope.organizationId;
    const facilityId = input.facilityId ?? null;
    const branchId = input.branchId ?? null;
    if (!organizationId) throw invalidAssignment('Choose an organization.');
    if (!within(actor.scope, { organizationId, facilityId, branchId })) throw invalidAssignment();
    if (!facilityId && !mayCoverOrganization(role)) {
      throw invalidAssignment('This role must be assigned to a facility.');
    }
    if (branchId && !facilityId) throw invalidAssignment('Choose the facility of the branch.');
    if (!branchId && ROLE_DETAILS[role].level === 'branch') {
      throw invalidAssignment('This role must be assigned to a branch.');
    }

    // No new role inside anything that has been archived.
    const open = { archivedAt: null, organization: { archivedAt: null } };
    const found = branchId
      ? await this.prisma.branch.findFirst({
          where: { id: branchId, facilityId: facilityId!, organizationId, facility: open },
        })
      : facilityId
        ? await this.prisma.facility.findFirst({
            where: { id: facilityId, organizationId, ...open },
          })
        : await this.prisma.organization.findFirst({
            where: { id: organizationId, archivedAt: null },
          });
    if (!found) throw invalidAssignment();
    return { roleKey: role, organizationId, facilityId, branchId };
  }

  private async findVisible(actor: Principal, id: string): Promise<SelectedUser> {
    const user = await this.prisma.user.findFirst({
      where: { AND: [{ id }, userScope(actor)] },
      select: userSelect,
    });
    if (!user) throw new NotFoundException('Account not found.');
    return user;
  }

  private async findManageable(actor: Principal, id: string): Promise<SelectedUser> {
    const user = await this.findVisible(actor, id);
    if (!this.isManageable(actor, user)) {
      throw new ForbiddenException({
        code: 'ACCOUNT_NOT_MANAGEABLE',
        message:
          user.id === actor.userId
            ? 'You cannot change your own account here.'
            : 'You cannot manage this account.',
      });
    }
    return user;
  }

  /**
   * Every role the person holds must be one the caller manages, inside the caller's scope.
   * Otherwise, resetting or suspending the account would reach beyond that authority.
   */
  private isManageable(actor: Principal, user: SelectedUser): boolean {
    return (
      user.id !== actor.userId &&
      user.assignments.length > 0 &&
      user.assignments.every(
        (item) =>
          isRole(item.roleKey) &&
          canManageRole(actor.role, item.roleKey) &&
          within(actor.scope, item),
      )
    );
  }

  private summarise(actor: Principal, user: SelectedUser): UserSummary {
    const primary = user.assignments[0];
    if (!primary) throw new NotFoundException('Account not found.');
    const { lockedUntil, emailVerifiedAt, mfaEnabledAt, lastLoginAt, assignments, ...fields } =
      user;
    return {
      ...fields,
      locked: !!lockedUntil && lockedUntil > new Date(),
      emailVerified: !!emailVerifiedAt,
      mfaEnabled: !!mfaEnabledAt,
      lastLoginAt: lastLoginAt?.toISOString() ?? null,
      assignment: toAssignment(primary),
      assignments: assignments.map(toAssignment),
      manageable: this.isManageable(actor, user),
    };
  }

  private record(
    actor: Principal,
    action: string,
    user: SelectedUser,
    meta: RequestMeta,
    tx?: Prisma.TransactionClient,
    options: { metadata?: Record<string, string | string[]>; critical?: boolean } = {},
  ) {
    return this.audit.record(
      {
        category: 'ACCOUNT',
        action,
        resourceType: 'user',
        resourceId: user.id,
        ...this.audit.actor(actor),
        organizationId: user.assignments[0]?.organizationId,
        facilityId: user.assignments[0]?.facilityId,
        severity: options.critical ? 'CRITICAL' : 'INFO',
        metadata: options.metadata,
      },
      meta,
      tx,
    );
  }
}
