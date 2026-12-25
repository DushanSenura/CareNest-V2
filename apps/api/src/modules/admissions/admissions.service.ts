import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Permission } from '@carenest/permissions';
import type {
  AdmitResult,
  ApplicationDetail,
  ApplicationSummary,
  EnquirySummary,
  FamilyLoginOutcome,
} from '@carenest/types';
import type {
  AdmitInput,
  ApplicationActionInput,
  ApplicationQuery,
  AssessmentInput,
  CreateApplicationInput,
  CreateEnquiryInput,
  DecisionInput,
  EnquiryQuery,
  UpdateApplicationInput,
  UpdateEnquiryInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { ApplicationStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import { releaseAccommodation } from '../accommodation/release.js';
import { todayIn } from '../accommodation/state.js';
import { confirmationOf } from './confirmation.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { placeFilter, resolvePlace, seesCareNeeds } from '../residents/access.js';
import {
  assertFreePlace,
  fromDate,
  namesOf,
  nextReference,
  ref,
  toDate,
} from '../residents/records.js';
import { SubscriptionLimits } from '../subscriptions/limits.js';
import { AllocationsService } from '../accommodation/allocations.service.js';
import { FamilyStaffService } from '../family/staff.service.js';
import {
  assertSubmittable,
  completeAdmission,
  familyLoginsOf,
  residentFromRegistration,
} from './registration.workflow.js';

const place = {
  facility: { select: { id: true, name: true } },
  branch: { select: { id: true, name: true } },
} as const;
const enquiryInclude = {
  ...place,
  applications: { select: { id: true }, orderBy: { createdAt: 'desc' }, take: 1 },
} as const;

type EnquiryRow = Prisma.AdmissionEnquiryGetPayload<{ include: typeof enquiryInclude }>;
type ApplicationRow = Prisma.AdmissionApplicationGetPayload<{ include: typeof place }>;

const CARE_FIELDS = ['careRequirements', 'mobilityNeeds', 'dietaryRequirements'] as const;

const toEnquiry = (row: EnquiryRow): EnquirySummary => ({
  id: row.id,
  reference: row.reference,
  facility: ref(row.facility)!,
  branch: ref(row.branch),
  prospectiveName: row.prospectiveName,
  contactName: row.contactName,
  contactPhone: row.contactPhone,
  contactEmail: row.contactEmail,
  relationship: row.relationship,
  notes: row.notes,
  status: row.status,
  applicationId: row.applications[0]?.id ?? null,
  version: row.version,
  createdAt: row.createdAt.toISOString(),
});

const toApplication = (row: ApplicationRow): ApplicationSummary => ({
  id: row.id,
  reference: row.reference,
  facility: ref(row.facility)!,
  branch: ref(row.branch),
  firstName: row.firstName,
  lastName: row.lastName,
  status: row.status,
  requestedStartOn: row.requestedStartOn && fromDate(row.requestedStartOn),
  createdAt: row.createdAt.toISOString(),
});

const rule = (code: string, message: string) => new ConflictException({ code, message });
const optionalDate = (value: string | null | undefined) =>
  value === undefined ? undefined : value && toDate(value);

/** Today at the facility: the date its records carry. */
async function facilityToday(tx: Prisma.TransactionClient, facilityId: string) {
  const { timezone } = await tx.facility.findUniqueOrThrow({
    where: { id: facilityId },
    select: { timezone: true },
  });
  return todayIn(timezone);
}

@Injectable()
export class AdmissionsService {
  private readonly logger = new Logger(AdmissionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly limits: SubscriptionLimits,
    private readonly allocations: AllocationsService,
    private readonly storage: StorageService,
    private readonly family: FamilyStaffService,
  ) {}

  // Enquiries

  async listEnquiries(actor: Principal, query: EnquiryQuery) {
    const where: Prisma.AdmissionEnquiryWhereInput = {
      AND: [
        placeFilter(actor),
        { facilityId: query.facilityId, status: query.status },
        query.search
          ? {
              OR: [
                { prospectiveName: contains(query.search) },
                { contactName: contains(query.search) },
                { reference: contains(query.search) },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.admissionEnquiry.findMany({
        where,
        include: enquiryInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.admissionEnquiry.count({ where }),
    ]);
    return new Page(rows.map(toEnquiry), total, query);
  }

  async createEnquiry(actor: Principal, input: CreateEnquiryInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const at = await resolvePlace(tx, actor, input.facilityId, input.branchId);
      const row = await tx.admissionEnquiry.create({
        data: {
          ...input,
          organizationId: at.organizationId,
          branchId: at.branchId,
          reference: await nextReference(tx, at.organizationId, 'ENQ'),
          createdById: actor.userId,
        },
        include: enquiryInclude,
      });
      await this.record(actor, 'admission.enquiry_created', 'enquiry', row, meta, tx);
      return toEnquiry(row);
    });
  }

  async updateEnquiry(
    actor: Principal,
    id: string,
    { version, ...changes }: UpdateEnquiryInput,
    meta: RequestMeta,
  ) {
    const row = await this.findEnquiry(actor, id);
    if (row.status === 'CONVERTED') {
      throw rule('ENQUIRY_CONVERTED', 'This enquiry has become an application.');
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.admissionEnquiry.updateMany({
        where: { id, version, status: { not: 'CONVERTED' } },
        data: { ...changes, version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'admission.enquiry_updated', 'enquiry', row, meta, tx);
      return toEnquiry(
        await tx.admissionEnquiry.findUniqueOrThrow({ where: { id }, include: enquiryInclude }),
      );
    });
  }

  // Applications

  async list(actor: Principal, query: ApplicationQuery) {
    const terms = query.search?.split(/\s+/).filter(Boolean) ?? [];
    const where: Prisma.AdmissionApplicationWhereInput = {
      AND: [
        placeFilter(actor),
        { facilityId: query.facilityId, status: query.status },
        ...terms.map((term) => ({
          OR: [
            { firstName: contains(term) },
            { lastName: contains(term) },
            { reference: contains(term) },
          ],
        })),
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.admissionApplication.findMany({
        where,
        include: place,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.admissionApplication.count({ where }),
    ]);
    return new Page(rows.map(toApplication), total, query);
  }

  async detail(actor: Principal, id: string): Promise<ApplicationDetail> {
    const row = await this.find(actor, id);
    const care = seesCareNeeds(actor);
    const [assessments, events, resident, enquiry] = await Promise.all([
      care
        ? this.prisma.admissionAssessment.findMany({
            where: { applicationId: id },
            orderBy: { createdAt: 'desc' },
          })
        : [],
      this.prisma.admissionEvent.findMany({
        where: { applicationId: id },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      row.residentId
        ? this.prisma.resident.findUnique({
            where: { id: row.residentId },
            select: { id: true, reference: true, status: true, admittedOn: true },
          })
        : null,
      row.enquiryId
        ? this.prisma.admissionEnquiry.findUnique({
            where: { id: row.enquiryId },
            select: { id: true, reference: true },
          })
        : null,
    ]);
    const names = await namesOf(this.prisma, [
      ...assessments.map((item) => item.assessedById),
      ...events.map((item) => item.actorId),
    ]);
    return {
      ...toApplication(row),
      preferredName: row.preferredName,
      dateOfBirth: row.dateOfBirth && fromDate(row.dateOfBirth),
      gender: row.gender,
      nationalId: row.nationalId,
      preferredLanguage: row.preferredLanguage,
      ...(care
        ? {
            careRequirements: row.careRequirements,
            mobilityNeeds: row.mobilityNeeds,
            dietaryRequirements: row.dietaryRequirements,
            assessments: assessments.map((item) => ({
              id: item.id,
              careLevel: item.careLevel,
              recommendation: item.recommendation,
              notes: item.notes,
              assessedOn: fromDate(item.assessedOn),
              assessedBy: names(item.assessedById),
            })),
          }
        : {}),
      contactName: row.contactName,
      contactRelationship: row.contactRelationship,
      contactPhone: row.contactPhone,
      contactEmail: row.contactEmail,
      financialArrangement: row.financialArrangement,
      decisionReason: row.decisionReason,
      resident: resident && {
        id: resident.id,
        reference: resident.reference,
        status: resident.status,
      },
      confirmation: confirmationOf(events, resident?.admittedOn, names),
      enquiry,
      events: events.map((item) => ({
        id: item.id,
        status: item.status,
        note: item.note,
        actor: names(item.actorId),
        role: item.actorRole,
        at: item.createdAt.toISOString(),
      })),
      version: row.version,
    };
  }

  async create(actor: Principal, input: CreateApplicationInput, meta: RequestMeta) {
    this.assertMayWriteCare(actor, input);
    return this.prisma.$transaction(async (tx) => {
      const at = await resolvePlace(tx, actor, input.facilityId, input.branchId);
      await this.assertAdmissionsOpen(tx, at.facilityId);
      const { enquiryId, dateOfBirth, requestedStartOn, ...fields } = input;
      if (enquiryId) {
        const converted = await tx.admissionEnquiry.updateMany({
          where: {
            id: enquiryId,
            facilityId: at.facilityId,
            ...placeFilter(actor),
            status: { in: ['OPEN', 'FOLLOW_UP'] },
          },
          data: { status: 'CONVERTED', version: { increment: 1 } },
        });
        if (converted.count !== 1) {
          throw rule(
            'ENQUIRY_UNAVAILABLE',
            'That enquiry is closed or already has an application.',
          );
        }
      }
      const row = await tx.admissionApplication.create({
        data: {
          ...fields,
          dateOfBirth: optionalDate(dateOfBirth),
          requestedStartOn: optionalDate(requestedStartOn),
          enquiryId,
          organizationId: at.organizationId,
          branchId: at.branchId,
          reference: await nextReference(tx, at.organizationId, 'ADM'),
          createdById: actor.userId,
          events: { create: { status: 'DRAFT', actorId: actor.userId, actorRole: actor.role } },
        },
        include: place,
      });
      await this.record(actor, 'admission.application_created', 'application', row, meta, tx);
      return toApplication(row);
    });
  }

  async update(
    actor: Principal,
    id: string,
    { version, dateOfBirth, requestedStartOn, ...fields }: UpdateApplicationInput,
    meta: RequestMeta,
  ) {
    this.assertMayWriteCare(actor, fields);
    const row = await this.find(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.admissionApplication.updateMany({
        where: { id, version, status: 'DRAFT' },
        data: {
          ...fields,
          dateOfBirth: optionalDate(dateOfBirth),
          requestedStartOn: optionalDate(requestedStartOn),
          version: { increment: 1 },
        },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'admission.application_saved', 'application', row, meta, tx);
    });
  }

  /**
   * Erases a draft entered by mistake, or an application that was withdrawn. A draft goes with its
   * files. A submitted application has a resident record, which stays archived and keeps the
   * documents and history. The audit log keeps the fact of the deletion.
   */
  async remove(actor: Principal, id: string, version: number, meta: RequestMeta) {
    const row = await this.find(actor, id);
    const { status, residentId } = row;
    const draft = status === 'DRAFT' && !residentId;
    if (!draft && status !== 'WITHDRAWN') {
      throw rule('NOT_DELETABLE', 'Only a draft or a withdrawn application can be deleted.');
    }
    const files = await this.prisma.$transaction(async (tx) => {
      // Claims the row first, so that a submission cannot slip in between.
      const claimed = await tx.admissionApplication.updateMany({
        where: { id, version, status },
        data: { version: { increment: 1 } },
      });
      if (claimed.count !== 1) throw new ConflictException(versionConflict());
      let documents: { storageKey: string }[] = [];
      if (residentId) {
        await tx.residentDocument.updateMany({
          where: { applicationId: id },
          data: { residentId, applicationId: null },
        });
      } else {
        documents = await tx.residentDocument.findMany({
          where: { applicationId: id },
          select: { storageKey: true },
        });
        // Versions point at one another, so the links go first.
        await tx.residentDocument.updateMany({
          where: { applicationId: id },
          data: { replacesId: null },
        });
        await tx.residentDocument.deleteMany({ where: { applicationId: id } });
      }
      await tx.admissionAssessment.deleteMany({ where: { applicationId: id } });
      await tx.admissionEvent.deleteMany({ where: { applicationId: id } });
      await tx.admissionApplication.delete({ where: { id } });
      if (row.enquiryId) {
        // A mistaken draft puts the enquiry back to work; a withdrawal ends it.
        await tx.admissionEnquiry.update({
          where: { id: row.enquiryId },
          data: { status: draft ? 'OPEN' : 'CLOSED', version: { increment: 1 } },
        });
      }
      const action = draft ? 'admission.draft_deleted' : 'admission.withdrawn_deleted';
      await this.record(actor, action, 'application', row, meta, tx);
      return documents;
    });
    for (const { storageKey } of files) {
      await this.storage
        .remove(storageKey)
        .catch(() => this.logger.error(`Orphaned object ${storageKey}`));
    }
  }

  // Workflow

  async submit(actor: Principal, id: string, input: ApplicationActionInput, meta: RequestMeta) {
    const row = await this.find(actor, id);
    const missing = [
      !row.dateOfBirth && { path: 'dateOfBirth', message: 'Date of birth is needed' },
      !row.contactName && { path: 'contactName', message: 'A contact person is needed' },
      !row.contactPhone &&
        !row.contactEmail && { path: 'contactPhone', message: 'A phone number or email is needed' },
    ].filter((item) => !!item);
    if (missing.length) {
      throw new BadRequestException({
        code: 'APPLICATION_INCOMPLETE',
        message: `Complete the application first: ${missing.map((m) => m.message.toLowerCase()).join(', ')}.`,
        details: missing,
      });
    }
    await this.prisma.$transaction(async (tx) => {
      await this.assertAdmissionsOpen(tx, row.facilityId);
      await this.move(tx, actor, row, input.version, ['DRAFT'], 'SUBMITTED', input.note);
      await assertSubmittable(tx, row);
      if (!row.residentId) await this.createResident(tx, actor, row);
      await this.record(actor, 'admission.submitted', 'application', row, meta, tx);
    });
  }

  async assess(
    actor: Principal,
    id: string,
    { version, assessedOn, ...input }: AssessmentInput,
    meta: RequestMeta,
  ) {
    const row = await this.find(actor, id);
    await this.prisma.$transaction(async (tx) => {
      await this.move(tx, actor, row, version, ['SUBMITTED', 'ASSESSED'], 'ASSESSED');
      await tx.admissionAssessment.create({
        data: {
          ...input,
          assessedOn: toDate(assessedOn),
          applicationId: id,
          assessedById: actor.userId,
        },
      });
      await this.record(actor, 'admission.assessed', 'application', row, meta, tx, {
        recommendation: input.recommendation,
      });
    });
  }

  async approve(actor: Principal, id: string, input: ApplicationActionInput, meta: RequestMeta) {
    const row = await this.find(actor, id);
    await this.prisma.$transaction(async (tx) => {
      await this.move(tx, actor, row, input.version, ['ASSESSED'], 'APPROVED', input.note);
      // Applications submitted before residents were recorded at submission have none yet.
      const residentId = row.residentId ?? (await this.createResident(tx, actor, row));
      await this.record(actor, 'admission.approved', 'application', row, meta, tx, { residentId });
    });
  }

  async reject(actor: Principal, id: string, input: DecisionInput, meta: RequestMeta) {
    const row = await this.find(actor, id);
    await this.prisma.$transaction(async (tx) => {
      await this.move(
        tx,
        actor,
        row,
        input.version,
        ['SUBMITTED', 'ASSESSED'],
        'REJECTED',
        input.reason,
      );
      await tx.admissionApplication.update({
        where: { id },
        data: { decisionReason: input.reason },
      });
      if (row.residentId) await this.archivePending(tx, actor, row.residentId, input.reason);
      await this.record(actor, 'admission.rejected', 'application', row, meta, tx);
    });
  }

  async withdraw(actor: Principal, id: string, input: DecisionInput, meta: RequestMeta) {
    const row = await this.find(actor, id);
    // Undoing an approval is a decision of the same weight as making it.
    if (row.status === 'APPROVED' && !actor.permissions.has('admissions.approve')) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Only an approver can withdraw an approved application.',
      });
    }
    await this.prisma.$transaction(async (tx) => {
      await this.move(
        tx,
        actor,
        row,
        input.version,
        ['DRAFT', 'SUBMITTED', 'ASSESSED', 'APPROVED'],
        'WITHDRAWN',
        input.reason,
      );
      await tx.admissionApplication.update({
        where: { id },
        data: { decisionReason: input.reason },
      });
      if (row.residentId) await this.archivePending(tx, actor, row.residentId, input.reason);
      await this.record(actor, 'admission.withdrawn', 'application', row, meta, tx);
    });
  }

  /** The resident moves in: care consent and a free place are required. */
  async admit(
    actor: Principal,
    id: string,
    input: AdmitInput,
    meta: RequestMeta,
  ): Promise<AdmitResult> {
    const row = await this.find(actor, id);
    const { timezone } = await this.prisma.facility.findUniqueOrThrow({
      where: { id: row.facilityId },
      select: { timezone: true },
    });
    const admittedOn = todayIn(timezone);
    await this.prisma.$transaction(async (tx) => {
      await this.move(tx, actor, row, input.version, ['APPROVED'], 'ADMITTED');
      const residentId = row.residentId!;
      const arrange = await completeAdmission(tx, actor, row, residentId);
      const consent = await tx.residentConsent.findFirst({
        where: { residentId, type: 'CARE' },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      });
      if (consent?.decision !== 'GRANTED') {
        throw rule('CONSENT_REQUIRED', 'Record the resident’s consent to care before admission.');
      }
      await assertFreePlace(tx, row.facilityId);
      await tx.resident.update({
        where: { id: residentId },
        data: {
          status: 'ACTIVE',
          admittedOn: toDate(admittedOn),
          version: { increment: 1 },
        },
      });
      await tx.residentStatusHistory.create({
        data: {
          residentId,
          fromStatus: 'PENDING_ADMISSION',
          toStatus: 'ACTIVE',
          reason: `Admitted under application ${row.reference}`,
          effectiveOn: toDate(admittedOn),
          changedById: actor.userId,
        },
      });
      if (arrange.bedId) {
        await this.allocations.allocateIn(
          tx,
          actor,
          { bedId: arrange.bedId, residentId, startsOn: admittedOn, temporary: false },
          meta,
        );
      }
      await this.record(actor, 'admission.admitted', 'application', row, meta, tx, { residentId });
    });
    return { familyLogins: await this.createFamilyLogins(actor, row, meta) };
  }

  /**
   * Creates the family logins asked for on the registration. The resident is already admitted, so
   * one that cannot be made, for lack of consent or because the email is taken, is reported and
   * can be made later from the registration; it never undoes the admission.
   */
  private async createFamilyLogins(
    actor: Principal,
    row: ApplicationRecord,
    meta: RequestMeta,
  ): Promise<FamilyLoginOutcome[]> {
    const people = familyLoginsOf(row);
    const outcomes: FamilyLoginOutcome[] = [];
    for (const person of people) {
      const outcome = { name: person.name, email: person.email, temporaryPassword: null };
      if (!actor.permissions.has('family_access.manage' as Permission)) {
        outcomes.push({ ...outcome, skipped: 'Your role cannot create family logins.' });
        continue;
      }
      if (!person.email) {
        outcomes.push({ ...outcome, skipped: 'No email address was recorded.' });
        continue;
      }
      try {
        const result = await this.family.createLink(
          actor,
          {
            residentId: row.residentId!,
            userId: null,
            email: person.email,
            firstName: person.firstName,
            lastName: person.lastName,
            relationship: person.relationship.slice(0, 60),
            basis: 'RESIDENT_CONSENT',
            basisNote: null,
            scopes: ['WELLBEING', 'VISITS'],
          },
          meta,
        );
        outcomes.push({ ...outcome, temporaryPassword: result.temporaryPassword, skipped: null });
      } catch (error) {
        const reason =
          error instanceof HttpException
            ? (error.getResponse() as { message?: string }).message
            : undefined;
        this.logger.warn(
          `Family login not created for ${row.reference}: ${String(reason ?? error)}`,
        );
        outcomes.push({ ...outcome, skipped: reason ?? 'The login could not be created.' });
      }
    }
    return outcomes;
  }

  // Internals

  /** The resident record, awaiting admission, with the application's documents. */
  private async createResident(
    tx: Prisma.TransactionClient,
    actor: Principal,
    row: ApplicationRecord & ApplicationRow,
  ): Promise<string> {
    await this.limits.assertCanAdd(tx, row.organizationId, 'residents');
    const intake = residentFromRegistration(row);
    // The facility's date, which near midnight is not the server's.
    const today = await facilityToday(tx, row.facilityId);
    const resident = await tx.resident.create({
      data: {
        organizationId: row.organizationId,
        facilityId: row.facilityId,
        branchId: row.branchId,
        reference: await nextReference(tx, row.organizationId, 'RES'),
        firstName: row.firstName,
        lastName: row.lastName,
        preferredName: row.preferredName,
        // Submission guarantees it.
        dateOfBirth: row.dateOfBirth!,
        gender: row.gender,
        nationalId: row.nationalId,
        preferredLanguage: row.preferredLanguage,
        careRequirements: row.careRequirements,
        mobilityNeeds: row.mobilityNeeds,
        dietaryRequirements: row.dietaryRequirements,
        contacts:
          row.contactName && !intake?.contacts.length
            ? {
                create: {
                  name: row.contactName,
                  relationship: row.contactRelationship ?? 'Contact',
                  phone: row.contactPhone,
                  email: row.contactEmail,
                  isEmergency: true,
                },
              }
            : undefined,
        ...(intake
          ? {
              phone: intake.phone,
              careRequirements: intake.careRequirements,
              ...(intake.contacts.length ? { contacts: { create: intake.contacts } } : {}),
            }
          : {}),
        statusHistory: {
          create: {
            toStatus: 'PENDING_ADMISSION',
            reason: `Application ${row.reference} submitted`,
            effectiveOn: toDate(today),
            changedById: actor.userId,
          },
        },
      },
    });
    await tx.admissionApplication.update({
      where: { id: row.id },
      data: { residentId: resident.id },
    });
    await tx.residentDocument.updateMany({
      where: { applicationId: row.id },
      data: { residentId: resident.id },
    });
    return resident.id;
  }

  /** A rejected or withdrawn application leaves its resident record archived, never deleted. */
  private async archivePending(
    tx: Prisma.TransactionClient,
    actor: Principal,
    residentId: string,
    reason: string,
  ) {
    const resident = await tx.resident.findUniqueOrThrow({
      where: { id: residentId },
      select: { facilityId: true },
    });
    const today = await facilityToday(tx, resident.facilityId);
    await releaseAccommodation(tx, { residentId, on: today, reason, actorId: actor.userId });
    await tx.resident.update({
      where: { id: residentId },
      data: { status: 'ARCHIVED', version: { increment: 1 } },
    });
    await tx.residentStatusHistory.create({
      data: {
        residentId,
        fromStatus: 'PENDING_ADMISSION',
        toStatus: 'ARCHIVED',
        reason,
        effectiveOn: toDate(today),
        changedById: actor.userId,
      },
    });
  }

  /** Advances the workflow only if nobody else has moved or edited the application. */
  private async move(
    tx: Prisma.TransactionClient,
    actor: Principal,
    row: ApplicationRow,
    version: number,
    from: ApplicationStatus[],
    to: ApplicationStatus,
    note?: string | null,
  ) {
    if (!from.includes(row.status)) {
      throw rule('INVALID_TRANSITION', 'That step is not possible at this stage.');
    }
    const updated = await tx.admissionApplication.updateMany({
      where: { id: row.id, version, status: { in: from } },
      data: { status: to, version: { increment: 1 } },
    });
    if (updated.count !== 1) throw new ConflictException(versionConflict());
    await tx.admissionEvent.create({
      data: {
        applicationId: row.id,
        status: to,
        note,
        actorId: actor.userId,
        actorRole: actor.role,
      },
    });
  }

  private async assertAdmissionsOpen(tx: Prisma.TransactionClient, facilityId: string) {
    const settings = await tx.facilitySettings.findUnique({ where: { facilityId } });
    if (settings && !settings.admissionsOpen) {
      throw rule('ADMISSIONS_CLOSED', 'This facility is not accepting new admissions.');
    }
  }

  private assertMayWriteCare(actor: Principal, input: Partial<Record<string, unknown>>) {
    if (!seesCareNeeds(actor) && CARE_FIELDS.some((field) => input[field])) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Your role cannot record care needs.',
      });
    }
  }

  private async find(actor: Principal, id: string): Promise<ApplicationRow & ApplicationRecord> {
    const row = await this.prisma.admissionApplication.findFirst({
      where: { AND: [{ id }, placeFilter(actor)] },
      include: place,
    });
    if (!row) throw new NotFoundException('Application not found.');
    return row;
  }

  private async findEnquiry(actor: Principal, id: string) {
    const row = await this.prisma.admissionEnquiry.findFirst({
      where: { AND: [{ id }, placeFilter(actor)] },
    });
    if (!row) throw new NotFoundException('Enquiry not found.');
    return row;
  }

  private record(
    actor: Principal,
    action: string,
    resourceType: 'enquiry' | 'application',
    row: { id: string; organizationId: string; facilityId: string; reference: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
    metadata?: Record<string, string>,
  ) {
    return this.audit.record(
      {
        category: 'ADMISSION',
        action,
        resourceType,
        resourceId: row.id,
        organizationId: row.organizationId,
        facilityId: row.facilityId,
        ...this.audit.actor(actor),
        // References and identifiers only: no names or care details.
        metadata: { reference: row.reference, ...metadata },
      },
      meta,
      tx,
    );
  }
}

type ApplicationRecord = Prisma.AdmissionApplicationGetPayload<object>;
