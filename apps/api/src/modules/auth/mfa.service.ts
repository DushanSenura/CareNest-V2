import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import { APP, TOKEN_LIFETIME_MINUTES } from '@carenest/constants';
import type { MfaSetup } from '@carenest/types';
import { randomBytes } from 'node:crypto';
import { Secret, TOTP } from 'otpauth';
import QRCode from 'qrcode';
import { decryptSecret, encryptSecret, randomToken, sha256 } from '../../common/security/crypto.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';

const PERIOD_SECONDS = 30;
const RECOVERY_CODE_COUNT = 8;
export const MFA_MAX_ATTEMPTS = 5;

export interface MfaChallenge {
  userId: string;
  rememberMe: boolean;
}

function totp(secret: string, label: string): TOTP {
  return new TOTP({
    issuer: APP.name,
    label,
    secret: Secret.fromBase32(secret),
    algorithm: 'SHA1',
    digits: 6,
    period: PERIOD_SECONDS,
  });
}

const normaliseRecoveryCode = (code: string) => code.toLowerCase().replace(/[^0-9a-f]/g, '');

@Injectable()
export class MfaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Stores a pending secret; it takes effect only after a code from it is confirmed. */
  async begin(user: { id: string; email: string; mfaEnabledAt: Date | null }): Promise<MfaSetup> {
    if (user.mfaEnabledAt) {
      throw new ConflictException({
        code: 'MFA_ALREADY_ENABLED',
        message: 'Multi-factor authentication is already on.',
      });
    }
    const secret = new Secret({ size: 20 }).base32;
    await this.prisma.user.update({
      where: { id: user.id },
      data: { mfaPendingSecret: encryptSecret(this.env.MFA_ENCRYPTION_KEY, secret) },
    });
    return { secret, qrCode: await QRCode.toDataURL(totp(secret, user.email).toString()) };
  }

  /** Returns the recovery codes, which are shown once. */
  async enable(userId: string, code: string): Promise<string[]> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.mfaPendingSecret || user.mfaEnabledAt) {
      throw new BadRequestException({
        code: 'MFA_SETUP_REQUIRED',
        message: 'Start multi-factor setup again.',
      });
    }
    const step = this.matchStep(user.mfaPendingSecret, code);
    if (step === null) {
      throw new BadRequestException({ code: 'INVALID_CODE', message: 'That code is not valid.' });
    }
    const recoveryCodes = Array.from({ length: RECOVERY_CODE_COUNT }, () => {
      const raw = randomBytes(8).toString('hex');
      return `${raw.slice(0, 8)}-${raw.slice(8)}`;
    });
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          mfaSecret: user.mfaPendingSecret,
          mfaPendingSecret: null,
          mfaEnabledAt: new Date(),
          mfaLastStep: step,
        },
      }),
      this.prisma.mfaRecoveryCode.deleteMany({ where: { userId } }),
      this.prisma.mfaRecoveryCode.createMany({
        data: recoveryCodes.map((value) => ({
          userId,
          codeHash: sha256(normaliseRecoveryCode(value)),
        })),
      }),
    ]);
    return recoveryCodes;
  }

  async disable(userId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { mfaSecret: null, mfaPendingSecret: null, mfaEnabledAt: null, mfaLastStep: null },
      }),
      this.prisma.mfaRecoveryCode.deleteMany({ where: { userId } }),
    ]);
  }

  /** Accepts each authenticator code and recovery code only once. */
  async consumeCode(userId: string, code: string): Promise<'totp' | 'recovery' | null> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.mfaSecret) return null;

    if (/^\d{6}$/.test(code)) {
      const step = this.matchStep(user.mfaSecret, code);
      if (step === null) return null;
      const claimed = await this.prisma.user.updateMany({
        where: { id: userId, OR: [{ mfaLastStep: null }, { mfaLastStep: { lt: step } }] },
        data: { mfaLastStep: step },
      });
      return claimed.count === 1 ? 'totp' : null;
    }

    const claimed = await this.prisma.mfaRecoveryCode.updateMany({
      where: { userId, codeHash: sha256(normaliseRecoveryCode(code)), usedAt: null },
      data: { usedAt: new Date() },
    });
    return claimed.count === 1 ? 'recovery' : null;
  }

  async createChallenge(challenge: MfaChallenge): Promise<string> {
    const token = randomToken();
    await this.redis.client.set(
      this.challengeKey(token),
      JSON.stringify(challenge),
      'EX',
      TOKEN_LIFETIME_MINUTES.mfaChallenge * 60,
    );
    return token;
  }

  /** Counts an attempt; the challenge is destroyed after too many. */
  async attemptChallenge(token: string): Promise<MfaChallenge | null> {
    const key = this.challengeKey(token);
    const stored = await this.redis.client.get(key);
    if (!stored) return null;
    const attempts = await this.redis.client.incr(`${key}:attempts`);
    await this.redis.client.expire(`${key}:attempts`, TOKEN_LIFETIME_MINUTES.mfaChallenge * 60);
    if (attempts > MFA_MAX_ATTEMPTS) {
      await this.redis.client.del(key);
      return null;
    }
    return JSON.parse(stored) as MfaChallenge;
  }

  /** True for exactly one caller. */
  async completeChallenge(token: string): Promise<boolean> {
    return (await this.redis.client.del(this.challengeKey(token))) === 1;
  }

  private challengeKey(token: string): string {
    return `${this.env.QUEUE_PREFIX}:mfa:${sha256(token)}`;
  }

  private matchStep(encrypted: string, code: string): number | null {
    const secret = decryptSecret(this.env.MFA_ENCRYPTION_KEY, encrypted);
    const now = Date.now();
    const delta = totp(secret, APP.name).validate({ token: code, timestamp: now, window: 1 });
    return delta === null ? null : Math.floor(now / 1000 / PERIOD_SECONDS) + delta;
  }
}
