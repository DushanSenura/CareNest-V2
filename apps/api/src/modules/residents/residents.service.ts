import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Role } from '@carenest/permissions';
import type {
  CarerOption,
  CareRole,
  ResidentDetail,
  ResidentSummary,
  TimelineEntry,
} from '@carenest/types';
import type {
  AssignCarerInput,
  ChangeStatusInput,
  CreateContactInput,
  DischargeResidentInput,
  RecordConsentInput,
  ResidentQuery,
  TransferResidentInput,
  UpdateContactInput,
  UpdateResidentInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { releaseAccommodation } from '../accommodation/release.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { releaseEngagement } from '../engagement-release.js';
import { releaseMeals } from '../meals/release.js';
import { releaseCare } from '../care/release.js';
import { releaseClinical } from '../clinical/release.js';
import { releaseMedication } from '../medication/release.js';
import { releaseAppointments } from '../scheduling/release.js';
import { documentCategories, ENDED, residentScope, resolvePlace, seesProfiles } from './access.js';
import { canChangeStatus } from './lifecycle.js';
import { assertFreePlace, fromDate, namesOf, ref, toDate } from './records.js';

const summaryInclude = {
  facility: { select: { id: true, name: true } },
  branch: { select: { id: true, name: true } },
} as const;

type SummaryRow = Prisma.ResidentGetPayload<{ include: typeof summaryInclude }>;

const toSummary = (row: SummaryRow): ResidentSummary => ({
  id: row.id,
  reference: row.reference,
  firstName: row.firstName,
  lastName: row.lastName,
  preferredName: row.preferredName,
  status: row.status,
  facility: ref(row.facility)!,
  branch: ref(row.branch),
});

/** Staff roles that may hold each kind of care assignment. */
export const CARE_ROLE_HOLDERS: Record<CareRole, Role> = {
  PRIMARY_CAREGIVER: 'CAREGIVER',
  CAREGIVER: 'CAREGIVER',
  NURSE: 'NURSE',
  DOCTOR: 'DOCTOR',
  CARE_MANAGER: 'CARE_MANAGER',
  THERAPIST: 'PHYSIOTHERAPIST',
};

const rule = (code: string, message: string) => new ConflictException({ code, message });
const invalid = (path: string, message: string) =>
  new BadRequestException({
    code: 'VALIDATION_FAILED',
    message,
    details: [{ path, message }],
  });

@Injectable()
export class ResidentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: Principal, query: ResidentQuery) {
    const terms = query.search?.split(/\s+/).filter(Boolean) ?? [];
    const where: Prisma.ResidentWhereInput = {
      AND: [
        residentScope(actor),
        { facilityId: query.facilityId, branchId: query.branchId, status: query.status },
        // Every word must match somewhere, so "first last" works.
        ...terms.map((term) => ({
          OR: [
            { firstName: contains(term) },
            { lastName: contains(term) },
            { preferredName: contains(term) },
            { reference: contains(term) },
          ],
        })),
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.resident.findMany({
        where,
        include: summaryInclude,
        orderBy: [{ lastName: query.sortOrder }, { firstName: query.sortOrder }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.resident.count({ where }),
    ]);
    return new Page(rows.map(toSummary), total, query);
  }

  async detail(actor: Principal, id: string, meta: RequestMeta): Promise<ResidentDetail> {
    const row = await this.find(actor, id);
    const [contacts, consents, assignments, discharge, applications] = await Promise.all([
      this.prisma.residentContact.findMany({
        where: { residentId: id, removedAt: null },
        orderBy: [{ isEmergency: 'desc' }, { name: 'asc' }],
      }),
      this.prisma.residentConsent.findMany({
        where: { residentId: id },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
      this.prisma.residentAssignment.findMany({
        where: { residentId: id, endedAt: null },
        include: { user: { select: { id: true, firstName: true, lastName: true } } },
        orderBy: { startedAt: 'asc' },
      }),
      this.prisma.dischargeRecord.findUnique({ where: { residentId: id } }),
      actor.permissions.has('admissions.read')
        ? this.prisma.admissionApplication.findMany({
            where: { residentId: id },
            select: { id: true, reference: true, status: true },
          })
        : [],
    ]);
    const names = await namesOf(
      this.prisma,
      consents.map((consent) => consent.recordedById),
    );
    // Opening a profile is recorded: it contains personal and care information.
    await this.record(actor, 'resident.viewed', row, meta);

    const seen = new Set<string>();
    return {
      ...toSummary(row),
      dateOfBirth: fromDate(row.dateOfBirth),
      gender: row.gender,
      nationalId: actor.permissions.has('residents.update') ? row.nationalId : undefined,
      preferredLanguage: row.preferredLanguage,
      phone: row.phone,
      careRequirements: row.careRequirements,
      mobilityNeeds: row.mobilityNeeds,
      dietaryRequirements: row.dietaryRequirements,
      admittedOn: row.admittedOn && fromDate(row.admittedOn),
      endedOn: row.endedOn && fromDate(row.endedOn),
      version: row.version,
      contacts: contacts.map((contact) => ({
        id: contact.id,
        name: contact.name,
        relationship: contact.relationship,
        phone: contact.phone,
        email: contact.email,
        isEmergency: contact.isEmergency,
        isGuardian: contact.isGuardian,
        legalAuthority: contact.legalAuthority,
        version: contact.version,
      })),
      consents: consents.map((consent) => {
        const current = !seen.has(consent.type);
        seen.add(consent.type);
        return {
          id: consent.id,
          type: consent.type,
          decision: consent.decision,
          givenBy: consent.givenBy,
          relationship: consent.relationship,
          effectiveOn: fromDate(consent.effectiveOn),
          notes: consent.notes,
          recordedBy: names(consent.recordedById),
          createdAt: consent.createdAt.toISOString(),
          current,
        };
      }),
      assignments: assignments.map((assignment) => ({
        id: assignment.id,
        user: {
          id: assignment.user.id,
          name: `${assignment.user.firstName} ${assignment.user.lastName}`,
        },
        careRole: assignment.careRole,
        startedAt: assignment.startedAt.toISOString(),
        endedAt: null,
      })),
      discharge: discharge && {
        dischargedOn: fromDate(discharge.dischargedOn),
        destination: discharge.destination,
        reason: discharge.reason,
        summary: discharge.summary,
      },
      applications,
    };
  }

  async update(
    actor: Principal,
    id: string,
    { version, dateOfBirth, ...changes }: UpdateResidentInput,
    meta: RequestMeta,
  ): Promise<void> {
    const row = await this.editable(actor, id);
    await this.prisma.$transaction(async (tx) => {
      await this.bump(tx, id, version, { ...changes, dateOfBirth: toDate(dateOfBirth) });
      // Field names only: the values are personal information.
      await this.record(actor, 'resident.updated', row, meta, tx, {
        fields: Object.keys(changes),
      });
    });
  }

  // Family and contacts

  async addContact(actor: Principal, id: string, input: CreateContactInput, meta: RequestMeta) {
    const row = await this.editable(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const contact = await tx.residentContact.create({ data: { ...input, residentId: id } });
      await this.record(actor, 'resident.contact_added', row, meta, tx, { contactId: contact.id });
    });
  }

  async updateContact(
    actor: Principal,
    id: string,
    contactId: string,
    { version, ...changes }: UpdateContactInput,
    meta: RequestMeta,
  ) {
    const row = await this.editable(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.residentContact.updateMany({
        where: { id: contactId, residentId: id, removedAt: null, version },
        data: { ...changes, version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'resident.contact_updated', row, meta, tx, { contactId });
    });
  }

  async removeContact(
    actor: Principal,
    id: string,
    contactId: string,
    version: number,
    meta: RequestMeta,
  ) {
    const row = await this.editable(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.residentContact.updateMany({
        where: { id: contactId, residentId: id, removedAt: null, version },
        data: { removedAt: new Date(), version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'resident.contact_removed', row, meta, tx, { contactId });
    });
  }

  // Consent

  async recordConsent(actor: Principal, id: string, input: RecordConsentInput, meta: RequestMeta) {
    const row = await this.editable(actor, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.residentConsent.create({
        data: {
          ...input,
          effectiveOn: toDate(input.effectiveOn),
          residentId: id,
          recordedById: actor.userId,
        },
      });
      await this.record(actor, 'resident.consent_recorded', row, meta, tx, {
        consentType: input.type,
        decision: input.decision,
      });
    });
  }

  // Care team

  async carers(actor: Principal, id: string): Promise<CarerOption[]> {
    const row = await this.find(actor, id);
    const assignments = await this.prisma.userRole.findMany({
      where: this.carerFilter(row, [...new Set(Object.values(CARE_ROLE_HOLDERS))]),
      include: { user: { select: { id: true, firstName: true, lastName: true } } },
      orderBy: [{ user: { lastName: 'asc' } }, { user: { firstName: 'asc' } }],
    });
    return assignments.map((assignment) => ({
      id: assignment.user.id,
      name: `${assignment.user.firstName} ${assignment.user.lastName}`,
      role: assignment.roleKey,
    }));
  }

  async assign(actor: Principal, id: string, input: AssignCarerInput, meta: RequestMeta) {
    const row = await this.editable(actor, id);
    const role = CARE_ROLE_HOLDERS[input.careRole];
    const eligible = await this.prisma.userRole.findFirst({
      where: { ...this.carerFilter(row, [role]), userId: input.userId },
    });
    if (!eligible) {
      throw invalid('userId', 'That person does not hold the matching role at this facility.');
    }
    await this.prisma.$transaction(async (tx) => {
      const open = await tx.residentAssignment.count({
        where: { residentId: id, userId: input.userId, endedAt: null },
      });
      if (open) throw rule('ALREADY_ASSIGNED', 'That person is already assigned.');
      if (input.careRole === 'PRIMARY_CAREGIVER') {
        // There is one primary caregiver; the previous assignment ends.
        await tx.residentAssignment.updateMany({
          where: { residentId: id, careRole: 'PRIMARY_CAREGIVER', endedAt: null },
          data: { endedAt: new Date() },
        });
      }
      await tx.residentAssignment.create({
        data: { ...input, residentId: id, assignedById: actor.userId },
      });
      await this.record(actor, 'resident.carer_assigned', row, meta, tx, {
        userId: input.userId,
        careRole: input.careRole,
      });
    });
  }

  async unassign(actor: Principal, id: string, assignmentId: string, meta: RequestMeta) {
    const row = await this.editable(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const ended = await tx.residentAssignment.updateMany({
        where: { id: assignmentId, residentId: id, endedAt: null },
        data: { endedAt: new Date() },
      });
      if (ended.count !== 1) throw new NotFoundException('Assignment not found.');
      await this.record(actor, 'resident.carer_unassigned', row, meta, tx, { assignmentId });
    });
  }

  // Lifecycle

  async changeStatus(actor: Principal, id: string, input: ChangeStatusInput, meta: RequestMeta) {
    const row = await this.find(actor, id);
    if (!canChangeStatus(row.status, input.status)) {
      throw rule('INVALID_TRANSITION', 'That status change is not possible from the current one.');
    }
    this.assertAfterAdmission(row, 'effectiveOn', input.effectiveOn);
    const ends = input.status === 'TRANSFERRED' || input.status === 'DECEASED';
    await this.prisma.$transaction(async (tx) => {
      await this.bump(tx, id, input.version, {
        status: input.status,
        ...(ends ? { endedOn: toDate(input.effectiveOn) } : {}),
      });
      if (ends) {
        await this.endAssignments(tx, id);
        await releaseCare(tx, { residentId: id, on: input.effectiveOn, ended: true });
        await releaseClinical(tx, { residentId: id, on: input.effectiveOn, ended: true });
        await releaseMedication(tx, { residentId: id, ended: true, actorId: actor.userId });
        await releaseAppointments(tx, { residentId: id, ended: true, actorId: actor.userId });
        await releaseMeals(tx, { residentId: id, on: input.effectiveOn, ended: true });
        await releaseEngagement(tx, {
          residentId: id,
          on: input.effectiveOn,
          ended: true,
          actorId: actor.userId,
        });
        await releaseAccommodation(tx, {
          residentId: id,
          on: input.effectiveOn,
          reason: input.reason,
          actorId: actor.userId,
        });
      }
      await tx.residentStatusHistory.create({
        data: {
          residentId: id,
          fromStatus: row.status,
          toStatus: input.status,
          reason: input.reason,
          effectiveOn: toDate(input.effectiveOn),
          changedById: actor.userId,
        },
      });
      await this.record(actor, 'resident.status_changed', row, meta, tx, {
        from: row.status,
        status: input.status,
      });
    });
  }

  async transfer(actor: Principal, id: string, input: TransferResidentInput, meta: RequestMeta) {
    const row = await this.current(actor, id);
    this.assertAfterAdmission(row, 'effectiveOn', input.effectiveOn);
    await this.prisma.$transaction(async (tx) => {
      const to = await resolvePlace(tx, actor, input.facilityId, input.branchId);
      if (to.organizationId !== row.organizationId) {
        throw new NotFoundException('Facility not found.');
      }
      if (to.facilityId === row.facilityId && to.branchId === row.branchId) {
        throw invalid('facilityId', 'The resident is already there.');
      }
      const moving = to.facilityId !== row.facilityId;
      if (moving) await assertFreePlace(tx, to.facilityId);
      await this.bump(tx, id, input.version, {
        facilityId: to.facilityId,
        branchId: to.branchId,
      });
      // Staff of the old facility no longer look after this person.
      if (moving) {
        await this.endAssignments(tx, id);
        await releaseCare(tx, { residentId: id, on: input.effectiveOn, ended: false });
        await releaseClinical(tx, { residentId: id, on: input.effectiveOn, ended: false });
        await releaseMedication(tx, { residentId: id, ended: false, actorId: actor.userId });
        await releaseAppointments(tx, { residentId: id, ended: false, actorId: actor.userId });
        await releaseMeals(tx, { residentId: id, on: input.effectiveOn, ended: false });
        await releaseEngagement(tx, {
          residentId: id,
          on: input.effectiveOn,
          ended: false,
          actorId: actor.userId,
        });
      }
      await releaseAccommodation(tx, {
        residentId: id,
        on: input.effectiveOn,
        reason: input.reason,
        actorId: actor.userId,
        keep: {
          facilityId: to.facilityId,
          OR: [{ branchId: null }, { branchId: to.branchId }],
        },
      });
      await tx.residentTransfer.create({
        data: {
          residentId: id,
          fromFacilityId: row.facilityId,
          fromBranchId: row.branchId,
          toFacilityId: to.facilityId,
          toBranchId: to.branchId,
          reason: input.reason,
          effectiveOn: toDate(input.effectiveOn),
          createdById: actor.userId,
        },
      });
      await this.record(actor, 'resident.transferred', row, meta, tx, {
        fromFacilityId: row.facilityId,
        toFacilityId: to.facilityId,
      });
    });
  }

  async discharge(
    actor: Principal,
    id: string,
    { version, dischargedOn, ...input }: DischargeResidentInput,
    meta: RequestMeta,
  ) {
    const row = await this.current(actor, id);
    this.assertAfterAdmission(row, 'dischargedOn', dischargedOn);
    await this.prisma.$transaction(async (tx) => {
      await this.bump(tx, id, version, { status: 'DISCHARGED', endedOn: toDate(dischargedOn) });
      await this.endAssignments(tx, id);
      await releaseAccommodation(tx, {
        residentId: id,
        on: dischargedOn,
        reason: 'Discharged',
        actorId: actor.userId,
      });
      await releaseCare(tx, { residentId: id, on: dischargedOn, ended: true });
      await releaseClinical(tx, { residentId: id, on: dischargedOn, ended: true });
      await releaseMedication(tx, { residentId: id, ended: true, actorId: actor.userId });
      await releaseAppointments(tx, { residentId: id, ended: true, actorId: actor.userId });
      await releaseMeals(tx, { residentId: id, on: dischargedOn, ended: true });
      await releaseEngagement(tx, {
        residentId: id,
        on: dischargedOn,
        ended: true,
        actorId: actor.userId,
      });
      await tx.dischargeRecord.create({
        data: {
          ...input,
          dischargedOn: toDate(dischargedOn),
          residentId: id,
          createdById: actor.userId,
        },
      });
      await tx.residentStatusHistory.create({
        data: {
          residentId: id,
          fromStatus: row.status,
          toStatus: 'DISCHARGED',
          reason: input.reason,
          effectiveOn: toDate(dischargedOn),
          changedById: actor.userId,
        },
      });
      await this.record(actor, 'resident.discharged', row, meta, tx);
    });
  }

  async timeline(actor: Principal, id: string): Promise<TimelineEntry[]> {
    await this.find(actor, id);
    const documents = actor.permissions.has('documents.read');
    const [statuses, transfers, consents, assignments, files] = await Promise.all([
      this.prisma.residentStatusHistory.findMany({ where: { residentId: id } }),
      this.prisma.residentTransfer.findMany({ where: { residentId: id } }),
      this.prisma.residentConsent.findMany({ where: { residentId: id } }),
      this.prisma.residentAssignment.findMany({ where: { residentId: id } }),
      documents
        ? this.prisma.residentDocument.findMany({
            where: { residentId: id, category: { in: documentCategories(actor) } },
          })
        : [],
    ]);
    const facilities = await this.prisma.facility.findMany({
      where: { id: { in: transfers.flatMap((t) => [t.fromFacilityId, t.toFacilityId]) } },
      select: { id: true, name: true },
    });
    const place = new Map(facilities.map((facility) => [facility.id, facility.name]));
    const names = await namesOf(this.prisma, [
      ...statuses.map((item) => item.changedById),
      ...transfers.map((item) => item.createdById),
      ...consents.map((item) => item.recordedById),
      ...assignments.flatMap((item) => [item.userId, item.assignedById]),
      ...files.map((item) => item.uploadedById),
    ]);
    const words = (value: string) =>
      value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ');

    const entries: TimelineEntry[] = [
      ...statuses.map((item) => ({
        id: item.id,
        at: item.createdAt.toISOString(),
        kind: 'STATUS' as const,
        title: `Status: ${words(item.toStatus)}`,
        detail: `${item.reason} (effective ${fromDate(item.effectiveOn)})`,
        actor: names(item.changedById),
      })),
      ...transfers.map((item) => ({
        id: item.id,
        at: item.createdAt.toISOString(),
        kind: 'TRANSFER' as const,
        title:
          item.fromFacilityId === item.toFacilityId
            ? 'Moved to another branch'
            : `Transferred from ${place.get(item.fromFacilityId)} to ${place.get(item.toFacilityId)}`,
        detail: `${item.reason} (effective ${fromDate(item.effectiveOn)})`,
        actor: names(item.createdById),
      })),
      ...consents.map((item) => ({
        id: item.id,
        at: item.createdAt.toISOString(),
        kind: 'CONSENT' as const,
        title: `${words(item.type)} consent ${words(item.decision).toLowerCase()}`,
        detail: `By ${item.givenBy}`,
        actor: names(item.recordedById),
      })),
      ...assignments.flatMap((item) => {
        const title = `${names(item.userId)} · ${words(item.careRole).toLowerCase()}`;
        const started: TimelineEntry = {
          id: item.id,
          at: item.startedAt.toISOString(),
          kind: 'ASSIGNMENT',
          title: `Assigned: ${title}`,
          detail: null,
          actor: names(item.assignedById),
        };
        return item.endedAt
          ? [
              started,
              {
                ...started,
                id: `${item.id}-end`,
                at: item.endedAt.toISOString(),
                title: `Assignment ended: ${title}`,
                actor: null,
              },
            ]
          : [started];
      }),
      ...files.map((item) => ({
        id: item.id,
        at: item.createdAt.toISOString(),
        kind: 'DOCUMENT' as const,
        title: `Document added: ${item.title}`,
        detail: words(item.category),
        actor: names(item.uploadedById),
      })),
    ];
    return entries.sort((a, b) => b.at.localeCompare(a.at));
  }

  // Internals

  private async find(actor: Principal, id: string): Promise<SummaryRow & ResidentRecord> {
    // Directory-only roles never reach a single record, whatever their scope.
    const row = seesProfiles(actor)
      ? await this.prisma.resident.findFirst({
          where: { AND: [{ id }, residentScope(actor)] },
          include: summaryInclude,
        })
      : null;
    if (!row) throw new NotFoundException('Resident not found.');
    return row;
  }

  /** Records of ended residencies are read-only. */
  private async editable(actor: Principal, id: string) {
    const row = await this.find(actor, id);
    if ((ENDED as readonly string[]).includes(row.status)) {
      throw rule('RESIDENCY_ENDED', 'This residency has ended, so the record is read-only.');
    }
    return row;
  }

  /** Someone who holds a place now. */
  private async current(actor: Principal, id: string) {
    const row = await this.editable(actor, id);
    if (row.status === 'PENDING_ADMISSION') {
      throw rule('NOT_ADMITTED', 'Complete the admission first.');
    }
    return row;
  }

  private assertAfterAdmission(row: ResidentRecord, path: string, date: string) {
    if (row.admittedOn && date < fromDate(row.admittedOn)) {
      throw invalid(path, 'The date is before the admission date.');
    }
  }

  private async bump(
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
    data: Prisma.ResidentUncheckedUpdateManyInput,
  ) {
    const updated = await tx.resident.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
    });
    if (updated.count !== 1) throw new ConflictException(versionConflict());
  }

  private endAssignments(tx: Prisma.TransactionClient, residentId: string) {
    return tx.residentAssignment.updateMany({
      where: { residentId, endedAt: null },
      data: { endedAt: new Date() },
    });
  }

  private carerFilter(row: ResidentRecord, roles: Role[]): Prisma.UserRoleWhereInput {
    return {
      roleKey: { in: roles },
      organizationId: row.organizationId,
      user: { status: 'ACTIVE' },
      AND: [
        { OR: [{ facilityId: null }, { facilityId: row.facilityId }] },
        { OR: [{ branchId: null }, { branchId: row.branchId }] },
      ],
    };
  }

  private record(
    actor: Principal,
    action: string,
    row: ResidentRecord,
    meta: RequestMeta,
    tx?: Prisma.TransactionClient,
    metadata?: Record<string, string | string[]>,
  ) {
    return this.audit.record(
      {
        category: 'RESIDENT',
        action,
        resourceType: 'resident',
        resourceId: row.id,
        organizationId: row.organizationId,
        facilityId: row.facilityId,
        ...this.audit.actor(actor),
        metadata,
      },
      meta,
      tx,
    );
  }
}

type ResidentRecord = Prisma.ResidentGetPayload<object>;
