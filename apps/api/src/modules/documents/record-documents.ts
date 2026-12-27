/**
 * Files kept with a supplier, a supplier invoice, an asset or an expense. The caller has already been allowed to reach the owner:
 * this only stores, lists, returns and archives.
 */
import { ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { RecordDocumentEntry } from '@carenest/types';
import { createHash, randomUUID } from 'node:crypto';
import type { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { StorageService } from '../../infrastructure/storage/storage.service.js';
import { namesOf } from '../residents/records.js';
import { inspectFile } from './files.js';

export type RecordOwner =
  | { supplierId: string }
  | { assetId: string }
  | { expenseId: string }
  | { supplierInvoiceId: string };
export interface RecordFile {
  originalname: string;
  buffer: Buffer;
}

const unavailable = () => {
  throw new ServiceUnavailableException('Files cannot be stored right now.');
};

export async function listRecordDocuments(
  prisma: PrismaService,
  owner: RecordOwner,
): Promise<RecordDocumentEntry[]> {
  const rows = await prisma.recordDocument.findMany({
    where: owner,
    orderBy: { createdAt: 'desc' },
  });
  const names = await namesOf(
    prisma,
    rows.map((row) => row.uploadedById),
  );
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    fileName: row.fileName,
    mimeType: row.mimeType,
    uploadedBy: names(row.uploadedById),
    at: row.createdAt.toISOString(),
    archivedReason: row.archivedReason,
  }));
}

export async function addRecordDocument(
  prisma: PrismaService,
  storage: StorageService,
  owner: RecordOwner & { organizationId: string },
  input: { title: string; uploadedById: string; file: RecordFile },
  audit: (tx: Prisma.TransactionClient, id: string) => Promise<unknown>,
) {
  const { mimeType, fileName } = inspectFile(input.file.buffer, input.file.originalname);
  await storage.assertClean(input.file.buffer);
  const storageKey = `records/${owner.organizationId}/${randomUUID()}`;
  await storage.put(storageKey, input.file.buffer, mimeType).catch(unavailable);
  try {
    return await prisma.$transaction(async (tx) => {
      const row = await tx.recordDocument.create({
        data: {
          ...owner,
          title: input.title,
          fileName,
          mimeType,
          sizeBytes: input.file.buffer.length,
          sha256: createHash('sha256').update(input.file.buffer).digest('hex'),
          storageKey,
          uploadedById: input.uploadedById,
        },
      });
      await audit(tx, row.id);
      return { id: row.id };
    });
  } catch (error) {
    // No record points at the object, so it must not stay behind.
    await storage.remove(storageKey).catch(() => undefined);
    throw error;
  }
}

export async function findRecordDocument(prisma: PrismaService, id: string) {
  const row = await prisma.recordDocument.findUnique({ where: { id } });
  if (!row) throw new NotFoundException('Document not found.');
  return row;
}

export async function readRecordDocument(
  storage: StorageService,
  row: { storageKey: string; fileName: string; mimeType: string; sizeBytes: number },
) {
  const stream = await storage.get(row.storageKey).catch(unavailable);
  return { stream, fileName: row.fileName, mimeType: row.mimeType, size: row.sizeBytes };
}

export async function archiveRecordDocument(
  tx: Prisma.TransactionClient,
  id: string,
  reason: string,
) {
  const changed = await tx.recordDocument.updateMany({
    where: { id, archivedAt: null },
    data: { archivedAt: new Date(), archivedReason: reason },
  });
  if (changed.count !== 1) throw new ConflictException('That document is already archived.');
}
