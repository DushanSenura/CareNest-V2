import { PRIVILEGED_ROLES } from '@carenest/permissions';
import type { SecurityPolicyValues } from '@carenest/validation';
import { PolicyService } from '../platform/policy.service.js';
import { ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { SESSION_POLICY } from '@carenest/constants';
import { isRole, type Permission } from '@carenest/permissions';
import { randomToken, sha256 } from '../../common/security/crypto.js';
import type { Principal, RequestMeta, TenantScope } from '../../common/security/principal.js';
import { ENV, type Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { applyOverrides } from '../access-control/effective.js';
import { FeatureService } from '../features/feature.service.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { assignmentOrder, pickAssignment, usable } from '../users/assignment.js';
import { TokenService } from './token.service.js';

export type RevocationReason =
  | 'logout'
  | 'logout_all'
  | 'revoked_by_user'
  | 'revoked_by_admin'
  | 'password_changed'
  | 'password_reset'
  | 'account_changed'
  | 'account_locked'
  | 'refresh_reuse';

export interface IssuedSession {
  sessionId: string;
  userId: string;
  rememberMe: boolean;
  refreshToken: string;
  absoluteExpiresAt: Date;
}

const TOUCH_INTERVAL_MS = 60_000;

const status = { select: { status: true } } as const;

const sessionInclude = {
  user: {
    include: {
      assignments: {
        orderBy: assignmentOrder,
        include: {
          role: { include: { permissions: true } },
          organization: status,
          facility: status,
          branch: status,
        },
      },
    },
  },
} satisfies Prisma.UserSessionInclude;

/** The built-in limits, shortened by the platform policy. */
function limits(rememberMe: boolean, policy: SecurityPolicyValues) {
  const built = rememberMe ? SESSION_POLICY.remembered : SESSION_POLICY.standard;
  return {
    idleMinutes: rememberMe ? built.idleMinutes : Math.min(built.idleMinutes, policy.idleMinutes),
    absoluteHours: Math.min(
      built.absoluteHours,
      rememberMe ? policy.rememberedDays * 24 : policy.absoluteHours,
    ),
  };
}

function idleExpiry(
  rememberMe: boolean,
  absolute: Date,
  now: number,
  policy: SecurityPolicyValues,
): Date {
  const { idleMinutes } = limits(rememberMe, policy);
  return new Date(Math.min(now + idleMinutes * 60_000, absolute.getTime()));
}

export function unauthenticated(): UnauthorizedException {
  return new UnauthorizedException({
    code: 'UNAUTHENTICATED',
    message: 'Your session has ended. Please sign in again.',
  });
}

const isPrivileged = (role: string) => (PRIVILEGED_ROLES as readonly string[]).includes(role);

@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
    private readonly policy: PolicyService,
    private readonly features: FeatureService,
  ) {}

  async create(
    userId: string,
    rememberMe: boolean,
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
  ): Promise<IssuedSession> {
    const now = Date.now();
    const policy = await this.policy.current();
    const absoluteExpiresAt = new Date(now + limits(rememberMe, policy).absoluteHours * 3_600_000);
    const refreshToken = randomToken();
    const session = await tx.userSession.create({
      data: {
        userId,
        rememberMe,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        idleExpiresAt: idleExpiry(rememberMe, absoluteExpiresAt, now, policy),
        absoluteExpiresAt,
        refreshTokens: { create: { tokenHash: sha256(refreshToken) } },
      },
    });
    return { sessionId: session.id, userId, rememberMe, refreshToken, absoluteExpiresAt };
  }

  /**
   * Checked on every request, so revocation, suspension and role changes apply immediately.
   * Activity pushes the idle expiry forward.
   */
  async resolve(userId: string, sessionId: string): Promise<Principal | null> {
    const session = await this.prisma.userSession.findFirst({
      where: { id: sessionId, userId, revokedAt: null },
      include: sessionInclude,
    });
    const now = Date.now();
    if (
      !session ||
      session.idleExpiresAt.getTime() <= now ||
      session.absoluteExpiresAt.getTime() <= now
    ) {
      return null;
    }
    const { user } = session;
    const assignment = pickAssignment(
      usable(user.assignments, this.env.ROLE_TESTING_ENABLED),
      session.assignmentId,
    );
    if (user.status !== 'ACTIVE' || !assignment) return null;
    const role = assignment.roleKey;
    if (!isRole(role)) return null;

    let { idleExpiresAt } = session;
    if (now - session.lastActivityAt.getTime() >= TOUCH_INTERVAL_MS) {
      idleExpiresAt = idleExpiry(
        session.rememberMe,
        session.absoluteExpiresAt,
        now,
        await this.policy.current(),
      );
      await this.prisma.userSession.updateMany({
        where: { id: sessionId, revokedAt: null },
        data: { lastActivityAt: new Date(now), idleExpiresAt },
      });
    }

    const scope = await this.narrowedScope(assignment, session);
    return {
      userId,
      sessionId,
      assignmentId: assignment.id,
      role,
      permissions: await this.features.allowed(await this.permissionsOf(userId, assignment), scope),
      scope,
      mustChangePassword: user.mustChangePassword,
      mustEnableMfa:
        !user.mfaEnabledAt && isPrivileged(role) && (await this.policy.current()).mfaForPrivileged,
      idleExpiresAt,
    };
  }

  /**
   * The authority one of a person's roles carries now, for work done on their behalf outside a
   * request. Null when the account, the role or its place no longer allows it.
   */
  async standing(userId: string, assignmentId: string): Promise<Principal | null> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, status: 'ACTIVE' },
      include: sessionInclude.user.include,
    });
    const assignment =
      user && pickAssignment(usable(user.assignments, this.env.ROLE_TESTING_ENABLED), assignmentId);
    if (!user || assignment?.id !== assignmentId || !isRole(assignment.roleKey)) return null;
    return {
      userId,
      sessionId: '',
      assignmentId,
      role: assignment.roleKey,
      permissions: await this.features.allowed(
        await this.permissionsOf(userId, assignment),
        assignment,
      ),
      scope: {
        organizationId: assignment.organizationId,
        facilityId: assignment.facilityId,
        branchId: assignment.branchId,
      },
      mustChangePassword: user.mustChangePassword,
      mustEnableMfa: false,
      idleExpiresAt: new Date(),
    };
  }

  /**
   * The role's grants, adjusted by what the organization's administrators have widened or
   * narrowed for that role and for this person. Platform roles belong to no organization, so
   * nothing adjusts them.
   */
  private async permissionsOf(
    userId: string,
    assignment: {
      roleKey: string;
      organizationId: string | null;
      role: { permissions: { permissionKey: string }[] };
    },
  ): Promise<Set<Permission>> {
    const base = new Set(
      assignment.role.permissions.map((grant) => grant.permissionKey as Permission),
    );
    if (!assignment.organizationId) return base;
    const overrides = await this.prisma.accessOverride.findMany({
      where: {
        organizationId: assignment.organizationId,
        OR: [
          { subject: 'ROLE', roleKey: assignment.roleKey },
          { subject: 'USER', userId },
        ],
      },
      select: { subject: true, effect: true, permissionKey: true },
    });
    return overrides.length ? applyOverrides(base, overrides) : base;
  }

  /**
   * Applies the session's facility or branch choice. A choice that no longer fits the role is
   * ignored, which leaves exactly the scope the role itself grants.
   */
  private async narrowedScope(
    assignment: TenantScope,
    choice: { contextFacilityId: string | null; contextBranchId: string | null },
  ): Promise<TenantScope> {
    const own: TenantScope = {
      organizationId: assignment.organizationId,
      facilityId: assignment.facilityId,
      branchId: assignment.branchId,
    };
    const facilityId = choice.contextFacilityId;
    if (!facilityId || !own.organizationId || own.branchId) return own;
    if (own.facilityId && own.facilityId !== facilityId) return own;

    const facility = await this.prisma.facility.findFirst({
      where: { id: facilityId, organizationId: own.organizationId, status: 'ACTIVE' },
      select: {
        branches: {
          where: { id: choice.contextBranchId ?? undefined, status: 'ACTIVE' },
          select: { id: true },
        },
      },
    });
    if (!facility) return own;
    const branchId =
      choice.contextBranchId && facility.branches.length === 1 ? choice.contextBranchId : null;
    return { organizationId: own.organizationId, facilityId, branchId };
  }

  /** Exchanges a refresh token for a new one. Replaying a spent token ends the session. */
  async rotate(refreshToken: string, csrf: unknown, meta: RequestMeta): Promise<IssuedSession> {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshToken) },
      include: { session: true },
    });
    if (!stored) throw unauthenticated();
    const { session } = stored;
    if (!this.tokens.isCsrfTokenValid(session.id, csrf)) throw unauthenticated();
    if (!(await this.resolve(session.userId, session.id))) throw unauthenticated();

    const raceError = new ConflictException({
      code: 'REFRESH_IN_PROGRESS',
      message: 'The session is already being refreshed.',
    });
    if (stored.usedAt) {
      if (Date.now() - stored.usedAt.getTime() <= SESSION_POLICY.refreshRaceSeconds * 1000) {
        throw raceError;
      }
      await this.prisma.$transaction(async (tx) => {
        await this.revoke({ id: session.id }, 'refresh_reuse', tx);
        await this.audit.record(
          {
            category: 'SECURITY',
            action: 'session.refresh_reuse',
            resourceType: 'session',
            resourceId: session.id,
            actorId: session.userId,
            outcome: 'DENIED',
            severity: 'CRITICAL',
          },
          meta,
          tx,
        );
      });
      throw unauthenticated();
    }

    const next = randomToken();
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.refreshToken.updateMany({
        where: { id: stored.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) throw raceError;
      await tx.refreshToken.create({ data: { sessionId: session.id, tokenHash: sha256(next) } });
    });
    return {
      sessionId: session.id,
      userId: session.userId,
      rememberMe: session.rememberMe,
      refreshToken: next,
      absoluteExpiresAt: session.absoluteExpiresAt,
    };
  }

  async revoke(
    where: Prisma.UserSessionWhereInput,
    reason: RevocationReason,
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<number> {
    const result = await tx.userSession.updateMany({
      where: { ...where, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    return result.count;
  }
}
