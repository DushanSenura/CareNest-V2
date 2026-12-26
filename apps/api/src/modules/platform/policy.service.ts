/** The platform sign-in policy, read on the request path and therefore briefly cached. */
import { ConflictException, Injectable } from '@nestjs/common';
import {
  securityPolicyDefaults,
  type SecurityPolicyInput,
  type SecurityPolicyValues,
} from '@carenest/validation';
import { versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';

const KEY = 'security_policy';
/** How long another instance may keep applying the previous policy. */
const CACHE_MS = 15_000;

@Injectable()
export class PolicyService {
  private cached: { at: number; value: SecurityPolicyValues } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async current(): Promise<SecurityPolicyValues> {
    if (this.cached && Date.now() - this.cached.at < CACHE_MS) return this.cached.value;
    const row = await this.prisma.platformSetting.findUnique({ where: { key: KEY } });
    const value = { ...securityPolicyDefaults, ...(row?.value as object | undefined) };
    this.cached = { at: Date.now(), value };
    return value;
  }

  async read() {
    const row = await this.prisma.platformSetting.findUnique({ where: { key: KEY } });
    const value = { ...securityPolicyDefaults, ...(row?.value as object | undefined) };
    const due = new Date();
    due.setUTCFullYear(due.getUTCFullYear() - value.auditRetentionYears);
    return {
      ...value,
      version: row?.version ?? 0,
      updatedAt: row?.updatedAt.toISOString() ?? null,
      auditRecordsPastRetention: await this.prisma.auditLog.count({
        where: { occurredAt: { lt: due } },
      }),
    };
  }

  async update(actor: Principal, { version, ...value }: SecurityPolicyInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      if (version === 0) {
        await tx.platformSetting.create({ data: { key: KEY, value, updatedById: actor.userId } });
      } else {
        const changed = await tx.platformSetting.updateMany({
          where: { key: KEY, version },
          data: { value, updatedById: actor.userId, version: { increment: 1 } },
        });
        if (changed.count !== 1) throw new ConflictException(versionConflict());
      }
      await this.audit.record(
        {
          category: 'SECURITY',
          action: 'platform.security_policy_changed',
          resourceType: 'setting',
          resourceId: KEY,
          severity: 'CRITICAL',
          ...this.audit.actor(actor),
          metadata: {
            mfaForPrivileged: value.mfaForPrivileged,
            passwordMinLength: value.passwordMinLength,
          },
        },
        meta,
        tx,
      );
    });
    this.cached = null;
    return this.read();
  }
}
