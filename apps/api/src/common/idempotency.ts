/**
 * Runs a critical operation at most once per caller and key. A repeat of the same request returns
 * the first result; the same key with different content is refused.
 */
import { BadRequestException, ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../infrastructure/database/prisma.service.js';
import { canonicalJson } from '../modules/audit-logs/audit.service.js';

const KEY = /^[A-Za-z0-9-]{8,80}$/;

export async function runOnce<T extends Prisma.InputJsonObject>(
  prisma: PrismaService,
  userId: string,
  key: string | undefined,
  operation: string,
  body: unknown,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  if (!key || !KEY.test(key)) {
    throw new BadRequestException({
      code: 'IDEMPOTENCY_KEY_REQUIRED',
      message: 'Send an Idempotency-Key header for this operation.',
    });
  }
  const requestHash = createHash('sha256').update(canonicalJson({ operation, body })).digest('hex');
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`carenest.idempotency.${userId}.${key}`}))`;
    const earlier = await tx.idempotencyRecord.findUnique({
      where: { userId_key: { userId, key } },
    });
    if (earlier) {
      if (earlier.requestHash !== requestHash) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_MISMATCH',
          message: 'This request key was already used for something else.',
        });
      }
      return earlier.response as T;
    }
    const response = await work(tx);
    await tx.idempotencyRecord.create({ data: { userId, key, requestHash, response } });
    return response;
  });
}
