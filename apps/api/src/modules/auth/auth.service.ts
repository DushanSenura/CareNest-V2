import { NotificationsService } from '../notifications/notifications.service.js';
import { BadRequestException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import type { CurrentUser, LoginHistoryEntry, SessionSummary } from '@carenest/types';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ENV, type Env } from '../../config/env.js';
import type { User } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import {
  assignmentOrder,
  assignmentSelect,
  isTenantOpen,
  toAssignment,
  usable,
} from '../users/assignment.js';
import { CredentialService } from './credential.service.js';
import { MfaService } from './mfa.service.js';
import { PasswordService } from './password.service.js';
import { type IssuedSession, SessionService, unauthenticated } from './session.service.js';

export type SignInOutcome =
  | { status: 'authenticated'; session: IssuedSession }
  | { status: 'mfa_required'; challengeToken: string };

/** One message for every sign-in failure, so accounts and lock state are not disclosed. */
const rejected = () =>
  new UnauthorizedException({
    code: 'INVALID_CREDENTIALS',
    message:
      'Sign-in failed. Check your details; after repeated failures an account is locked for a short time.',
  });

const wrongPassword = () =>
  new BadRequestException({ code: 'WRONG_PASSWORD', message: 'Your password is not correct.' });

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly credentials: CredentialService,
    private readonly mfa: MfaService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
    private readonly notifications: NotificationsService,
  ) {}

  async login(
    input: { email: string; password: string; rememberMe: boolean },
    meta: RequestMeta,
  ): Promise<SignInOutcome> {
    const user = await this.findForSignIn({ email: input.email });
    const passwordMatches = await this.passwords.verify(user?.passwordHash, input.password);
    const locked = !!user?.lockedUntil && user.lockedUntil > new Date();

    if (!user || !passwordMatches || locked || !this.maySignIn(user)) {
      await this.recordFailedLogin(user, meta, !user ? 'unknown' : locked ? 'locked' : 'rejected');
      if (user && !passwordMatches && !locked) await this.credentials.registerFailure(user, meta);
      throw rejected();
    }

    if (user.mfaEnabledAt) {
      const challengeToken = await this.mfa.createChallenge({
        userId: user.id,
        rememberMe: input.rememberMe,
      });
      return { status: 'mfa_required', challengeToken };
    }
    return { status: 'authenticated', session: await this.start(user, input.rememberMe, meta) };
  }

  async completeMfa(challengeToken: string, code: string, meta: RequestMeta) {
    const challenge = await this.mfa.attemptChallenge(challengeToken);
    const user = challenge && (await this.findForSignIn({ id: challenge.userId }));
    if (!challenge || !user || !this.maySignIn(user)) throw rejected();
    if (user.lockedUntil && user.lockedUntil > new Date()) throw rejected();

    const method = await this.mfa.consumeCode(user.id, code);
    if (!method) {
      await this.recordFailedLogin(user, meta, 'second_factor');
      await this.credentials.registerFailure(user, meta);
      throw new UnauthorizedException({ code: 'INVALID_CODE', message: 'That code is not valid.' });
    }
    if (!(await this.mfa.completeChallenge(challengeToken))) throw rejected();
    return this.start(user, challenge.rememberMe, meta, method);
  }

  /** Opens a session for an account that has already proved its identity. */
  async start(
    user: User,
    rememberMe: boolean,
    meta: RequestMeta,
    method = 'password',
  ): Promise<IssuedSession> {
    // New means: this account has signed in before, but never from this browser and address.
    const [earlier, familiar] = await Promise.all([
      this.prisma.userSession.count({ where: { userId: user.id } }),
      this.prisma.userSession.count({
        where: { userId: user.id, userAgent: meta.userAgent, ipAddress: meta.ipAddress },
      }),
    ]);
    const unfamiliar = earlier > 0 && familiar === 0;
    const issued = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
      });
      const session = await this.sessions.create(user.id, rememberMe, meta, tx);
      await this.audit.record(
        {
          category: 'AUTH',
          action: 'auth.login',
          resourceType: 'session',
          resourceId: session.sessionId,
          actorId: user.id,
          metadata: { method },
        },
        meta,
        tx,
      );
      if (unfamiliar) {
        await this.audit.record(
          {
            category: 'SECURITY',
            action: 'auth.new_device',
            resourceType: 'session',
            resourceId: session.sessionId,
            actorId: user.id,
            severity: 'WARNING',
          },
          meta,
          tx,
        );
      }
      return session;
    });
    if (unfamiliar) {
      await this.notifications.send({
        userIds: [user.id],
        category: 'ALERT',
        title: 'A new browser or address signed in to your account',
        path: 'account',
      });
    }
    return issued;
  }

  findForSignIn(where: { id: string } | { email: string }) {
    return this.prisma.user.findUnique({
      where,
      include: { assignments: { select: assignmentSelect } },
    });
  }

  maySignIn(user: NonNullable<Awaited<ReturnType<AuthService['findForSignIn']>>>): boolean {
    return user.status === 'ACTIVE' && user.assignments.some(isTenantOpen);
  }

  async currentUser(userId: string, sessionId: string): Promise<CurrentUser> {
    const principal = await this.sessions.resolve(userId, sessionId);
    if (!principal) throw unauthenticated();
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        assignments: { select: assignmentSelect, orderBy: assignmentOrder },
        sessions: { where: { id: sessionId } },
      },
    });
    const session = user.sessions[0];
    const active = user.assignments.find((item) => item.id === principal.assignmentId);
    if (!active || !session) throw unauthenticated();

    const { organizationId, facilityId, branchId } = principal.scope;
    const settings = organizationId
      ? await this.prisma.organizationSettings.findUnique({ where: { organizationId } })
      : null;
    const named = { id: true, name: true } as const;
    const [facility, branch] = await Promise.all([
      facilityId
        ? this.prisma.facility.findUnique({ where: { id: facilityId }, select: named })
        : null,
      branchId ? this.prisma.branch.findUnique({ where: { id: branchId }, select: named }) : null,
    ]);
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      assignment: toAssignment(active),
      assignments: usable(user.assignments, this.env.ROLE_TESTING_ENABLED).map(toAssignment),
      roleTesting:
        this.env.ROLE_TESTING_ENABLED &&
        user.assignments.some((item) => item.roleKey === 'SUPER_ADMIN' && !item.testing),
      context: { facility, branch },
      permissions: [...principal.permissions].sort(),
      mustChangePassword: user.mustChangePassword,
      mustEnableMfa: principal.mustEnableMfa,
      offlineCare: settings?.offlineCare ?? false,
      brand: settings && {
        name: settings.displayName,
        logo: settings.logoKey ? settings.version : null,
      },
      emailVerified: !!user.emailVerifiedAt,
      mfaEnabled: !!user.mfaEnabledAt,
      session: {
        id: session.id,
        rememberMe: session.rememberMe,
        idleExpiresAt: session.idleExpiresAt.toISOString(),
        absoluteExpiresAt: session.absoluteExpiresAt.toISOString(),
      },
    };
  }

  async logout(principal: Principal, meta: RequestMeta, everywhere: boolean): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const count = await this.sessions.revoke(
        everywhere ? { userId: principal.userId } : { id: principal.sessionId },
        everywhere ? 'logout_all' : 'logout',
        tx,
      );
      await this.audit.record(
        {
          category: 'AUTH',
          action: everywhere ? 'auth.logout_all' : 'auth.logout',
          resourceType: 'session',
          resourceId: principal.sessionId,
          ...this.audit.actor(principal),
          metadata: { sessionsEnded: count },
        },
        meta,
        tx,
      );
    });
  }

  async listSessions(principal: Principal): Promise<SessionSummary[]> {
    const now = new Date();
    const sessions = await this.prisma.userSession.findMany({
      where: {
        userId: principal.userId,
        revokedAt: null,
        idleExpiresAt: { gt: now },
        absoluteExpiresAt: { gt: now },
      },
      orderBy: { lastActivityAt: 'desc' },
      take: 50,
    });
    return sessions.map((session) => ({
      id: session.id,
      current: session.id === principal.sessionId,
      ipAddress: session.ipAddress,
      userAgent: session.userAgent,
      createdAt: session.createdAt.toISOString(),
      lastActivityAt: session.lastActivityAt.toISOString(),
    }));
  }

  /** Scoped to the caller, so another user's session ID has no effect. */
  async revokeSession(
    principal: Principal,
    sessionId: string,
    meta: RequestMeta,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const count = await this.sessions.revoke(
        { id: sessionId, userId: principal.userId },
        'revoked_by_user',
        tx,
      );
      if (count === 0) return false;
      await this.audit.record(
        {
          category: 'AUTH',
          action: 'auth.session_revoked',
          resourceType: 'session',
          resourceId: sessionId,
          ...this.audit.actor(principal),
        },
        meta,
        tx,
      );
      return true;
    });
  }

  async loginHistory(principal: Principal): Promise<LoginHistoryEntry[]> {
    const events = await this.prisma.auditLog.findMany({
      where: { actorId: principal.userId, category: { in: ['AUTH', 'SECURITY'] } },
      orderBy: { sequence: 'desc' },
      take: 30,
    });
    return events.map((event) => ({
      id: event.id,
      action: event.action,
      outcome: event.outcome,
      ipAddress: event.ipAddress,
      occurredAt: event.occurredAt.toISOString(),
    }));
  }

  async changePassword(
    principal: Principal,
    input: { currentPassword: string; newPassword: string },
    meta: RequestMeta,
  ): Promise<void> {
    const user = await this.confirmPassword(principal, input.currentPassword, meta);
    if (input.currentPassword === input.newPassword) {
      throw new BadRequestException({
        code: 'WEAK_PASSWORD',
        message: 'The new password must differ from the current one.',
      });
    }
    await this.credentials.assertAcceptable(input.newPassword, user.email);
    const passwordHash = await this.passwords.hash(input.newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          passwordChangedAt: new Date(),
          mustChangePassword: false,
          failedLoginCount: 0,
        },
      });
      await this.sessions.revoke(
        { userId: user.id, id: { not: principal.sessionId } },
        'password_changed',
        tx,
      );
      await this.audit.record(
        {
          category: 'AUTH',
          action: 'auth.password_changed',
          resourceType: 'user',
          resourceId: user.id,
          ...this.audit.actor(principal),
        },
        meta,
        tx,
      );
    });
    await this.credentials.notifyPasswordChanged(user);
  }

  async enableMfa(principal: Principal, code: string, meta: RequestMeta): Promise<string[]> {
    const recoveryCodes = await this.mfa.enable(principal.userId, code);
    await this.recordOwnChange(principal, 'auth.mfa_enabled', meta);
    return recoveryCodes;
  }

  async disableMfa(
    principal: Principal,
    input: { password: string; code: string },
    meta: RequestMeta,
  ): Promise<void> {
    const user = await this.confirmPassword(principal, input.password, meta);
    if (!(await this.mfa.consumeCode(user.id, input.code))) {
      await this.credentials.registerFailure(user, meta);
      throw new BadRequestException({ code: 'INVALID_CODE', message: 'That code is not valid.' });
    }
    await this.mfa.disable(user.id);
    await this.recordOwnChange(principal, 'auth.mfa_disabled', meta);
  }

  async confirmPassword(principal: Principal, password: string, meta: RequestMeta): Promise<User> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: principal.userId } });
    if (!(await this.passwords.verify(user.passwordHash, password))) {
      await this.credentials.registerFailure(user, meta);
      throw wrongPassword();
    }
    return user;
  }

  private recordOwnChange(principal: Principal, action: string, meta: RequestMeta) {
    return this.audit.record(
      {
        category: 'SECURITY',
        action,
        resourceType: 'user',
        resourceId: principal.userId,
        ...this.audit.actor(principal),
      },
      meta,
    );
  }

  private recordFailedLogin(user: User | null, meta: RequestMeta, reason: string) {
    // The attempted email is not stored: it may be a mistyped password or personal data.
    return this.audit.record(
      {
        category: 'AUTH',
        action: 'auth.login_failed',
        resourceType: 'user',
        resourceId: user?.id,
        actorId: user?.id,
        outcome: 'FAILURE',
        severity: 'WARNING',
        metadata: { reason },
      },
      meta,
    );
  }
}
