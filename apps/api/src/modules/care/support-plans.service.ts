/**
 * Interim Support Plans. One draft at a time for each resident; approving it makes it the plan
 * from its effective date and closes the one before. Approved versions are never edited.
 */
import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import type { SupportPlanEntry, SupportPlanView } from '@carenest/types';
import {
  emptyAnswer,
  SUPPORT_SECTIONS,
  type SupportActionInput,
  type SupportAnswers,
  type SupportApprovalInput,
  type SupportPlanInput,
} from '@carenest/validation';
import { versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma, SupportPlan } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { allergyWarnings } from '../clinical/allergy-warnings.js';
import { lock } from '../residents/facility.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { CareAccess, rule } from './common.js';
import { nowIn } from './schedule.js';

const answersOf = (row: { sections: Prisma.JsonValue } | null | undefined) =>
  (row?.sections ?? {}) as unknown as SupportAnswers;

/** The sections in which two plans differ, among the clinical ones or the others. */
export function changedSections(before: SupportAnswers, after: SupportAnswers, clinical: boolean) {
  // Compared field by field: the database does not keep the order of keys.
  const text = (answers: SupportAnswers, key: string) => {
    const { options, level, detail, service } = answers[key] ?? emptyAnswer();
    return JSON.stringify([[...options].sort(), level, detail, service]);
  };
  return SUPPORT_SECTIONS.filter(
    (section) =>
      !!section.clinical === clinical && text(before, section.key) !== text(after, section.key),
  ).map((section) => section.key);
}

