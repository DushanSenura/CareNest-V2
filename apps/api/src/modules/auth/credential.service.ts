import { NotificationsService } from '../notifications/notifications.service.js';
import { PolicyService } from '../platform/policy.service.js';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { LOCKOUT_POLICY, TOKEN_LIFETIME_MINUTES } from '@carenest/constants';
import { passwordContainsEmail } from '@carenest/validation';
import { randomToken, sha256 } from '../../common/security/crypto.js';
import type { RequestMeta } from '../../common/security/principal.js';
import { ENV, type Env } from '../../config/env.js';
import type { AccountTokenPurpose, Prisma, User } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { EmailQueue } from '../../infrastructure/queue/email.queue.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';

type Recipient = Pick<User, 'id' | 'email' | 'firstName'>;

const invalidLink = () =>
  new BadRequestException({
    code: 'INVALID_TOKEN',
    message: 'This link is invalid, expired or already used.',
  });

/** Passwords, lockout and the single-use links delivered by email. */
@Injectable()
export class CredentialService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly email: EmailQueue,
    @Inject(ENV) private readonly env: Env,
    private readonly policy: PolicyService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Counts a failed password or code. Locking also ends the account's sessions. */
  async registerFailure(user: Recipient, meta: RequestMeta): Promise<void> {
    const { failedLoginCount } = await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: { increment: 1 } },
      select: { failedLoginCount: true },
    });
    if (failedLoginCount < LOCKOUT_POLICY.maxFailures) return;

    const locked = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.user.updateMany({
        where: { id: user.id, failedLoginCount: { gte: LOCKOUT_POLICY.maxFailures } },
        data: {
          failedLoginCount: 0,
          lockedUntil: new Date(Date.now() + LOCKOUT_POLICY.lockMinutes * 60_000),
        },
      });
      if (claimed.count !== 1) return false;
      await this.sessions.revoke({ userId: user.id }, 'account_locked', tx);
      await this.audit.record(
        {
          category: 'SECURITY',
          action: 'account.locked',
          resourceType: 'user',
          resourceId: user.id,
          actorId: user.id,
          severity: 'WARNING',
        },
        meta,
        tx,
      );
      return true;
    });
    if (locked) {
      await this.email.send({
        template: 'account-locked',
        to: user.email,
        firstName: user.firstName,
      });
      await this.tellAdministrators(user.id);
    }
  }

  /** Whoever watches security where the locked account works is told, without naming it. */
  private async tellAdministrators(userId: string) {
    const places = await this.prisma.userRole.findMany({
      where: { userId },
      select: { organizationId: true },
    });
    const watchers = await this.prisma.user.findMany({
      where: {
        id: { not: userId },
        status: 'ACTIVE',
        assignments: {
          some: {
            organizationId: { in: places.flatMap((row) => row.organizationId ?? []) },
            facilityId: null,
            role: { permissions: { some: { permissionKey: 'security.monitor' } } },
          },
        },
      },
      select: { id: true },
    });
    await this.notifications.send({
      userIds: watchers.map((row) => row.id),
      category: 'ALERT',
      title: 'An account was locked after repeated sign-in failures',
      path: 'security-events',
    });
  }

  async assertAcceptable(password: string, email: string): Promise<void> {
    const { passwordMinLength } = await this.policy.current();
    if (password.length < passwordMinLength) {
      throw new BadRequestException({
        code: 'WEAK_PASSWORD',
        message: `Use at least ${passwordMinLength} characters.`,
      });
    }
    if (passwordContainsEmail(password, email)) {
      throw new BadRequestException({
        code: 'WEAK_PASSWORD',
        message: 'Choose a password that does not contain your email name.',
      });
    }
  }

  /** Replaces any earlier unused link for the same purpose. */
  async issueLink(user: Recipient, purpose: AccountTokenPurpose): Promise<void> {
    const reset = purpose === 'PASSWORD_RESET';
    const minutes = reset
      ? TOKEN_LIFETIME_MINUTES.passwordReset
      : TOKEN_LIFETIME_MINUTES.emailVerification;
    const token = randomToken();
    await this.prisma.$transaction([
      this.prisma.accountToken.updateMany({
        where: { userId: user.id, purpose, usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.prisma.accountToken.create({
        data: {
          userId: user.id,
          purpose,
          tokenHash: sha256(token),
          expiresAt: new Date(Date.now() + minutes * 60_000),
        },
      }),
    ]);
    const link = new URL(reset ? '/reset-password' : '/verify', this.env.APP_URL);
    // A fragment is never sent to servers, so the token stays out of access logs.
    link.hash = new URLSearchParams({ token }).toString();
    await this.email.send({
      template: reset ? 'password-reset' : 'email-verification',
      to: user.email,
      firstName: user.firstName,
      link: link.toString(),
    });
  }

  /** Answers identically whether or not the address belongs to an account. */
  async requestPasswordReset(email: string, meta: RequestMeta): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.status !== 'ACTIVE') return;
    await this.audit.record(
      {
        category: 'AUTH',
        action: 'auth.password_reset_requested',
        resourceType: 'user',
        resourceId: user.id,
        actorId: user.id,
      },
      meta,
    );
    await this.issueLink(user, 'PASSWORD_RESET');
  }

  async resetPassword(token: string, password: string, meta: RequestMeta): Promise<void> {
    const record = await this.findLink(token, 'PASSWORD_RESET');
    await this.assertAcceptable(password, record.user.email);
    const passwordHash = await this.passwords.hash(password);

    await this.prisma.$transaction(async (tx) => {
      await this.claim(record.id, tx);
      await tx.user.update({
        where: { id: record.userId },
        data: {
          passwordHash,
          passwordChangedAt: new Date(),
          mustChangePassword: false,
          failedLoginCount: 0,
          lockedUntil: null,
          // Receiving the link proves control of the address.
          emailVerifiedAt: record.user.emailVerifiedAt ?? new Date(),
        },
      });
      await this.sessions.revoke({ userId: record.userId }, 'password_reset', tx);
      await this.audit.record(
        {
          category: 'AUTH',
          action: 'auth.password_reset',
          resourceType: 'user',
          resourceId: record.userId,
          actorId: record.userId,
        },
        meta,
        tx,
      );
    });
    await this.notifyPasswordChanged(record.user);
  }

  async verifyEmail(token: string, meta: RequestMeta): Promise<void> {
    const record = await this.findLink(token, 'EMAIL_VERIFICATION');
    await this.prisma.$transaction(async (tx) => {
      await this.claim(record.id, tx);
      await tx.user.update({
        where: { id: record.userId },
        data: { emailVerifiedAt: new Date() },
      });
      await this.audit.record(
        {
          category: 'ACCOUNT',
          action: 'account.email_verified',
          resourceType: 'user',
          resourceId: record.userId,
          actorId: record.userId,
        },
        meta,
        tx,
      );
    });
  }

  async notifyPasswordChanged(user: Recipient): Promise<void> {
    await this.email.send({
      template: 'password-changed',
      to: user.email,
      firstName: user.firstName,
    });
  }

  private async findLink(token: string, purpose: AccountTokenPurpose) {
    const record = await this.prisma.accountToken.findUnique({
      where: { tokenHash: sha256(token) },
      include: { user: true },
    });
    if (
      !record ||
      record.purpose !== purpose ||
      record.usedAt ||
      record.expiresAt <= new Date() ||
      record.user.status !== 'ACTIVE'
    ) {
      throw invalidLink();
    }
    return record;
  }

  private async claim(id: string, tx: Prisma.TransactionClient): Promise<void> {
    const claimed = await tx.accountToken.updateMany({
      where: { id, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (claimed.count !== 1) throw invalidLink();
  }
}
