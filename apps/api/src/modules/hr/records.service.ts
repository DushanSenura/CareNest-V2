/** Qualifications, certifications, training, staff documents and performance reviews. */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  CredentialEntry,
  EmployeeDocumentEntry,
  PerformanceReviewEntry,
} from '@carenest/types';
import type {
  AcknowledgeReviewInput,
  ArchiveEmployeeDocumentInput,
  CreateCredentialInput,
  CreatePerformanceReviewInput,
  CredentialQuery,
  ShareReviewInput,
  UpdateCredentialInput,
  UpdatePerformanceReviewInput,
  UploadEmployeeDocumentInput,
} from '@carenest/validation';
import { createHash, randomUUID } from 'node:crypto';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { CredentialKind } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import { addDays } from '../accommodation/state.js';
import { rule } from '../care/common.js';
import { inspectFile } from '../documents/files.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { employeeName, HrAccess, invalid, person } from './common.js';

/** A completed credential expiring within this many days is shown as expiring. */
export const CREDENTIAL_WARNING_DAYS = 60;

const employee = { include: { user: person } } as const;
type CredentialRow = Prisma.StaffCredentialGetPayload<{ include: { employee: typeof employee } }>;
type Names = (id: string) => string;
type ReviewRow = Prisma.PerformanceReviewGetPayload<{ include: { employee: typeof employee } }>;

export const today = () => new Date().toISOString().slice(0, 10);

export async function credentialEntries(
  db: Prisma.TransactionClient,
  rows: CredentialRow[],
): Promise<CredentialEntry[]> {
  const names = await namesOf(
    db,
    rows.flatMap((row) => (row.verifiedById ? [row.verifiedById] : [])),
  );
  return rows.map((row) => credentialEntry(row, names));
}

function credentialEntry(row: CredentialRow, names: Names): CredentialEntry {
  const expiresOn = row.expiresOn ? fromDate(row.expiresOn) : null;
  const now = today();
  return {
    id: row.id,
    employee: employeeName(row.employee),
    kind: row.kind,
    name: row.name,
    issuer: row.issuer,
    reference: row.reference,
    status: row.status,
    completedOn: row.completedOn ? fromDate(row.completedOn) : null,
    expiresOn,
    expiry:
      !expiresOn || row.status !== 'COMPLETED'
        ? 'NONE'
        : expiresOn < now
          ? 'EXPIRED'
          : expiresOn <= addDays(now, CREDENTIAL_WARNING_DAYS)
            ? 'EXPIRING'
            : 'OK',
    documentId: row.documentId,
    note: row.note,
    verified: row.verifiedAt
      ? { by: names(row.verifiedById!), at: row.verifiedAt.toISOString() }
      : null,
    version: row.version,
  };
}

export async function reviewEntries(
  db: Prisma.TransactionClient,
  rows: ReviewRow[],
): Promise<PerformanceReviewEntry[]> {
  const names = await namesOf(
    db,
    rows.map((row) => row.reviewerId),
  );
  return rows.map((row) => ({
    id: row.id,
    employee: employeeName(row.employee),
    periodFrom: fromDate(row.periodFrom),
    periodTo: fromDate(row.periodTo),
    rating: row.rating,
    strengths: row.strengths,
    goals: row.goals,
    status: row.status,
    reviewer: names(row.reviewerId),
    sharedAt: row.sharedAt?.toISOString() ?? null,
    employeeComment: row.employeeComment,
    acknowledgedAt: row.acknowledgedAt?.toISOString() ?? null,
    version: row.version,
  }));
}

@Injectable()
export class StaffRecordsService {
  private readonly logger = new Logger(StaffRecordsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: HrAccess,
    private readonly storage: StorageService,
  ) {}

  // Credentials

