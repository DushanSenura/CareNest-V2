import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { hmacSha256 } from '../../common/security/crypto.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ENV, type Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

export type AuditCategory =
  | 'AUTH'
  | 'SECURITY'
  | 'ACCOUNT'
  | 'ORGANIZATION'
  | 'PLATFORM'
  | 'RESIDENT'
  | 'ADMISSION'
  | 'CLINICAL'
  | 'MEDICATION'
  | 'INCIDENT'
  | 'WORKFORCE'
  | 'PAYROLL'
  | 'SCHEDULE'
  | 'NUTRITION'
  | 'KITCHEN'
  | 'ENGAGEMENT'
  | 'VISITOR'
  | 'TRANSPORT'
  | 'INVENTORY'
  | 'PROCUREMENT'
  | 'MAINTENANCE'
  | 'FINANCE'
  | 'FAMILY'
  | 'COMMUNICATION'
  | 'REPORT';

export interface AuditEvent {
  category: AuditCategory;
  /** Dotted verb, e.g. `auth.login`. */
  action: string;
  resourceType: string;
  resourceId?: string | null;
  outcome?: 'SUCCESS' | 'FAILURE' | 'DENIED';
  severity?: 'INFO' | 'WARNING' | 'CRITICAL';
  actorId?: string | null;
  actorRole?: string | null;
  organizationId?: string | null;
  facilityId?: string | null;
  /** Small, non-clinical values only. Credential-like keys are redacted. */
  metadata?: Record<string, string | number | boolean | null | string[]>;
}

const GENESIS = '0'.repeat(64);
const SENSITIVE_KEY = /pass|token|secret|code(?!d)|cookie|hash/i;

type ChainedRecord = Omit<Prisma.AuditLogUncheckedCreateInput, 'hash' | 'sequence'> & {
  previousHash: string;
};

/** Key order must not affect the digest: PostgreSQL's JSON storage reorders object keys. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export function redact(metadata: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(metadata).map(([key, value]) => [
      key,
      SENSITIVE_KEY.test(key) ? '[redacted]' : value,
    ]),
  );
}

function digest(key: string, record: ChainedRecord): string {
  const occurredAt = new Date(record.occurredAt).toISOString();
  return hmacSha256(key, canonicalJson({ ...record, occurredAt }));
}

@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Pass the surrounding transaction so a change and its audit record commit together. */
  async record(
    event: AuditEvent,
    meta: RequestMeta | null,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    if (!tx) {
      await this.prisma.$transaction((own) => this.record(event, meta, own));
      return;
    }
    // Serializes appends so every record links to its true predecessor.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('carenest.audit_logs'))`;
    const last = await tx.auditLog.findFirst({
      orderBy: { sequence: 'desc' },
      select: { hash: true },
    });
    const record: ChainedRecord = {
      id: randomUUID(),
      occurredAt: new Date(),
      actorId: event.actorId ?? null,
      actorRole: event.actorRole ?? null,
      organizationId: event.organizationId ?? null,
      facilityId: event.facilityId ?? null,
      category: event.category,
      action: event.action,
      resourceType: event.resourceType,
      resourceId: event.resourceId ?? null,
      outcome: event.outcome ?? 'SUCCESS',
      severity: event.severity ?? 'INFO',
      requestId: meta?.requestId ?? null,
      ipAddress: meta?.ipAddress ?? null,
      metadata: redact(event.metadata ?? {}) as Prisma.InputJsonObject,
      previousHash: last?.hash ?? GENESIS,
    };
    await tx.auditLog.create({
      data: { ...record, hash: digest(this.env.AUDIT_HMAC_KEY, record) },
    });
  }

  /** Convenience for an action taken by a signed-in user. */
  actor(principal: Principal): Pick<AuditEvent, 'actorId' | 'actorRole'> {
    return { actorId: principal.userId, actorRole: principal.role };
  }

  /** Recomputes the chain. Returns the first sequence number that does not verify. */
  async verifyChain(batchSize = 500): Promise<{ checked: number; brokenAt: string | null }> {
    let previous = GENESIS;
    let cursor = 0n;
    let checked = 0;
    for (;;) {
      const rows = await this.prisma.auditLog.findMany({
        where: { sequence: { gt: cursor } },
        orderBy: { sequence: 'asc' },
        take: batchSize,
      });
      if (rows.length === 0) return { checked, brokenAt: null };
      for (const { sequence, hash, ...record } of rows) {
        const expected = digest(this.env.AUDIT_HMAC_KEY, record as ChainedRecord);
        if (record.previousHash !== previous || expected !== hash) {
          return { checked, brokenAt: sequence.toString() };
        }
        previous = hash;
        cursor = sequence;
        checked += 1;
      }
    }
  }
}