@Injectable()
export class SupportPlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
  ) {}

  private may(actor: Principal) {
    return {
      write: actor.permissions.has('support_plans.write'),
      clinical: actor.permissions.has('support_plans.write_clinical'),
      approve: actor.permissions.has('support_plans.approve'),
    };
  }

  async view(actor: Principal, residentId: string): Promise<SupportPlanView> {
    const subject = await this.access.resident(actor, residentId);
    const resident = await this.prisma.resident.findUniqueOrThrow({
      where: { id: residentId },
      include: {
        bedAllocations: {
          where: { endsOn: null },
          include: { bed: { include: { room: true } } },
          take: 1,
        },
      },
    });
    const rows = await this.prisma.supportPlan.findMany({
      where: { residentId },
      orderBy: { number: 'desc' },
    });
    const name = await namesOf(
      this.prisma,
      rows
        .flatMap((row) => [row.createdById, row.approvedById, row.clinicalById])
        .filter((id): id is string => !!id),
    );
    const today = nowIn(subject.timezone).date;
    const entry = (row: SupportPlan): SupportPlanEntry => ({
      id: row.id,
      number: row.number,
      status: row.approvedAt ? 'APPROVED' : 'DRAFT',
      doctor: row.doctor,
      diagnosis: row.diagnosis,
      sections: answersOf(row),
      reviewOn: fromDate(row.reviewOn),
      effectiveFrom: row.effectiveFrom && fromDate(row.effectiveFrom),
      effectiveUntil: row.effectiveUntil && fromDate(row.effectiveUntil),
      author: name(row.createdById),
      createdAt: row.createdAt.toISOString(),
      approvedBy: row.approvedById ? name(row.approvedById) : null,
      approvedAt: row.approvedAt?.toISOString() ?? null,
      clinicalBy: row.clinicalById ? name(row.clinicalById) : null,
      clinicalAt: row.clinicalAt?.toISOString() ?? null,
      version: row.version,
    });
    const current = rows.find(
      (row) =>
        row.approvedAt &&
        row.effectiveFrom! <= toDate(today) &&
        (!row.effectiveUntil || row.effectiveUntil > toDate(today)),
    );
    const draft = rows.find((row) => !row.approvedAt);
    const bed = resident.bedAllocations[0]?.bed;
    return {
      today,
      resident: {
        id: resident.id,
        name: `${resident.firstName} ${resident.lastName}`,
        reference: resident.reference,
        dateOfBirth: fromDate(resident.dateOfBirth),
        room: bed ? `${bed.room.number} · ${bed.label}` : null,
        allergies: actor.permissions.has('allergies.read')
          ? (await allergyWarnings(this.prisma, [residentId]))(residentId)
          : null,
      },
      current: current ? entry(current) : null,
      draft: draft ? entry(draft) : null,
      awaitingClinical: draft
        ? !draft.clinicalAt &&
          changedSections(answersOf(current), answersOf(draft), true).length > 0
        : false,
      history: rows.filter((row) => row.approvedAt).map(entry),
      may: this.may(actor),
    };
  }

  /** The plan in force, which a draft is compared with. */
  private latest(tx: Prisma.TransactionClient, residentId: string) {
    return tx.supportPlan.findFirst({
      where: { residentId, approvedAt: { not: null } },
      orderBy: { number: 'desc' },
    });
  }

  async save(actor: Principal, residentId: string, input: SupportPlanInput, meta: RequestMeta) {
    const subject = await this.access.current(actor, residentId);
    const may = this.may(actor);
    return this.prisma.$transaction(async (tx) => {
      await lock(tx, `support.${residentId}`);
      const draft = await tx.supportPlan.findFirst({ where: { residentId, approvedAt: null } });
      if ((draft?.version ?? 0) !== input.version) throw new ConflictException(versionConflict());
      const approved = await this.latest(tx, residentId);
      const before = draft ?? approved;
      const clinical = changedSections(answersOf(before), input.sections, true);
      if (clinical.length && !may.clinical) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'A nurse or doctor changes diet, fluids, medication, skin and eye instructions.',
        });
      }
      const changedElsewhere = changedSections(answersOf(before), input.sections, false).length > 0;
      if (changedElsewhere && !may.write) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'A care manager changes the other instructions.',
        });
      }
      // A clinical sign-off covers exactly what was signed.
      const signed = clinical.length === 0 && draft?.clinicalAt;
      const data = {
        doctor: input.doctor,
        diagnosis: input.diagnosis,
        reviewOn: toDate(input.reviewOn),
        sections: input.sections as unknown as Prisma.InputJsonObject,
        clinicalById: signed ? draft.clinicalById : null,
        clinicalAt: signed ? draft.clinicalAt : null,
      };
      const row = draft
        ? await tx.supportPlan.update({
            where: { id: draft.id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.supportPlan.create({
            data: {
              ...data,
              residentId,
              number: (approved?.number ?? 0) + 1,
              createdById: actor.userId,
            },
          });
      await this.access.record(
        actor,
        draft ? 'care.support_plan_changed' : 'care.support_plan_created',
        'support_plan',
        row.id,
        subject,
        meta,
        tx,
      );
      return { id: row.id, version: row.version };
    });
  }

  private async draft(tx: Prisma.TransactionClient, residentId: string, version: number) {
    await lock(tx, `support.${residentId}`);
    const row = await tx.supportPlan.findFirst({ where: { residentId, approvedAt: null } });
    if (!row) throw rule('NO_DRAFT', 'There is no draft to work on.');
    if (row.version !== version) throw new ConflictException(versionConflict());
    return row;
  }

  /** A nurse or doctor confirms the clinical instructions of the draft. */
  async signClinical(
    actor: Principal,
    residentId: string,
    input: SupportActionInput,
    meta: RequestMeta,
  ) {
    const subject = await this.access.current(actor, residentId);
    return this.prisma.$transaction(async (tx) => {
      const row = await this.draft(tx, residentId, input.version);
      await tx.supportPlan.update({
        where: { id: row.id },
        data: { clinicalById: actor.userId, clinicalAt: new Date(), version: { increment: 1 } },
      });
      await this.access.record(
        actor,
        'care.support_plan_signed',
        'support_plan',
        row.id,
        subject,
        meta,
        tx,
      );
      return { signed: true };
    });
  }

  async approve(
    actor: Principal,
    residentId: string,
    input: SupportApprovalInput,
    meta: RequestMeta,
  ) {
    const subject = await this.access.current(actor, residentId);
    if (input.effectiveFrom < nowIn(subject.timezone).date) {
      throw rule('EFFECTIVE_IN_PAST', 'A plan starts today or later.');
    }
    return this.prisma.$transaction(async (tx) => {
      const row = await this.draft(tx, residentId, input.version);
      const before = await this.latest(tx, residentId);
      if (!row.clinicalAt && changedSections(answersOf(before), answersOf(row), true).length) {
        throw rule(
          'CLINICAL_SIGNATURE_NEEDED',
          'A nurse or doctor must confirm the clinical instructions first.',
        );
      }
      const from = toDate(input.effectiveFrom);
      if (before?.effectiveFrom && before.effectiveFrom > from) {
        throw rule('EFFECTIVE_BEFORE_PLAN', 'A later plan already starts after that date.');
      }
      if (before) {
        await tx.supportPlan.update({ where: { id: before.id }, data: { effectiveUntil: from } });
      }
      await tx.supportPlan.update({
        where: { id: row.id },
        data: {
          approvedById: actor.userId,
          approvedAt: new Date(),
          effectiveFrom: from,
          version: { increment: 1 },
        },
      });
      await this.access.record(
        actor,
        'care.support_plan_approved',
        'support_plan',
        row.id,
        subject,
        meta,
        tx,
        { effectiveFrom: input.effectiveFrom },
      );
      return { approved: true };
    });
  }
}