  private assertKind(actor: Principal, kind: CredentialKind) {
    const needed =
      kind === 'TRAINING' || kind === 'COMPETENCY' ? 'training.manage' : 'certifications.manage';
    if (!actor.permissions.has(needed)) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Your role may not record this.',
      });
    }
  }

  async credentials(actor: Principal, query: CredentialQuery) {
    const now = today();
    const where: Prisma.StaffCredentialWhereInput = {
      AND: [
        { employee: this.access.scope(actor) },
        { employeeId: query.employeeId, kind: query.kind },
        query.expiry === 'expired' ? { status: 'COMPLETED', expiresOn: { lt: toDate(now) } } : {},
        query.expiry === 'expiring'
          ? {
              status: 'COMPLETED',
              expiresOn: {
                gte: toDate(now),
                lte: toDate(addDays(now, CREDENTIAL_WARNING_DAYS)),
              },
            }
          : {},
        query.search
          ? {
              OR: [
                { name: contains(query.search) },
                { employee: { user: { lastName: contains(query.search) } } },
                { employee: { user: { firstName: contains(query.search) } } },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.staffCredential.findMany({
        where,
        include: { employee },
        orderBy: [{ expiresOn: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
        ...pageArgs(query),
      }),
      this.prisma.staffCredential.count({ where }),
    ]);
    return new Page(await credentialEntries(this.prisma, rows), total, query);
  }

  async addCredential(
    actor: Principal,
    { employeeId, completedOn, expiresOn, ...fields }: CreateCredentialInput,
    meta: RequestMeta,
  ) {
    this.assertKind(actor, fields.kind);
    const owner = await this.access.employee(actor, employeeId);
    this.access.assertNotSelf(actor, owner);
    return this.prisma.$transaction(async (tx) => {
      await this.assertDocument(tx, employeeId, fields.documentId);
      const row = await tx.staffCredential.create({
        data: {
          ...fields,
          employeeId,
          completedOn: completedOn ? toDate(completedOn) : null,
          expiresOn: expiresOn ? toDate(expiresOn) : null,
          recordedById: actor.userId,
        },
      });
      await this.access.record(
        actor,
        'credential.added',
        'staff_credential',
        row.id,
        owner,
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  async updateCredential(
    actor: Principal,
    id: string,
    { version, completedOn, expiresOn, ...fields }: UpdateCredentialInput,
    meta: RequestMeta,
  ) {
    const row = await this.prisma.staffCredential.findFirst({
      where: { id, employee: this.access.scope(actor) },
      include: { employee: true },
    });
    if (!row) throw new NotFoundException('Record not found.');
    this.assertKind(actor, row.kind);
    this.access.assertNotSelf(actor, row.employee);
    await this.prisma.$transaction(async (tx) => {
      await this.assertDocument(tx, row.employeeId, fields.documentId);
      const updated = await tx.staffCredential.updateMany({
        where: { id, version },
        data: {
          ...fields,
          completedOn: completedOn ? toDate(completedOn) : null,
          expiresOn: expiresOn ? toDate(expiresOn) : null,
          // A changed record has to be checked again, and reminded about again.
          verifiedAt: null,
          verifiedById: null,
          remindedStage: null,
          version: { increment: 1 },
        },
      });
      if (!updated.count) throw new ConflictException(versionConflict());
      await this.access.record(
        actor,
        'credential.updated',
        'staff_credential',
        id,
        row.employee,
        meta,
        tx,
      );
    });
    return { id };
  }

  /** Records that someone checked a completed record against its evidence. */
  async verifyCredential(actor: Principal, id: string, version: number, meta: RequestMeta) {
    const row = await this.prisma.staffCredential.findFirst({
      where: { id, employee: this.access.scope(actor) },
      include: { employee: true },
    });
    if (!row) throw new NotFoundException('Record not found.');
    this.assertKind(actor, row.kind);
    this.access.assertNotSelf(actor, row.employee);
    if (row.status !== 'COMPLETED') {
      throw rule('NOT_COMPLETED', 'Only a completed record can be verified.');
    }
    if (row.verifiedAt) throw rule('ALREADY_VERIFIED', 'This record is already verified.');
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.staffCredential.updateMany({
        where: { id, version },
        data: { verifiedAt: new Date(), verifiedById: actor.userId, version: { increment: 1 } },
      });
      if (!updated.count) throw new ConflictException(versionConflict());
      await this.access.record(
        actor,
        'credential.verified',
        'staff_credential',
        id,
        row.employee,
        meta,
        tx,
      );
    });
    return { id };
  }

  private async assertDocument(
    tx: Prisma.TransactionClient,
    employeeId: string,
    documentId: string | null | undefined,
  ) {
    if (
      documentId &&
      !(await tx.employeeDocument.count({
        where: { id: documentId, employeeId, archivedAt: null },
      }))
    ) {
      throw invalid('documentId', 'Choose a document of this employee.');
    }
  }

  // Documents

  async documents(actor: Principal, employeeId: string): Promise<EmployeeDocumentEntry[]> {
    await this.access.employee(actor, employeeId);
    const rows = await this.prisma.employeeDocument.findMany({
      where: { employeeId },
      orderBy: { createdAt: 'desc' },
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
      sizeBytes: row.sizeBytes,
      uploadedBy: names(row.uploadedById),
      createdAt: row.createdAt.toISOString(),
      archivedReason: row.archivedReason,
    }));
  }

  async upload(
    actor: Principal,
    employeeId: string,
    input: UploadEmployeeDocumentInput,
    file: { originalname: string; buffer: Buffer },
    meta: RequestMeta,
  ) {
    const owner = await this.access.employee(actor, employeeId);
    return this.store(actor, owner, input, file, meta);
  }

  /** Stores a file on an employee record. The caller has already established the right to. */
  async store(
    actor: Principal,
    owner: { id: string; organizationId: string; facilityId: string },
    input: UploadEmployeeDocumentInput,
    file: { originalname: string; buffer: Buffer },
    meta: RequestMeta,
    attach?: (tx: Prisma.TransactionClient, documentId: string) => Promise<void>,
  ) {
    const employeeId = owner.id;
    const { mimeType, fileName } = inspectFile(file.buffer, file.originalname);
    await this.storage.assertClean(file.buffer);
    const storageKey = `staff/${owner.organizationId}/${randomUUID()}`;
    await this.storage.put(storageKey, file.buffer, mimeType).catch((error: unknown) => {
      this.logger.error({ err: error }, 'Staff document storage failed');
      throw new ServiceUnavailableException('Files cannot be stored right now.');
    });
    try {
      return await this.prisma.$transaction(async (tx) => {
        const row = await tx.employeeDocument.create({
          data: {
            ...input,
            employeeId,
            fileName,
            mimeType,
            sizeBytes: file.buffer.length,
            sha256: createHash('sha256').update(file.buffer).digest('hex'),
            storageKey,
            uploadedById: actor.userId,
          },
        });
        await this.access.record(
          actor,
          'staff_document.uploaded',
          'employee_document',
          row.id,
          owner,
          meta,
          tx,
        );
        await attach?.(tx, row.id);
        return { id: row.id };
      });
    } catch (error) {
      await this.storage.remove(storageKey).catch(() => undefined);
      throw error;
    }
  }

  async download(actor: Principal, id: string, meta: RequestMeta) {
    const row = await this.findDocument(actor, id);
    const stream = await this.storage.get(row.storageKey);
    await this.access.record(
      actor,
      'staff_document.downloaded',
      'employee_document',
      id,
      row.employee,
      meta,
    );
    return { stream, fileName: row.fileName, mimeType: row.mimeType, size: row.sizeBytes };
  }

  /** A leave request's supporting file, for its owner or whoever may decide the request. */
  async leaveDocument(actor: Principal, leaveId: string, meta: RequestMeta) {
    const own = actor.scope.organizationId ? await this.access.own(actor) : null;
    const approves = actor.permissions.has('leave.approve');
    const row = await this.prisma.leaveRequest.findFirst({
      where: {
        id: leaveId,
        OR: [
          ...(own ? [{ employeeId: own.id }] : []),
          ...(approves ? [{ employee: this.access.scope(actor) }] : []),
          { id: { in: [] } },
        ],
      },
      include: { employee: true, document: true },
    });
    if (!row?.document) throw new NotFoundException('Document not found.');
    const file = row.document;
    const stream = await this.storage.get(file.storageKey);
    await this.access.record(
      actor,
      'staff_document.downloaded',
      'employee_document',
      file.id,
      row.employee,
      meta,
    );
    return { stream, fileName: file.fileName, mimeType: file.mimeType, size: file.sizeBytes };
  }

  async archive(
    actor: Principal,
    id: string,
    { reason }: ArchiveEmployeeDocumentInput,
    meta: RequestMeta,
  ) {
    const row = await this.findDocument(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.employeeDocument.updateMany({
        where: { id, archivedAt: null },
        data: { archivedAt: new Date(), archivedReason: reason },
      });
      if (!updated.count) throw rule('ALREADY_ARCHIVED', 'This document is already archived.');
      await this.access.record(
        actor,
        'staff_document.archived',
        'employee_document',
        id,
        row.employee,
        meta,
        tx,
      );
    });
    return { id };
  }

  private async findDocument(actor: Principal, id: string) {
    const row = await this.prisma.employeeDocument.findFirst({
      where: { id, employee: this.access.scope(actor) },
      include: { employee: true },
    });
    if (!row) throw new NotFoundException('Document not found.');
    return row;
  }

  // Performance reviews

  async reviews(actor: Principal, employeeId: string) {
    const owner = await this.access.employee(actor, employeeId);
    const rows = await this.prisma.performanceReview.findMany({
      // A person reading their own record sees only what has been shared with them.
      where: {
        employeeId,
        ...(owner.userId === actor.userId ? { status: { not: 'DRAFT' as const } } : {}),
      },
      include: { employee },
      orderBy: { periodTo: 'desc' },
    });
    return reviewEntries(this.prisma, rows);
  }

  async addReview(
    actor: Principal,
    employeeId: string,
    { periodFrom, periodTo, ...fields }: CreatePerformanceReviewInput,
    meta: RequestMeta,
  ) {
    const owner = await this.access.employee(actor, employeeId);
    this.access.assertNotSelf(actor, owner);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.performanceReview.create({
        data: {
          ...fields,
          employeeId,
          periodFrom: toDate(periodFrom),
          periodTo: toDate(periodTo),
          reviewerId: actor.userId,
        },
      });
      await this.access.record(
        actor,
        'review.drafted',
        'performance_review',
        row.id,
        owner,
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  async updateReview(
    actor: Principal,
    id: string,
    { version, periodFrom, periodTo, ...fields }: UpdatePerformanceReviewInput,
    meta: RequestMeta,
  ) {
    return this.moveReview(actor, id, version, 'updated', meta, {
      ...fields,
      periodFrom: toDate(periodFrom),
      periodTo: toDate(periodTo),
    });
  }

  shareReview(actor: Principal, id: string, { version }: ShareReviewInput, meta: RequestMeta) {
    return this.moveReview(actor, id, version, 'shared', meta, {
      status: 'SHARED',
      sharedAt: new Date(),
    });
  }

  private async moveReview(
    actor: Principal,
    id: string,
    version: number,
    action: string,
    meta: RequestMeta,
    data: Prisma.PerformanceReviewUncheckedUpdateManyInput,
  ) {
    const row = await this.prisma.performanceReview.findFirst({
      where: { id, employee: this.access.scope(actor) },
      include: { employee: true },
    });
    if (!row) throw new NotFoundException('Review not found.');
    if (row.status !== 'DRAFT') {
      throw rule('REVIEW_SHARED', 'A shared review cannot be changed.');
    }
    if (row.reviewerId !== actor.userId) {
      throw new ForbiddenException({ code: 'NOT_AUTHOR', message: 'Only its author may do this.' });
    }
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.performanceReview.updateMany({
        where: { id, version, status: 'DRAFT' },
        data: { ...data, version: { increment: 1 } },
      });
      if (!updated.count) throw new ConflictException(versionConflict());
      await this.access.record(
        actor,
        `review.${action}`,
        'performance_review',
        id,
        row.employee,
        meta,
        tx,
      );
    });
    return { id };
  }

  async acknowledgeReview(
    actor: Principal,
    id: string,
    { version, comment }: AcknowledgeReviewInput,
    meta: RequestMeta,
  ) {
    const own = await this.access.requireOwn(actor);
    const row = await this.prisma.performanceReview.findFirst({
      where: { id, employeeId: own.id, status: { not: 'DRAFT' } },
    });
    if (!row) throw new NotFoundException('Review not found.');
    if (row.status !== 'SHARED') {
      throw rule('REVIEW_ACKNOWLEDGED', 'This review is already acknowledged.');
    }
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.performanceReview.updateMany({
        where: { id, version, status: 'SHARED' },
        data: {
          status: 'ACKNOWLEDGED',
          employeeComment: comment ?? null,
          acknowledgedAt: new Date(),
          version: { increment: 1 },
        },
      });
      if (!updated.count) throw new ConflictException(versionConflict());
      await this.access.record(
        actor,
        'review.acknowledged',
        'performance_review',
        id,
        own,
        meta,
        tx,
      );
    });
    return { id };
  }
}
