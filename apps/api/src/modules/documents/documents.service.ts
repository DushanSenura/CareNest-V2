import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { DocumentSummary } from '@carenest/types';
import type { UploadDocumentInput } from '@carenest/validation';
import { createHash, randomUUID } from 'node:crypto';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import {
  applicationCategories,
  documentCategories,
  ENDED,
  placeFilter,
  residentScope,
  seesProfiles,
} from '../residents/access.js';
import { namesOf } from '../residents/records.js';
import { inspectFile } from './files.js';

/** What a document is attached to, after the caller's right to it has been checked. */
export type Owner = { residentId: string } | { applicationId: string };

interface Reachable {
  organizationId: string;
  facilityId: string;
  /** Filter selecting every document of this owner. */
  where: Prisma.ResidentDocumentWhereInput;
  residentId: string | null;
  applicationId: string | null;
  closed: boolean;
  categories: DocumentSummary['category'][];
}

export interface UploadedDocument {
  originalname: string;
  buffer: Buffer;
}

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: Principal, owner: Owner): Promise<DocumentSummary[]> {
    const target = await this.reach(actor, owner);
    const rows = await this.prisma.residentDocument.findMany({
      where: { AND: [target.where, { category: { in: target.categories } }] },
      include: { replacedBy: { select: { id: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.uploadedById),
    );
    return rows.map((row) => ({
      id: row.id,
      category: row.category,
      title: row.title,
      fileName: row.fileName,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      uploadedBy: names(row.uploadedById),
      createdAt: row.createdAt.toISOString(),
      archivedAt: row.archivedAt?.toISOString() ?? null,
      archivedReason: row.archivedReason,
      replacesId: row.replacesId,
      replaced: !!row.replacedBy,
    }));
  }

  async upload(
    actor: Principal,
    owner: Owner,
    input: UploadDocumentInput,
    file: UploadedDocument,
    meta: RequestMeta,
  ): Promise<{ id: string }> {
    const target = await this.reach(actor, owner);
    if (target.closed) {
      throw new ConflictException({
        code: 'RECORD_CLOSED',
        message: 'This record is closed, so documents cannot be added.',
      });
    }
    this.assertCategory(target, input.category);
    const { fileName, mimeType } = inspectFile(file.buffer, file.originalname);
    await this.storage.assertClean(file.buffer);
    // The key reveals nothing about the person or the file.
    const storageKey = `documents/${target.organizationId}/${randomUUID()}`;
    await this.store(() => this.storage.put(storageKey, file.buffer, mimeType));
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (input.replacesId) {
          const previous = await tx.residentDocument.findFirst({
            where: {
              AND: [
                target.where,
                { id: input.replacesId, archivedAt: null, replacedBy: null },
                { category: { in: target.categories } },
              ],
            },
          });
          if (!previous) throw new NotFoundException('The document to replace was not found.');
        }
        const row = await tx.residentDocument.create({
          data: {
            ...input,
            organizationId: target.organizationId,
            residentId: target.residentId,
            applicationId: target.applicationId,
            fileName,
            mimeType,
            sizeBytes: file.buffer.length,
            sha256: createHash('sha256').update(file.buffer).digest('hex'),
            storageKey,
            uploadedById: actor.userId,
          },
        });
        await this.record(actor, 'document.uploaded', row.id, target, meta, tx, input.category);
        return { id: row.id };
      });
    } catch (error) {
      // No record points at the object, so it must not stay behind.
      await this.storage
        .remove(storageKey)
        .catch(() => this.logger.error(`Orphaned object ${storageKey}`));
      throw error;
    }
  }

  /** The file passes through the API, so every download is authorized and recorded. */
  async download(actor: Principal, id: string, meta: RequestMeta) {
    const { row, target } = await this.find(actor, id);
    const stream = await this.store(() => this.storage.get(row.storageKey));
    await this.record(actor, 'document.downloaded', id, target, meta, undefined, row.category);
    return { stream, fileName: row.fileName, mimeType: row.mimeType, size: row.sizeBytes };
  }

  async archive(actor: Principal, id: string, reason: string, meta: RequestMeta) {
    const { row, target } = await this.find(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.residentDocument.updateMany({
        where: { id, archivedAt: null },
        data: { archivedAt: new Date(), archivedReason: reason },
      });
      if (updated.count !== 1) {
        throw new ConflictException({
          code: 'ALREADY_ARCHIVED',
          message: 'That document is already archived.',
        });
      }
      await this.record(actor, 'document.archived', id, target, meta, tx, row.category);
    });
  }

  /** A document is reachable through whichever of its owners the caller may see. */
  private async find(actor: Principal, id: string) {
    const row = await this.prisma.residentDocument.findFirst({ where: { id } });
    const owners: Owner[] = [];
    if (row?.residentId && seesProfiles(actor)) owners.push({ residentId: row.residentId });
    if (row?.applicationId && actor.permissions.has('admissions.read')) {
      owners.push({ applicationId: row.applicationId });
    }
    for (const owner of owners) {
      const target = await this.reach(actor, owner).catch((error: unknown) => {
        if (error instanceof NotFoundException) return null;
        throw error;
      });
      if (target?.categories.includes(row!.category)) return { row: row!, target };
    }
    throw new NotFoundException('Document not found.');
  }

  private async reach(actor: Principal, owner: Owner): Promise<Reachable> {
    if ('residentId' in owner) {
      const resident = seesProfiles(actor)
        ? await this.prisma.resident.findFirst({
            where: { AND: [{ id: owner.residentId }, residentScope(actor)] },
          })
        : null;
      if (!resident) throw new NotFoundException('Resident not found.');
      return {
        categories: documentCategories(actor),
        organizationId: resident.organizationId,
        facilityId: resident.facilityId,
        where: { residentId: resident.id },
        residentId: resident.id,
        applicationId: null,
        closed: (ENDED as readonly string[]).includes(resident.status),
      };
    }
    // To someone without admissions access, an application does not exist.
    const application = actor.permissions.has('admissions.read')
      ? await this.prisma.admissionApplication.findFirst({
          where: { AND: [{ id: owner.applicationId }, placeFilter(actor)] },
        })
      : null;
    if (!application) throw new NotFoundException('Application not found.');
    return {
      categories: applicationCategories(actor, application.status),
      organizationId: application.organizationId,
      facilityId: application.facilityId,
      where: { applicationId: application.id },
      residentId: application.residentId,
      applicationId: application.id,
      closed: application.status === 'REJECTED' || application.status === 'WITHDRAWN',
    };
  }

  private assertCategory(target: Reachable, category: UploadDocumentInput['category']) {
    if (!target.categories.includes(category)) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Your role cannot add documents of that category.',
      });
    }
  }

  private async store<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      this.logger.error(`Storage failed: ${error instanceof Error ? error.name : 'unknown'}`);
      throw new ServiceUnavailableException({
        code: 'STORAGE_UNAVAILABLE',
        message: 'File storage is not available. Try again shortly.',
      });
    }
  }

  private record(
    actor: Principal,
    action: string,
    id: string,
    target: Reachable,
    meta: RequestMeta,
    tx: Prisma.TransactionClient | undefined,
    category: string,
  ) {
    return this.audit.record(
      {
        category: 'RESIDENT',
        action,
        resourceType: 'document',
        resourceId: id,
        organizationId: target.organizationId,
        facilityId: target.facilityId,
        ...this.audit.actor(actor),
        metadata: {
          category,
          residentId: target.residentId,
          applicationId: target.applicationId,
        },
      },
      meta,
      tx,
    );
  }
}
