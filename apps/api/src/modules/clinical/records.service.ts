/** Signed, versioned clinical records: drafts, signature, amendment and review. */
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ClinicalRecordDetail, ClinicalRecordSummary, ClinicalVersion } from '@carenest/types';
import {
  type AmendRecordInput,
  type ClinicalKind,
  type CreateRecordInput,
  recordDataSchema,
  type RecordQuery,
  type ReviewRecordInput,
  type SignRecordInput,
  type UpdateRecordInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { CareAccess, named, residentName, rule } from '../care/common.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { mayWrite, readableKinds, recordAbilities } from './rules.js';

const include = {
  resident: named,
  versions: { orderBy: { number: 'asc' } },
} as const;
type Row = Prisma.ClinicalRecordGetPayload<{ include: typeof include }>;
type Content = Pick<CreateRecordInput, 'title' | 'occurredOn' | 'body' | 'data'>;

@Injectable()
export class RecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
  ) {}

  /** Records of reachable residents, of kinds the caller may read. Others' drafts are hidden. */
  scope(actor: Principal): Prisma.ClinicalRecordWhereInput {
    return {
      kind: { in: readableKinds(actor) },
      resident: this.access.residents(actor),
      OR: [{ signedAt: { not: null } }, { authorId: actor.userId }],
    };
  }

  async list(actor: Principal, query: RecordQuery) {
    const where: Prisma.ClinicalRecordWhereInput = {
      AND: [
        this.scope(actor),
        { kind: query.kind, residentId: query.residentId },
        query.pendingReview === 'true'
          ? { reviewRequested: true, reviewedAt: null, signedAt: { not: null } }
          : {},
        query.search ? { versions: { some: { title: contains(query.search) } } } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.clinicalRecord.findMany({
        where,
        include,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.clinicalRecord.count({ where }),
    ]);
    const present = await this.presenter(actor, rows);
    return new Page(rows.map(present), total, query);
  }

  async detail(actor: Principal, id: string): Promise<ClinicalRecordDetail> {
    const row = await this.find(actor, id);
    const present = await this.presenter(actor, [row]);
    const names = await namesOf(
      this.prisma,
      row.versions.map((v) => v.authorId),
    );
    return {
      ...present(row),
      versions: row.versions.map((v) => this.version(v, names)).reverse(),
    };
  }

  async create(actor: Principal, input: CreateRecordInput, residentId: string, meta: RequestMeta) {
    this.assertWrites(actor, input.kind);
    const resident = await this.access.current(actor, residentId);
    const content = this.content(input.kind, input, resident.timezone);
    const signedAt = input.sign ? new Date() : null;
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.clinicalRecord.create({
        data: {
          residentId,
          kind: input.kind,
          authorId: actor.userId,
          signedAt,
          reviewRequested: input.reviewRequested,
          versions: {
            create: { ...content, number: 1, authorId: actor.userId, signedAt },
          },
        },
      });
      await this.log(actor, input.sign ? 'signed' : 'drafted', row.id, resident, meta, tx, {
        kind: input.kind,
      });
      return { id: row.id };
    });
  }

  async update(actor: Principal, id: string, input: UpdateRecordInput, meta: RequestMeta) {
    const row = await this.find(actor, id);
    this.assertDraft(actor, row);
    const resident = await this.access.current(actor, row.residentId);
    const content = this.content(row.kind, input, resident.timezone);
    await this.prisma.$transaction(async (tx) => {
      await this.bump(tx, id, input.version, { reviewRequested: input.reviewRequested });
      await tx.clinicalRecordVersion.update({
        where: { recordId_number: { recordId: id, number: row.currentVersion } },
        data: content,
      });
      await this.log(actor, 'draft_updated', id, resident, meta, tx, { kind: row.kind });
    });
    return this.detail(actor, id);
  }

  async sign(actor: Principal, id: string, input: SignRecordInput, meta: RequestMeta) {
    const row = await this.find(actor, id);
    this.assertDraft(actor, row);
    const resident = await this.access.resident(actor, row.residentId);
    const signedAt = new Date();
    await this.prisma.$transaction(async (tx) => {
      await this.bump(tx, id, input.version, { signedAt });
      await tx.clinicalRecordVersion.update({
        where: { recordId_number: { recordId: id, number: row.currentVersion } },
        data: { signedAt },
      });
      await this.log(actor, 'signed', id, resident, meta, tx, { kind: row.kind });
    });
    return this.detail(actor, id);
  }

  /** A signed record is corrected by adding a signed version that says why. */
  async amend(actor: Principal, id: string, input: AmendRecordInput, meta: RequestMeta) {
    const row = await this.find(actor, id);
    if (!row.signedAt) throw rule('NOT_SIGNED', 'A draft is edited, not amended.');
    if (!recordAbilities(actor, row).amend) {
      throw new ForbiddenException({
        code: 'NOT_AUTHOR',
        message: 'Only the author may amend this record.',
      });
    }
    const resident = await this.access.resident(actor, row.residentId);
    const content = this.content(row.kind, input, resident.timezone);
    const number = row.currentVersion + 1;
    await this.prisma.$transaction(async (tx) => {
      // The new content has not been reviewed.
      await this.bump(tx, id, input.version, {
        currentVersion: number,
        reviewedAt: null,
        reviewedById: null,
        reviewNote: null,
      });
      await tx.clinicalRecordVersion.create({
        data: {
          ...content,
          recordId: id,
          number,
          amendmentReason: input.reason,
          authorId: actor.userId,
          signedAt: new Date(),
        },
      });
      await this.log(actor, 'amended', id, resident, meta, tx, { kind: row.kind });
    });
    return this.detail(actor, id);
  }

  async review(actor: Principal, id: string, input: ReviewRecordInput, meta: RequestMeta) {
    const row = await this.find(actor, id);
    if (row.authorId === actor.userId) {
      throw new ForbiddenException({
        code: 'OWN_RECORD',
        message: 'Someone other than the author must review this record.',
      });
    }
    if (!recordAbilities(actor, row).review) {
      throw rule('NOT_AWAITING_REVIEW', 'This record is not awaiting review.');
    }
    const resident = await this.access.resident(actor, row.residentId);
    await this.prisma.$transaction(async (tx) => {
      await this.bump(tx, id, input.version, {
        reviewedAt: new Date(),
        reviewedById: actor.userId,
        reviewNote: input.note,
      });
      await this.log(actor, 'reviewed', id, resident, meta, tx, { kind: row.kind });
    });
    return this.detail(actor, id);
  }

  private async find(actor: Principal, id: string): Promise<Row> {
    const row = await this.prisma.clinicalRecord.findFirst({
      where: { AND: [{ id }, this.scope(actor)] },
      include,
    });
    if (!row) throw new NotFoundException('Record not found.');
    return row;
  }

  private assertWrites(actor: Principal, kind: ClinicalKind) {
    if (!mayWrite(actor, kind)) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Your role may not write this kind of record.',
      });
    }
  }

  private assertDraft(actor: Principal, row: Row) {
    if (row.signedAt) {
      throw new ConflictException({
        code: 'RECORD_SIGNED',
        message: 'This record is signed. Amend it instead.',
      });
    }
    this.assertWrites(actor, row.kind);
  }

  private content(kind: ClinicalKind, input: Content, timezone: string) {
    const parsed = recordDataSchema(kind).safeParse(input.data);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'The request contains invalid data.',
        details: parsed.error.issues.map((issue) => ({
          path: ['data', ...issue.path].join('.'),
          message: issue.message,
        })),
      });
    }
    // Records describe what has happened, so their date is never in the future.
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date());
    if (input.occurredOn > today) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'The date cannot be in the future.',
        details: [{ path: 'occurredOn', message: 'The date cannot be in the future.' }],
      });
    }
    return {
      title: input.title,
      occurredOn: toDate(input.occurredOn),
      body: input.body,
      data: parsed.data as Prisma.InputJsonObject,
    };
  }

  private async bump(
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
    data: Prisma.ClinicalRecordUncheckedUpdateManyInput,
  ) {
    const updated = await tx.clinicalRecord.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
    });
    if (!updated.count) throw new ConflictException(versionConflict());
  }

  private version(row: Row['versions'][number], names: (id: string) => string): ClinicalVersion {
    return {
      number: row.number,
      title: row.title,
      occurredOn: fromDate(row.occurredOn),
      body: row.body ?? '',
      data: row.data as ClinicalVersion['data'],
      amendmentReason: row.amendmentReason,
      authoredBy: names(row.authorId),
      createdAt: row.createdAt.toISOString(),
      signedAt: row.signedAt?.toISOString() ?? null,
    };
  }

  private async presenter(actor: Principal, rows: Row[]) {
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [
        ...row.versions.map((v) => v.authorId),
        ...(row.reviewedById ? [row.reviewedById] : []),
      ]),
    );
    return (row: Row): ClinicalRecordSummary => ({
      id: row.id,
      resident: residentName(row.resident),
      kind: row.kind,
      current: this.version(row.versions.at(-1)!, names),
      signed: !!row.signedAt,
      reviewRequested: row.reviewRequested,
      review: row.reviewedAt
        ? {
            by: names(row.reviewedById!),
            at: row.reviewedAt.toISOString(),
            note: row.reviewNote ?? '',
          }
        : null,
      version: row.version,
      can: recordAbilities(actor, row),
    });
  }

  private log(
    actor: Principal,
    action: string,
    id: string,
    place: { organizationId: string; facilityId: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
    metadata: Record<string, string>,
  ) {
    return this.access.record(
      actor,
      `clinical_record.${action}`,
      'clinical_record',
      id,
      place,
      meta,
      tx,
      metadata,
      'CLINICAL',
    );
  }
}
