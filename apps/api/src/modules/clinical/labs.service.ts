/** Laboratory requests and the results entered against them. No laboratory system is connected. */
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { LabEntry } from '@carenest/types';
import type {
  CreateLabInput,
  LabCancelInput,
  LabCollectInput,
  LabQuery,
  LabResultInput,
  LabReviewInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { LabStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { CareAccess, named, residentName, rule } from '../care/common.js';
import { documentCategories } from '../residents/access.js';
import { namesOf } from '../residents/records.js';

const include = {
  resident: named,
  results: {
    include: { document: { select: { id: true, title: true, category: true } } },
    orderBy: { recordedAt: 'asc' },
  },
} as const;
type Row = Prisma.LabRequestGetPayload<{ include: typeof include }>;

@Injectable()
export class LabsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
  ) {}

  async list(actor: Principal, query: LabQuery) {
    const where: Prisma.LabRequestWhereInput = {
      resident: this.access.residents(actor),
      residentId: query.residentId,
      status: query.status,
      ...(query.search ? { tests: contains(query.search) } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.labRequest.findMany({
        where,
        include,
        orderBy: [{ requestedAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.labRequest.count({ where }),
    ]);
    return new Page(await this.present(actor, rows), total, query);
  }

  async create(actor: Principal, input: CreateLabInput, meta: RequestMeta) {
    const resident = await this.access.current(actor, input.residentId);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.labRequest.create({ data: { ...input, requestedById: actor.userId } });
      await this.log(actor, 'requested', row.id, resident, meta, tx);
      return { id: row.id };
    });
  }

  /** Nursing staff may record that a sample was taken. */
  async collect(actor: Principal, id: string, input: LabCollectInput, meta: RequestMeta) {
    if (
      !actor.permissions.has('lab_requests.manage') &&
      !actor.permissions.has('health_reports.create')
    ) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Clinical staff only.' });
    }
    return this.move(actor, id, input.version, ['REQUESTED'], 'collected', meta, {
      status: 'SAMPLE_COLLECTED',
      collectedAt: new Date(),
      collectedById: actor.userId,
    });
  }

  /** Results are added, never replaced; a new one needs reviewing again. */
  async addResult(actor: Principal, id: string, input: LabResultInput, meta: RequestMeta) {
    const row = await this.find(actor, id);
    if (input.documentId) {
      const document = await this.prisma.residentDocument.findFirst({
        where: {
          id: input.documentId,
          residentId: row.residentId,
          archivedAt: null,
          category: { in: documentCategories(actor) },
        },
      });
      if (!document) {
        throw new BadRequestException({
          code: 'VALIDATION_FAILED',
          message: 'Choose a document of this resident.',
          details: [{ path: 'documentId', message: 'Choose a document of this resident.' }],
        });
      }
    }
    return this.move(
      actor,
      id,
      input.version,
      ['REQUESTED', 'SAMPLE_COLLECTED', 'RESULTED', 'REVIEWED'],
      'resulted',
      meta,
      { status: 'RESULTED', reviewedAt: null, reviewedById: null, reviewNote: null },
      (tx) =>
        tx.labResult.create({
          data: {
            requestId: id,
            summary: input.summary,
            abnormal: input.abnormal,
            documentId: input.documentId ?? null,
            recordedById: actor.userId,
          },
        }),
    );
  }

  review(actor: Principal, id: string, input: LabReviewInput, meta: RequestMeta) {
    return this.move(actor, id, input.version, ['RESULTED'], 'reviewed', meta, {
      status: 'REVIEWED',
      reviewNote: input.note,
      reviewedAt: new Date(),
      reviewedById: actor.userId,
    });
  }

  cancel(actor: Principal, id: string, input: LabCancelInput, meta: RequestMeta) {
    return this.move(
      actor,
      id,
      input.version,
      ['REQUESTED', 'SAMPLE_COLLECTED'],
      'cancelled',
      meta,
      { status: 'CANCELLED', cancelReason: input.reason },
    );
  }

  private async find(actor: Principal, id: string) {
    const row = await this.prisma.labRequest.findFirst({
      where: { id, resident: this.access.residents(actor) },
    });
    if (!row) throw new NotFoundException('Laboratory request not found.');
    return row;
  }

  private async move(
    actor: Principal,
    id: string,
    version: number,
    from: LabStatus[],
    action: string,
    meta: RequestMeta,
    data: Prisma.LabRequestUncheckedUpdateManyInput,
    extra?: (tx: Prisma.TransactionClient) => Promise<unknown>,
  ) {
    const row = await this.find(actor, id);
    if (!from.includes(row.status)) {
      throw rule('REQUEST_STATE', 'That cannot be done to this request in its current state.');
    }
    const resident = await this.access.resident(actor, row.residentId);
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.labRequest.updateMany({
        where: { id, version, status: { in: from } },
        data: { ...data, version: { increment: 1 } },
      });
      if (!updated.count) throw new ConflictException(versionConflict());
      await extra?.(tx);
      await this.log(actor, action, id, resident, meta, tx);
    });
    return { id };
  }

  private log(
    actor: Principal,
    action: string,
    id: string,
    place: { organizationId: string; facilityId: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
  ) {
    return this.access.record(
      actor,
      `lab_request.${action}`,
      'lab_request',
      id,
      place,
      meta,
      tx,
      undefined,
      'CLINICAL',
    );
  }

  private async present(actor: Principal, rows: Row[]): Promise<LabEntry[]> {
    const names = await namesOf(
      this.prisma,
      rows.flatMap((r) =>
        [
          r.requestedById,
          r.collectedById,
          r.reviewedById,
          ...r.results.map((result) => result.recordedById),
        ].filter((id): id is string => !!id),
      ),
    );
    const visible = documentCategories(actor);
    return rows.map((row) => ({
      id: row.id,
      resident: residentName(row.resident),
      tests: row.tests,
      reason: row.reason,
      priority: row.priority,
      status: row.status,
      requestedBy: names(row.requestedById),
      requestedAt: row.requestedAt.toISOString(),
      collected: row.collectedAt
        ? { by: names(row.collectedById!), at: row.collectedAt.toISOString() }
        : null,
      results: row.results.map((result) => ({
        id: result.id,
        summary: result.summary,
        abnormal: result.abnormal,
        document:
          result.document && visible.includes(result.document.category)
            ? { id: result.document.id, title: result.document.title }
            : null,
        recordedBy: names(result.recordedById),
        recordedAt: result.recordedAt.toISOString(),
      })),
      reviewed: row.reviewedAt
        ? {
            by: names(row.reviewedById!),
            at: row.reviewedAt.toISOString(),
            note: row.reviewNote ?? '',
          }
        : null,
      cancelReason: row.cancelReason,
      version: row.version,
    }));
  }
}
