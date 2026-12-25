import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Permission } from '@carenest/permissions';
import type {
  DuplicateMatch,
  RegistrationDetail,
  RegistrationOptions,
  RegistrationValues,
} from '@carenest/types';
import {
  type CreateRegistrationInput,
  type DuplicateReviewInput,
  REGISTRATION_STEP_KEYS,
  type RegistrationData,
  type RegistrationEntry,
  registrationGaps,
  registrationStep,
  type RegistrationStepKey,
  registrationStepSchemas,
  registrationWarnings,
  type SaveRegistrationStepInput,
} from '@carenest/validation';
import { versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { todayIn } from '../accommodation/state.js';
import { AuditService } from '../audit-logs/audit.service.js';
import {
  applicationCategories,
  placeFilter,
  residentScope,
  resolvePlace,
} from '../residents/access.js';
import { namesOf, nextReference, ref, toDate } from '../residents/records.js';
import { CARE_ROLE_HOLDERS, carerFilter } from '../residents/residents.service.js';
import { findDuplicates } from './registration.duplicates.js';
import { confirmationOf } from './confirmation.js';
import { renderRegistration } from './registration.pdf.js';
import {
  type ApplicationRecord,
  COLUMNS,
  contactsOf,
  dataOf,
  storedOf,
  syncResident,
} from './registration.workflow.js';

const include = {
  facility: { select: { id: true, name: true, timezone: true } },
  branch: { select: { id: true, name: true } },
} as const;
type Row = ApplicationRecord & {
  facility: { id: string; name: string; timezone: string };
  branch: { id: string; name: string } | null;
};

const rule = (code: string, message: string) => new ConflictException({ code, message });
const invalid = (path: string, message: string) =>
  new BadRequestException({
    code: 'VALIDATION_FAILED',
    message,
    details: [{ path, message }],
  });

const seesMoney = (actor: Principal) =>
  actor.permissions.has('billing.read') || actor.permissions.has('admissions.approve');

/**
 * Which steps a reader gets. Whoever registers residents reviews the intake they gather; others,
 * reading it from a resident record, get what their role may read there.
 */
export function visibleSteps(actor: Principal): RegistrationStepKey[] {
  const has = (key: Permission) => actor.permissions.has(key);
  if (has('residents.register')) {
    return REGISTRATION_STEP_KEYS.filter((key) => key !== 'financial' || seesMoney(actor));
  }
  const medical = has('medical_history.read');
  const allowed: Record<RegistrationStepKey, boolean> = {
    personal: has('residents.update'),
    family: has('residents.update'),
    admission: has('admissions.read'),
    medical,
    medication: medical,
    physical: has('residents.read'),
    mental: medical,
    nutrition: has('residents.read'),
    accommodation: has('residents.read'),
    care: has('residents.read'),
    financial: has('billing.read'),
    consent: has('residents.update'),
  };
  return REGISTRATION_STEP_KEYS.filter((key) => allowed[key]);
}

/**
 * A draft is open to its registrars. Afterwards, whoever may edit resident data keeps editing the
 * intake. Once the resident record exists, contacts are kept there; after admission so are consent,
 * bed and care team.
 */
export function editableSteps(
  actor: Principal,
  status: string,
  hasResident: boolean,
): RegistrationStepKey[] {
  if (!actor.permissions.has('residents.register')) return [];
  if (status === 'DRAFT') return visibleSteps(actor);
  if (!actor.permissions.has('residents.update')) return [];
  if (status === 'REJECTED' || status === 'WITHDRAWN') return [];
  const elsewhere: RegistrationStepKey[] = [
    ...(hasResident ? (['family'] as const) : []),
    ...(status === 'ADMITTED' ? (['accommodation', 'consent'] as const) : []),
  ];
  return visibleSteps(actor).filter((key) => !elsewhere.includes(key));
}

@Injectable()
export class RegistrationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async create(actor: Principal, input: CreateRegistrationInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const at = await resolvePlace(tx, actor, input.facilityId, input.branchId);
      const settings = await tx.facilitySettings.findUnique({
        where: { facilityId: at.facilityId },
      });
      if (settings && !settings.admissionsOpen) {
        throw rule('ADMISSIONS_CLOSED', 'This facility is not accepting new admissions.');
      }
      const row = await tx.admissionApplication.create({
        data: {
          organizationId: at.organizationId,
          facilityId: at.facilityId,
          branchId: at.branchId,
          reference: await nextReference(tx, at.organizationId, 'ADM'),
          firstName: input.firstName,
          lastName: input.lastName,
          registration: {},
          createdById: actor.userId,
          events: { create: { status: 'DRAFT', actorId: actor.userId, actorRole: actor.role } },
        },
      });
      await this.record(actor, 'registration.created', row, meta, tx);
      return { id: row.id };
    });
  }

  async detail(actor: Principal, id: string): Promise<RegistrationDetail> {
    return this.view(actor, await this.find(actor, id));
  }

  /** The intake of an admitted resident, as far as the reader's role goes. */
  async forResident(actor: Principal, residentId: string): Promise<RegistrationDetail | null> {
    const resident = await this.prisma.resident.findFirst({
      where: { AND: [{ id: residentId }, residentScope(actor)] },
      select: { id: true },
    });
    if (!resident) throw new NotFoundException('Resident not found.');
    const rows = await this.prisma.admissionApplication.findMany({
      where: { residentId },
      include,
      orderBy: { createdAt: 'desc' },
    });
    const row = rows.find((item) => item.registration !== null);
    return row ? this.view(actor, row) : null;
  }

  async saveStep(
    actor: Principal,
    id: string,
    step: RegistrationStepKey,
    input: SaveRegistrationStepInput,
    meta: RequestMeta,
  ) {
    const row = await this.find(actor, id);
    if (!editableSteps(actor, row.status, !!row.residentId).includes(step)) {
      throw rule('STEP_LOCKED', 'This step cannot be changed by you at this stage.');
    }
    const parsed = registrationStepSchemas[step].safeParse(input.data);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Check the highlighted fields.',
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }
    const data = parsed.data;
    await this.assertReferences(row, step, data);

    const columns: Record<string, unknown> = {};
    const rest: Record<string, unknown> = { ...data };
    for (const name of COLUMNS[step] ?? []) {
      const value = (data[name] as string | undefined) || null;
      delete rest[name];
      if ((name === 'firstName' || name === 'lastName') && !value) {
        throw invalid(name, 'Required');
      }
      if (name === 'gender') columns[name] = value ?? 'UNDISCLOSED';
      else if (name === 'dateOfBirth' || name === 'requestedStartOn') {
        columns[name] = value && toDate(value);
      } else columns[name] = value;
    }
    const stored = storedOf(row);
    const steps = { ...stored.steps, [step]: rest } as RegistrationData;
    if (step === 'family') {
      const contact = contactsOf(steps).find((item) => item.phone || item.email);
      columns.contactName = contact?.name ?? null;
      columns.contactRelationship = contact?.relationship ?? null;
      columns.contactPhone = contact?.phone ?? null;
      columns.contactEmail = contact?.email ?? null;
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.admissionApplication.updateMany({
        where: { id, version: input.version, status: row.status },
        data: {
          ...columns,
          registration: { ...stored, steps } as unknown as Prisma.InputJsonValue,
          version: { increment: 1 },
        },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      if (row.residentId) {
        const fresh = await tx.admissionApplication.findUniqueOrThrow({ where: { id } });
        await syncResident(tx, step, row, fresh);
      }
      await this.record(actor, 'registration.step_saved', row, meta, tx, { step });
      return { version: input.version + 1 };
    });
  }

  async options(actor: Principal, id: string): Promise<RegistrationOptions> {
    const row = await this.find(actor, id);
    const today = toDate(todayIn(row.facility.timezone));
    const [beds, staff] = await Promise.all([
      this.prisma.bed.findMany({
        where: {
          archivedAt: null,
          condition: 'IN_SERVICE',
          room: {
            facilityId: row.facilityId,
            inService: true,
            OR: [{ branchId: null }, { branchId: row.branchId }],
          },
          allocations: { none: { endsOn: null } },
          reservations: {
            none: {
              status: 'ACTIVE',
              endsOn: { gte: today },
              ...(row.residentId ? { residentId: { not: row.residentId } } : {}),
            },
          },
        },
        include: { room: { include: { roomType: true, floor: true } } },
        orderBy: [{ room: { number: 'asc' } }, { label: 'asc' }],
        take: 500,
      }),
      this.prisma.userRole.findMany({
        where: carerFilter(row, [...new Set(Object.values(CARE_ROLE_HOLDERS))]),
        include: { user: { select: { id: true, firstName: true, lastName: true } } },
        orderBy: [{ user: { lastName: 'asc' } }, { user: { firstName: 'asc' } }],
      }),
    ]);
    return {
      beds: beds.map((bed) => {
        const { room } = bed;
        const rate =
          seesMoney(actor) && room.roomType?.monthlyRate
            ? `${room.roomType.currency ?? ''} ${room.roomType.monthlyRate} per month`.trim()
            : null;
        return {
          id: bed.id,
          label: [
            `Room ${room.number}, bed ${bed.label}`,
            room.floor.name,
            room.roomType?.name,
            room.features.map((item) => item.toLowerCase().replaceAll('_', ' ')).join(', '),
            room.cleaningStatus !== 'CLEAN' && 'needs cleaning',
            rate,
          ]
            .filter(Boolean)
            .join(' · '),
        };
      }),
      staff: Object.entries(CARE_ROLE_HOLDERS).flatMap(([careRole, role]) =>
        staff
          .filter((item) => item.roleKey === role)
          .map(({ user }) => ({
            userId: user.id,
            name: `${user.firstName} ${user.lastName}`,
            careRole,
          })),
      ),
    };
  }

  async duplicates(actor: Principal, id: string, meta: RequestMeta): Promise<DuplicateMatch[]> {
    const row = await this.find(actor, id);
    const matches = await findDuplicates(this.prisma, row);
    await this.record(actor, 'registration.duplicates_checked', row, meta, undefined, {
      matches: matches.length,
    });
    const { facilityId: ownFacility, branchId: ownBranch } = actor.scope;
    return matches.map(({ facilityId, branchId, ...match }) => {
      const mine =
        (!ownFacility || ownFacility === facilityId) && (!ownBranch || ownBranch === branchId);
      return mine ? match : { ...match, name: null, dateOfBirth: null };
    });
  }

  async reviewDuplicates(
    actor: Principal,
    id: string,
    input: DuplicateReviewInput,
    meta: RequestMeta,
  ) {
    const row = await this.find(actor, id);
    const matches = await findDuplicates(this.prisma, row);
    const name = await namesOf(this.prisma, [actor.userId]);
    const duplicateReview = {
      note: input.note,
      by: name(actor.userId),
      at: new Date().toISOString(),
      references: matches.map((match) => match.reference),
    };
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.admissionApplication.updateMany({
        where: { id, version: input.version, status: 'DRAFT' },
        data: {
          registration: {
            ...storedOf(row),
            duplicateReview,
          } as unknown as Prisma.InputJsonValue,
          version: { increment: 1 },
        },
      });
      if (updated.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'registration.duplicates_reviewed', row, meta, tx, {
        matches: matches.length,
      });
    });
  }

  async export(actor: Principal, id: string, meta: RequestMeta) {
    const row = await this.find(actor, id);
    const organization = await this.prisma.organization.findUniqueOrThrow({
      where: { id: row.organizationId },
      select: { name: true },
    });
    const data = await renderRegistration({
      registration: await this.view(actor, row),
      organization: organization.name,
      preparedBy: (await namesOf(this.prisma, [actor.userId]))(actor.userId),
      preparedAt: new Date(),
      timezone: row.facility.timezone,
    });
    await this.record(actor, 'registration.exported', row, meta);
    return { data, fileName: `${row.reference}-registration.pdf` };
  }

  // Internals

  private async view(actor: Principal, row: Row): Promise<RegistrationDetail> {
    const visible = visibleSteps(actor);
    const all = dataOf(row);
    const data = Object.fromEntries(visible.map((key) => [key, all[key] ?? {}]));
    const [allDocuments, decisions, resident] = await Promise.all([
      this.prisma.residentDocument.findMany({
        where: {
          applicationId: row.id,
          category: { in: applicationCategories(actor, row.status) },
        },
        include: { replacedBy: { select: { id: true } } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.admissionEvent.findMany({
        where: { applicationId: row.id, status: { in: ['APPROVED', 'ADMITTED'] } },
      }),
      row.residentId
        ? this.prisma.resident.findUnique({
            where: { id: row.residentId },
            select: { id: true, reference: true, status: true, admittedOn: true },
          })
        : null,
    ]);
    // Only current files are offered; an answer that names an earlier one still reads by name.
    const documents = allDocuments.filter((item) => !item.archivedAt && !item.replacedBy);
    const approval = decisions.find((item) => item.status === 'APPROVED');
    const team = (data.care?.team as RegistrationEntry[] | undefined) ?? [];
    const userIds = [
      row.createdById,
      ...decisions.map((item) => item.actorId),
      ...team.map((item) => String(item.userId ?? '')).filter(Boolean),
    ];
    const name = await namesOf(this.prisma, userIds);
    const bedId = data.accommodation?.bedId as string | undefined;
    const bed = bedId
      ? await this.prisma.bed.findFirst({
          where: { id: bedId, room: { facilityId: row.facilityId } },
          include: { room: true },
        })
      : null;
    const names: Record<string, string> = {
      ...Object.fromEntries(userIds.map((userId) => [userId, name(userId)])),
      ...Object.fromEntries(
        allDocuments.map((item) => [
          item.id,
          item.archivedAt
            ? `${item.title} (archived)`
            : item.replacedBy
              ? `${item.title} (replaced)`
              : item.title,
        ]),
      ),
      ...(bed ? { [bed.id]: `Room ${bed.room.number}, bed ${bed.label}` } : {}),
    };
    const shown = (item: { step: RegistrationStepKey }) => visible.includes(item.step);
    const review = storedOf(row).duplicateReview;
    return {
      id: row.id,
      reference: row.reference,
      status: row.status,
      version: row.version,
      facility: ref(row.facility)!,
      branch: ref(row.branch),
      resident: resident && {
        id: resident.id,
        reference: resident.reference,
        status: resident.status,
      },
      data: data as RegistrationValues,
      visible,
      editable: editableSteps(actor, row.status, !!row.residentId),
      gaps: registrationGaps(all).filter(shown),
      warnings: registrationWarnings(all).filter(shown),
      documents: documents.map(({ id, title, fileName, category }) => ({
        id,
        title,
        fileName,
        category,
      })),
      names,
      duplicateReview: review ? { note: review.note, by: review.by, at: review.at } : null,
      createdBy: name(row.createdById),
      approvedBy: approval ? name(approval.actorId) : null,
      confirmation: confirmationOf(decisions, resident?.admittedOn, name),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /** Beds, staff and documents named by a step must belong where this registration is. */
  private async assertReferences(
    row: Row,
    step: RegistrationStepKey,
    data: Record<string, unknown>,
  ) {
    for (const { fields, list } of registrationStep(step).sections) {
      const entries = list ? ((data[list.name] as RegistrationEntry[] | undefined) ?? []) : [];
      const checks = [
        ...(fields ?? []).map((field) => ({ field, values: data, path: field.name })),
        ...entries.flatMap((values, index) =>
          list!.fields.map((field) => ({
            field,
            values: values as Record<string, unknown>,
            path: `${list!.name}.${index}.${field.name}`,
          })),
        ),
      ];
      for (const { field, values, path } of checks) {
        const value = values[field.name];
        if (typeof value !== 'string' || !value) continue;
        if (field.type === 'document') {
          const found = await this.prisma.residentDocument.count({
            where: { id: value, applicationId: row.id },
          });
          if (!found) throw invalid(path, 'Choose a document of this registration.');
        }
        if (field.type === 'bed') {
          const found = await this.prisma.bed.count({
            where: {
              id: value,
              archivedAt: null,
              room: {
                facilityId: row.facilityId,
                OR: [{ branchId: null }, { branchId: row.branchId }],
              },
            },
          });
          if (!found) throw invalid(path, 'Choose a bed at this location.');
        }
        if (field.type === 'staff') {
          const careRole = values.careRole as keyof typeof CARE_ROLE_HOLDERS | undefined;
          const found = careRole
            ? await this.prisma.userRole.count({
                where: { ...carerFilter(row, [CARE_ROLE_HOLDERS[careRole]]), userId: value },
              })
            : 0;
          if (!found) throw invalid(path, 'That person does not hold the matching role here.');
        }
      }
    }
  }

  /** Applications within the caller's place. */
  private async find(actor: Principal, id: string): Promise<Row> {
    const row = await this.prisma.admissionApplication.findFirst({
      where: { AND: [{ id }, placeFilter(actor)] },
      include,
    });
    if (!row) throw new NotFoundException('Registration not found.');
    return row;
  }

  private record(
    actor: Principal,
    action: string,
    row: ApplicationRecord,
    meta: RequestMeta,
    tx?: Prisma.TransactionClient,
    metadata?: Record<string, string | number>,
  ) {
    return this.audit.record(
      {
        category: 'ADMISSION',
        action,
        resourceType: 'application',
        resourceId: row.id,
        organizationId: row.organizationId,
        facilityId: row.facilityId,
        ...this.audit.actor(actor),
        // References, step names and counts only: nothing about the person.
        metadata: { reference: row.reference, ...metadata },
      },
      meta,
      tx,
    );
  }
}
