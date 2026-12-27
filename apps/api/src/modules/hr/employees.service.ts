/** Employee records, contracts, onboarding and offboarding. */
import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isRole, ROLE_DETAILS } from '@carenest/permissions';
import type { EmployeeDetail, EmployeeSummary, HrOptions } from '@carenest/types';
import type {
  ChecklistItemInput,
  ChecklistToggleInput,
  CompleteOffboardingInput,
  ContractInput,
  CreateEmployeeInput,
  EmployeeQuery,
  EmploymentStatusInput,
  ProbationInput,
  StartOffboardingInput,
  UpdateEmployeeInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { EmploymentEventKind, EmploymentStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import { inspectFile } from '../documents/files.js';
import { rule } from '../care/common.js';
import { nowIn } from '../care/schedule.js';
import { fromDate, namesOf, nextReference, toDate } from '../residents/records.js';
import { releaseStaff } from '../scheduling/release.js';
import { UsersService } from '../users/users.service.js';
import { HrAccess, invalid, person } from './common.js';

const include = {
  user: { select: { ...person.select, email: true } },
  facility: { select: { id: true, name: true, timezone: true } },
  branch: { select: { id: true, name: true } },
  department: { select: { id: true, name: true } },
} as const;
type Row = Prisma.EmployeeGetPayload<{ include: typeof include }>;

const ONBOARDING = [
  'Contract signed and filed',
  'Identity verified',
  'Account and role confirmed',
  'Induction completed',
];
const OFFBOARDING = [
  'Equipment and access cards returned',
  'Work handed over',
  'Final pay reviewed',
];

const summaryOf = (row: Row): EmployeeSummary => ({
  id: row.id,
  number: row.number,
  user: { id: row.user.id, name: `${row.user.firstName} ${row.user.lastName}` },
  email: row.user.email,
  jobTitle: row.jobTitle,
  category: row.category,
  status: row.status,
  facility: { id: row.facility.id, name: row.facility.name },
  branch: row.branch,
  department: row.department,
});

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: HrAccess,
    private readonly users: UsersService,
    private readonly storage: StorageService,
  ) {}

  async options(actor: Principal): Promise<HrOptions> {
    const organizationId = this.access.organization(actor);
    const { facilityId } = actor.scope;
    const facilities = await this.prisma.facility.findMany({
      where: { organizationId, status: 'ACTIVE', ...(facilityId ? { id: facilityId } : {}) },
      select: {
        id: true,
        name: true,
        branches: {
          where: { status: 'ACTIVE' },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });
    const departments = await this.prisma.department.findMany({
      where: { organizationId, status: 'ACTIVE' },
      select: { id: true, name: true, facilityId: true },
      orderBy: { name: 'asc' },
    });
    const accounts = await this.prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        employee: null,
        assignments: { some: { organizationId, roleKey: { not: 'GUEST' } } },
      },
      select: { ...person.select, email: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 500,
    });
    return {
      facilities: facilities.map((facility) => ({
        ...facility,
        departments: departments
          .filter((d) => d.facilityId === facility.id)
          .map(({ id, name }) => ({ id, name })),
      })),
      accounts: accounts.map((a) => ({
        id: a.id,
        name: `${a.firstName} ${a.lastName}`,
        email: a.email,
      })),
    };
  }

  async list(actor: Principal, query: EmployeeQuery) {
    const where: Prisma.EmployeeWhereInput = {
      AND: [
        this.access.scope(actor),
        { status: query.status, category: query.category, facilityId: query.facilityId },
        query.search
          ? {
              OR: [
                { number: contains(query.search) },
                { jobTitle: contains(query.search) },
                { user: { firstName: contains(query.search) } },
                { user: { lastName: contains(query.search) } },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.employee.findMany({
        where,
        include,
        orderBy: [{ number: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.employee.count({ where }),
    ]);
    return new Page(rows.map(summaryOf), total, query);
  }

  async detail(actor: Principal, id: string): Promise<EmployeeDetail> {
    const row = await this.find(actor, id);
    const assignments = await this.prisma.userRole.findMany({
      where: { userId: row.userId, organizationId: row.organizationId },
      select: { roleKey: true },
    });
    let confidential: EmployeeDetail['private'] = null;
    // Contracts and personal details are for those who keep the employment record.
    if (actor.permissions.has('staff.manage')) {
      const contracts = await this.prisma.employmentContract.findMany({
        where: { employeeId: id },
        orderBy: [{ startsOn: 'desc' }, { createdAt: 'desc' }],
      });
      const checklist = await this.prisma.employeeChecklistItem.findMany({
        where: { employeeId: id },
        orderBy: [{ phase: 'asc' }, { position: 'asc' }],
      });
      const history = await this.prisma.employmentEvent.findMany({
        where: { employeeId: id },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      });
      const names = await namesOf(this.prisma, [
        ...history.map((h) => h.recordedById),
        ...contracts.map((c) => c.recordedById),
        ...checklist.flatMap((c) => (c.doneById ? [c.doneById] : [])),
      ]);
      confidential = {
        probationEndsOn: row.probationEndsOn ? fromDate(row.probationEndsOn) : null,
        probationConfirmedOn: row.probationConfirmedOn ? fromDate(row.probationConfirmedOn) : null,
        history: history.map((h) => ({
          id: h.id,
          kind: h.kind,
          effectiveOn: fromDate(h.effectiveOn),
          detail: h.detail,
          recordedBy: names(h.recordedById),
        })),
        nationalId: row.nationalId,
        phone: row.phone,
        address: row.address,
        separationType: row.separationType,
        emergencyContactName: row.emergencyContactName,
        emergencyContactPhone: row.emergencyContactPhone,
        endReason: row.endReason,
        contracts: contracts.map((c) => ({
          id: c.id,
          category: c.category,
          startsOn: fromDate(c.startsOn),
          endsOn: c.endsOn ? fromDate(c.endsOn) : null,
          hoursPerWeek: c.hoursPerWeek === null ? null : Number(c.hoursPerWeek),
          reference: c.reference,
          notes: c.notes,
          recordedBy: names(c.recordedById),
        })),
        checklist: checklist.map((c) => ({
          id: c.id,
          phase: c.phase,
          label: c.label,
          done: c.doneAt ? { by: names(c.doneById!), at: c.doneAt.toISOString() } : null,
        })),
      };
    }
    return {
      ...summaryOf(row),
      hasPhoto: !!row.photoKey,
      photoVersion: row.photoKey?.split('/').pop() ?? null,
      startedOn: fromDate(row.startedOn),
      endedOn: row.endedOn ? fromDate(row.endedOn) : null,
      roles: [
        ...new Set(
          assignments.map((a) => (isRole(a.roleKey) ? ROLE_DETAILS[a.roleKey].label : a.roleKey)),
        ),
      ],
      private: confidential,
      version: row.version,
    };
  }

  async create(actor: Principal, input: CreateEmployeeInput, meta: RequestMeta) {
    const organizationId = this.access.organization(actor);
    const account = await this.prisma.user.findFirst({
      where: { id: input.userId, assignments: { some: { organizationId } } },
    });
    if (!account) throw invalid('userId', 'Choose an account of this organization.');
    return this.prisma.$transaction(async (tx) => {
      await this.assertPlace(tx, actor, input);
      if (await tx.employee.count({ where: { userId: input.userId } })) {
        throw rule('ALREADY_EMPLOYED', 'That account already has an employee record.');
      }
      const number = await nextReference(tx, organizationId, 'EMP');
      const { startedOn, probationEndsOn, ...fields } = input;
      if (probationEndsOn && probationEndsOn < startedOn) {
        throw invalid('probationEndsOn', 'This is before the employment started.');
      }
      const row = await tx.employee.create({
        data: {
          ...fields,
          organizationId,
          number,
          startedOn: toDate(startedOn),
          probationEndsOn: probationEndsOn ? toDate(probationEndsOn) : null,
          history: {
            create: {
              kind: 'HIRED',
              effectiveOn: toDate(startedOn),
              detail: `Hired as ${fields.jobTitle}`,
              recordedById: actor.userId,
            },
          },
          checklist: {
            create: ONBOARDING.map((label, position) => ({
              label,
              position,
              phase: 'ONBOARDING',
            })),
          },
        },
      });
      await this.access.record(actor, 'employee.created', 'employee', row.id, row, meta, tx);
      return { id: row.id };
    });
  }

  async update(
    actor: Principal,
    id: string,
    { version, startedOn, probationEndsOn, ...fields }: UpdateEmployeeInput,
    meta: RequestMeta,
  ) {
    const row = await this.editable(actor, id);
    if (probationEndsOn && probationEndsOn < startedOn) {
      throw invalid('probationEndsOn', 'This is before the employment started.');
    }
    await this.prisma.$transaction(async (tx) => {
      await this.assertPlace(tx, actor, fields);
      // Once confirmed, the probation record is history.
      const probation =
        probationEndsOn === undefined || row.probationConfirmedOn
          ? {}
          : { probationEndsOn: probationEndsOn ? toDate(probationEndsOn) : null };
      await this.bump(tx, id, version, {
        ...fields,
        ...probation,
        startedOn: toDate(startedOn),
      });
      const after = await tx.employee.findUniqueOrThrow({ where: { id }, include });
      const place = (e: Row) =>
        [e.facility.name, e.branch?.name, e.department?.name].filter(Boolean).join(', ');
      if (place(row) !== place(after)) {
        await this.note(tx, actor, row, 'TRANSFER', `Moved from ${place(row)} to ${place(after)}`);
      }
      if (row.jobTitle !== after.jobTitle) {
        const detail = `Job title changed from ${row.jobTitle} to ${after.jobTitle}`;
        await this.note(tx, actor, row, 'ROLE_CHANGE', detail);
      }
      if (row.category !== after.category) {
        const words = (value: string) => value.toLowerCase().replace('_', ' ');
        const detail = `Employment changed from ${words(row.category)} to ${words(after.category)}`;
        await this.note(tx, actor, row, 'ROLE_CHANGE', detail);
      }
      await this.access.record(actor, 'employee.updated', 'employee', id, row, meta, tx);
    });
    return this.detail(actor, id);
  }

  async setStatus(actor: Principal, id: string, input: EmploymentStatusInput, meta: RequestMeta) {
    const row = await this.editable(actor, id);
    const allowed: EmploymentStatus[] =
      input.status === 'ACTIVE' ? ['ONBOARDING', 'SUSPENDED'] : ['ACTIVE'];
    if (!allowed.includes(row.status)) {
      throw rule('EMPLOYMENT_STATE', 'That change does not apply to the current status.');
    }
    await this.prisma.$transaction(async (tx) => {
      if (
        row.status === 'ONBOARDING' &&
        (await tx.employeeChecklistItem.count({
          where: { employeeId: id, phase: 'ONBOARDING', doneAt: null },
        }))
      ) {
        throw rule('ONBOARDING_OPEN', 'Complete every onboarding item first.');
      }
      await this.bump(tx, id, input.version, { status: input.status });
      const detail = `${input.status === 'ACTIVE' ? 'Made active' : 'Suspended'}: ${input.reason}`;
      await this.note(tx, actor, row, 'STATUS_CHANGE', detail);
      await this.access.record(
        actor,
        `employee.${input.status.toLowerCase()}`,
        'employee',
        id,
        row,
        meta,
        tx,
      );
    });
    return this.detail(actor, id);
  }

  /** Sets the leaving date and releases work rostered after it. */
  async startOffboarding(
    actor: Principal,
    id: string,
    input: StartOffboardingInput,
    meta: RequestMeta,
  ) {
    const row = await this.editable(actor, id);
    if (row.status === 'OFFBOARDING') {
      throw rule('EMPLOYMENT_STATE', 'Offboarding has already started.');
    }
    if (input.endedOn < fromDate(row.startedOn)) {
      throw invalid('endedOn', 'This is before the employment started.');
    }
    await this.prisma.$transaction(async (tx) => {
      await this.bump(tx, id, input.version, {
        status: 'OFFBOARDING',
        endedOn: toDate(input.endedOn),
        endReason: input.reason,
        separationType: input.separationType,
      });
      await tx.employeeChecklistItem.createMany({
        data: OFFBOARDING.map((label, position) => ({
          employeeId: id,
          label,
          position,
          phase: 'OFFBOARDING' as const,
        })),
      });
      const how = input.separationType.toLowerCase().replace(/_/g, ' ');
      const leaving = `Offboarding started, leaving on ${input.endedOn}${
        input.separationType === 'OTHER' ? '' : ` (${how})`
      }`;
      await this.note(tx, actor, row, 'STATUS_CHANGE', leaving);
      await releaseStaff(tx, {
        employeeId: id,
        userId: row.userId,
        lastDay: input.endedOn,
        actorId: actor.userId,
      });
      await this.access.record(actor, 'employee.offboarding', 'employee', id, row, meta, tx);
    });
    return this.detail(actor, id);
  }

  /** Ends the employment and suspends the account, which ends its sessions. */
  async completeOffboarding(
    actor: Principal,
    id: string,
    { version }: CompleteOffboardingInput,
    meta: RequestMeta,
  ) {
    const row = await this.editable(actor, id, true);
    if (row.status !== 'OFFBOARDING') {
      throw rule('EMPLOYMENT_STATE', 'Start offboarding first.');
    }
    if (row.version !== version) throw new ConflictException(versionConflict());
    if (fromDate(row.endedOn!) > nowIn(row.facility.timezone).date) {
      throw rule('NOT_LEFT_YET', 'The leaving date has not arrived.');
    }
    const open = await this.prisma.employeeChecklistItem.count({
      where: { employeeId: id, phase: 'OFFBOARDING', doneAt: null },
    });
    if (open) throw rule('OFFBOARDING_OPEN', 'Complete every offboarding item first.');
    const account = await this.prisma.user.findUniqueOrThrow({ where: { id: row.userId } });
    // Account rules still apply: the caller must have authority over this account.
    if (account.status !== 'SUSPENDED') {
      await this.users.setStatus(actor, row.userId, 'SUSPENDED', meta);
    }
    await this.prisma.$transaction(async (tx) => {
      await this.bump(tx, id, version, { status: 'OFFBOARDED' });
      await this.note(tx, actor, row, 'STATUS_CHANGE', 'Employment ended');
      await this.access.record(actor, 'employee.offboarded', 'employee', id, row, meta, tx);
    });
    return this.detail(actor, id);
  }

  /** Confirms a probation period, or moves its end. Ending it otherwise is offboarding. */
  async decideProbation(actor: Principal, id: string, input: ProbationInput, meta: RequestMeta) {
    const row = await this.editable(actor, id);
    if (!row.probationEndsOn || row.probationConfirmedOn) {
      throw rule('NO_PROBATION', 'This person has no probation period awaiting a decision.');
    }
    const today = nowIn(row.facility.timezone).date;
    const confirmed = input.outcome === 'CONFIRMED';
    if (!confirmed && input.endsOn! <= fromDate(row.probationEndsOn)) {
      throw invalid('endsOn', 'The new end date must be later than the current one.');
    }
    await this.prisma.$transaction(async (tx) => {
      await this.bump(
        tx,
        id,
        input.version,
        confirmed
          ? { probationConfirmedOn: toDate(today) }
          : { probationEndsOn: toDate(input.endsOn!) },
      );
      await this.note(
        tx,
        actor,
        row,
        confirmed ? 'PROBATION_CONFIRMED' : 'PROBATION_EXTENDED',
        confirmed ? input.note : `Until ${input.endsOn}: ${input.note}`,
      );
      const action = confirmed ? 'employee.probation_confirmed' : 'employee.probation_extended';
      await this.access.record(actor, action, 'employee', id, row, meta, tx);
    });
    return this.detail(actor, id);
  }

  private note(
    tx: Prisma.TransactionClient,
    actor: Principal,
    row: { id: string; facility: { timezone: string } },
    kind: EmploymentEventKind,
    detail: string,
  ) {
    return tx.employmentEvent.create({
      data: {
        employeeId: row.id,
        kind,
        effectiveOn: toDate(nowIn(row.facility.timezone).date),
        detail: detail.slice(0, 500),
        recordedById: actor.userId,
      },
    });
  }

  async addChecklistItem(
    actor: Principal,
    id: string,
    input: ChecklistItemInput,
    meta: RequestMeta,
  ) {
    const row = await this.editable(actor, id, true);
    if (row.status !== 'ONBOARDING' && row.status !== 'OFFBOARDING') {
      throw rule('EMPLOYMENT_STATE', 'There is no checklist open for this employee.');
    }
    await this.prisma.$transaction(async (tx) => {
      const position = await tx.employeeChecklistItem.count({
        where: { employeeId: id, phase: row.status as 'ONBOARDING' | 'OFFBOARDING' },
      });
      await tx.employeeChecklistItem.create({
        data: {
          employeeId: id,
          label: input.label,
          position,
          phase: row.status as 'ONBOARDING' | 'OFFBOARDING',
        },
      });
      await this.access.record(actor, 'employee.checklist_added', 'employee', id, row, meta, tx);
    });
    return this.detail(actor, id);
  }

  async toggleChecklistItem(
    actor: Principal,
    itemId: string,
    { done }: ChecklistToggleInput,
    meta: RequestMeta,
  ) {
    const item = await this.prisma.employeeChecklistItem.findFirst({
      where: { id: itemId, employee: this.access.scope(actor) },
    });
    if (!item) throw invalid('id', 'Checklist item not found.');
    const row = await this.editable(actor, item.employeeId, true);
    // A finished phase is history.
    if (row.status !== item.phase) {
      throw rule('EMPLOYMENT_STATE', 'That checklist is closed.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.employeeChecklistItem.update({
        where: { id: itemId },
        data: done
          ? { doneAt: new Date(), doneById: actor.userId }
          : { doneAt: null, doneById: null },
      });
      await this.access.record(
        actor,
        'employee.checklist_updated',
        'employee',
        row.id,
        row,
        meta,
        tx,
      );
    });
    return this.detail(actor, row.id);
  }

  async addContract(actor: Principal, id: string, input: ContractInput, meta: RequestMeta) {
    const row = await this.editable(actor, id);
    await this.prisma.$transaction(async (tx) => {
      const { startsOn, endsOn, ...fields } = input;
      await tx.employmentContract.create({
        data: {
          ...fields,
          employeeId: id,
          startsOn: toDate(startsOn),
          endsOn: endsOn ? toDate(endsOn) : null,
          recordedById: actor.userId,
        },
      });
      await this.access.record(actor, 'employee.contract_added', 'employee', id, row, meta, tx);
    });
    return this.detail(actor, id);
  }

  async setPhoto(
    actor: Principal,
    id: string,
    file: { originalname: string; buffer: Buffer },
    meta: RequestMeta,
  ) {
    const row = await this.editable(actor, id);
    const { mimeType } = inspectFile(file.buffer, file.originalname);
    await this.storage.assertClean(file.buffer);
    if (!mimeType.startsWith('image/')) throw invalid('file', 'Choose a PNG or JPEG picture.');
    const key = `staff-photos/${row.organizationId}/${randomUUID()}`;
    await this.storage.put(key, file.buffer, mimeType).catch(() => {
      throw new ServiceUnavailableException('Files cannot be stored right now.');
    });
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.employee.update({ where: { id }, data: { photoKey: key, photoType: mimeType } });
        await this.access.record(actor, 'employee.photo_set', 'employee', id, row, meta, tx);
      });
    } catch (error) {
      await this.storage.remove(key).catch(() => undefined);
      throw error;
    }
    if (row.photoKey) await this.storage.remove(row.photoKey).catch(() => undefined);
    return { id };
  }

  async removePhoto(actor: Principal, id: string, meta: RequestMeta) {
    const row = await this.editable(actor, id);
    if (!row.photoKey) return { id };
    await this.prisma.$transaction(async (tx) => {
      await tx.employee.update({ where: { id }, data: { photoKey: null, photoType: null } });
      await this.access.record(actor, 'employee.photo_removed', 'employee', id, row, meta, tx);
    });
    await this.storage.remove(row.photoKey).catch(() => undefined);
    return { id };
  }

  async photo(actor: Principal, id: string) {
    const row = await this.find(actor, id);
    if (!row.photoKey || !row.photoType) throw new NotFoundException('No photograph.');
    return { stream: await this.storage.get(row.photoKey), mimeType: row.photoType };
  }

  private async find(actor: Principal, id: string) {
    await this.access.employee(actor, id);
    return this.prisma.employee.findUniqueOrThrow({ where: { id }, include });
  }

  /** Someone else's record, still employed. Checklists stay editable during offboarding. */
  private async editable(actor: Principal, id: string, offboarding = false) {
    const row = await this.find(actor, id);
    this.access.assertNotSelf(actor, row);
    if (row.status === 'OFFBOARDED') {
      throw rule('EMPLOYMENT_ENDED', 'This employment has ended, so the record is read-only.');
    }
    if (!offboarding && row.status === 'OFFBOARDING') return row;
    return row;
  }

  private async assertPlace(
    tx: Prisma.TransactionClient,
    actor: Principal,
    input: { facilityId: string; branchId?: string | null; departmentId?: string | null },
  ) {
    const organizationId = this.access.organization(actor);
    const own = actor.scope.facilityId;
    const facility = await tx.facility.count({
      where: { id: input.facilityId, organizationId },
    });
    if (!facility || (own && own !== input.facilityId)) {
      throw invalid('facilityId', 'Choose a facility you work in.');
    }
    if (
      input.branchId &&
      !(await tx.branch.count({ where: { id: input.branchId, facilityId: input.facilityId } }))
    ) {
      throw invalid('branchId', 'That branch is not at this facility.');
    }
    if (
      input.departmentId &&
      !(await tx.department.count({
        where: { id: input.departmentId, facilityId: input.facilityId },
      }))
    ) {
      throw invalid('departmentId', 'That department is not at this facility.');
    }
  }

  private async bump(
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
    data: Prisma.EmployeeUncheckedUpdateManyInput,
  ) {
    const updated = await tx.employee.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
    });
    if (!updated.count) throw new ConflictException(versionConflict());
  }
}
