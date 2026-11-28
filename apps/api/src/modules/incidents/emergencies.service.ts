/**
 * Internal emergency alerts: raised, acknowledged and followed inside CareNest by signed-in staff.
 * This is not a dispatch system. Nothing here contacts an ambulance or any outside service.
 */
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  EmergencyDetail,
  EmergencyInstructionEntry,
  EmergencyOptions,
  EmergencySummary,
} from '@carenest/types';
import type {
  AssignResponderInput,
  EmergencyInstructionInput,
  EmergencyNoteInput,
  EmergencyQuery,
  EmergencyReviewInput,
  EmergencyStatusInput,
  EscalateEmergencyInput,
  RaiseEmergencyInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { EmergencyEventKind, EmergencyStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { CareAccess, named, residentName, rule } from '../care/common.js';
import { placeFilter, residentScope, resolvePlace } from '../residents/access.js';
import { namesOf } from '../residents/records.js';
import { StaffDirectory } from './staff.js';

const OPEN: EmergencyStatus[] = ['ACTIVE', 'ACKNOWLEDGED', 'RESPONDING'];

const include = {
  resident: named,
  facility: { select: { id: true, name: true } },
  branch: { select: { id: true, name: true } },
  responders: true,
} as const;
type Row = Prisma.EmergencyAlertGetPayload<{ include: typeof include }>;

const invalid = (path: string, message: string) =>
  new BadRequestException({ code: 'VALIDATION_FAILED', message, details: [{ path, message }] });

@Injectable()
export class EmergenciesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
    private readonly staff: StaffDirectory,
  ) {}

  private seesResidents(actor: Principal) {
    return (
      actor.permissions.has('residents.read') || actor.permissions.has('residents.read_directory')
    );
  }

  /**
   * Responders see every alert for their place, including facility-wide alerts when they work in
   * one branch. Others see only what they raised or were asked to attend.
   */
  private scope(actor: Principal): Prisma.EmergencyAlertWhereInput {
    const { organizationId, facilityId, branchId } = actor.scope;
    if (!organizationId) return { id: { in: [] } };
    const own: Prisma.EmergencyAlertWhereInput[] = [
      { raisedById: actor.userId },
      { responders: { some: { userId: actor.userId } } },
    ];
    const place: Prisma.EmergencyAlertWhereInput = {
      ...(facilityId ? { facilityId } : {}),
      ...(branchId ? { OR: [{ branchId }, { branchId: null }] } : {}),
    };
    return {
      organizationId,
      AND: [{ OR: [...(actor.permissions.has('emergencies.respond') ? [place] : []), ...own] }],
    };
  }

  /** Where an alert can be raised, and the people it can concern or be assigned to. */
  async options(actor: Principal): Promise<EmergencyOptions> {
    const { organizationId, facilityId, branchId } = actor.scope;
    if (!organizationId) return { facilities: [], residents: [], staff: [] };
    const facilities = await this.prisma.facility.findMany({
      where: { organizationId, status: 'ACTIVE', ...(facilityId ? { id: facilityId } : {}) },
      select: {
        id: true,
        name: true,
        branches: {
          where: { status: 'ACTIVE', ...(branchId ? { id: branchId } : {}) },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });
    const residents = this.seesResidents(actor)
      ? await this.prisma.resident.findMany({
          where: {
            AND: [
              residentScope(actor),
              { status: { in: ['ACTIVE', 'TEMPORARILY_ABSENT', 'HOSPITALIZED'] } },
            ],
          },
          select: { ...named.select, facilityId: true, branchId: true },
          orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
          take: 1000,
        })
      : [];
    const staff = actor.permissions.has('emergencies.manage')
      ? await this.prisma.user.findMany({
          where: this.staff.where(organizationId, facilityId ?? null, 'emergencies.respond'),
          select: {
            ...named.select,
            assignments: { where: { organizationId }, select: { facilityId: true } },
          },
          orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
          take: 500,
        })
      : [];
    return {
      facilities,
      residents: residents.map((row) => ({
        ...residentName(row),
        facilityId: row.facilityId,
        branchId: row.branchId,
      })),
      staff: staff.map((row) => ({
        ...residentName(row),
        // Null when the person works across the organization.
        facilityId: row.assignments.some((a) => a.facilityId === null)
          ? null
          : (row.assignments[0]?.facilityId ?? null),
      })),
    };
  }

  async list(actor: Principal, query: EmergencyQuery) {
    const where: Prisma.EmergencyAlertWhereInput = {
      AND: [
        this.scope(actor),
        { status: query.status },
        query.open === 'true' ? { status: { in: OPEN } } : {},
        query.search ? { location: contains(query.search) } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.emergencyAlert.findMany({
        where,
        include,
        orderBy: [{ raisedAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.emergencyAlert.count({ where }),
    ]);
    return new Page(await this.present(actor, rows), total, query);
  }

  /** Open alerts the caller can see, oldest first, for the banner shown on every page. */
  async active(actor: Principal): Promise<EmergencySummary[]> {
    const rows = await this.prisma.emergencyAlert.findMany({
      where: { AND: [this.scope(actor), { status: { in: OPEN } }] },
      include,
      orderBy: { raisedAt: 'asc' },
      take: 20,
    });
    return this.present(actor, rows);
  }

  async detail(actor: Principal, id: string): Promise<EmergencyDetail> {
    const row = await this.find(actor, id);
    const [summary] = await this.present(actor, [row]);
    const events = await this.prisma.emergencyEvent.findMany({
      where: { alertId: id },
      orderBy: { createdAt: 'asc' },
    });
    const incident = row.incidentId
      ? await this.prisma.incident.findUnique({
          where: { id: row.incidentId },
          select: { id: true, reference: true },
        })
      : null;
    const responds = actor.permissions.has('emergencies.respond');
    // Emergency contacts are shown to responders while the alert is open.
    const contacts =
      row.residentId && responds && OPEN.includes(row.status)
        ? await this.prisma.residentContact.findMany({
            where: { residentId: row.residentId, isEmergency: true, removedAt: null },
            select: { name: true, relationship: true, phone: true },
            orderBy: { createdAt: 'asc' },
          })
        : [];
    const instructions = await this.prisma.emergencyInstruction.findUnique({
      where: { facilityId_category: { facilityId: row.facilityId, category: row.category } },
    });
    const names = await namesOf(this.prisma, [
      ...events.map((e) => e.userId),
      ...row.responders.map((r) => r.userId),
      ...(row.reviewedById ? [row.reviewedById] : []),
    ]);
    return {
      ...summary!,
      details: row.details,
      incident,
      outcome: row.outcome,
      review: row.reviewedAt
        ? { by: names(row.reviewedById!), at: row.reviewedAt.toISOString(), text: row.review ?? '' }
        : null,
      responders: row.responders.map((responder) => ({
        user: { id: responder.userId, name: names(responder.userId) },
        assignedAt: responder.assignedAt.toISOString(),
        acknowledgedAt: responder.acknowledgedAt?.toISOString() ?? null,
      })),
      events: events.map((event) => ({
        id: event.id,
        kind: event.kind,
        note: event.note,
        by: names(event.userId),
        at: event.createdAt.toISOString(),
      })),
      contacts,
      instructions: instructions?.instructions ?? null,
      version: row.version,
    };
  }

  async raise(actor: Principal, input: RaiseEmergencyInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const resident = input.residentId
        ? this.seesResidents(actor)
          ? await tx.resident.findFirst({
              where: { AND: [{ id: input.residentId }, residentScope(actor)] },
            })
          : null
        : null;
      if (input.residentId && resident?.facilityId !== input.facilityId) {
        throw invalid('residentId', 'Choose a resident of this facility.');
      }
      const branchId = input.branchId ?? resident?.branchId ?? actor.scope.branchId ?? null;
      const place = await resolvePlace(tx, actor, input.facilityId, branchId);
      if (input.incidentId) {
        const incident = await tx.incident.count({
          where: {
            AND: [{ id: input.incidentId, facilityId: input.facilityId }, placeFilter(actor)],
          },
        });
        if (!incident || !actor.permissions.has('incidents.read')) {
          throw invalid('incidentId', 'Choose an incident of this facility.');
        }
      }
      const row = await tx.emergencyAlert.create({
        data: {
          organizationId: place.organizationId,
          facilityId: place.facilityId,
          branchId: place.branchId,
          residentId: resident?.id ?? null,
          incidentId: input.incidentId ?? null,
          category: input.category,
          location: input.location,
          details: input.details ?? null,
          raisedById: actor.userId,
          events: { create: { kind: 'RAISED', userId: actor.userId } },
        },
      });
      await this.log(actor, 'raised', row, meta, tx);
      return { id: row.id };
    });
  }

  async acknowledge(actor: Principal, id: string, meta: RequestMeta) {
    const row = await this.openAlert(actor, id);
    if (row.raisedById === actor.userId) {
      throw rule('OWN_ALERT', 'A colleague needs to acknowledge an alert you raised.');
    }
    await this.prisma.$transaction(async (tx) => {
      // Serializes acknowledgements, so each person is counted once.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`carenest.emergency.${id}`}))`;
      const mine = await tx.emergencyResponder.findUnique({
        where: { alertId_userId: { alertId: id, userId: actor.userId } },
      });
      if (mine?.acknowledgedAt) return;
      const now = new Date();
      await tx.emergencyResponder.upsert({
        where: { alertId_userId: { alertId: id, userId: actor.userId } },
        create: {
          alertId: id,
          userId: actor.userId,
          assignedById: actor.userId,
          acknowledgedAt: now,
        },
        update: { acknowledgedAt: now },
      });
      await tx.emergencyAlert.updateMany({
        where: { id, status: 'ACTIVE' },
        data: { status: 'ACKNOWLEDGED', acknowledgedAt: now, version: { increment: 1 } },
      });
      await this.event(tx, actor, id, 'ACKNOWLEDGED');
      await this.log(actor, 'acknowledged', row, meta, tx);
    });
    return this.detail(actor, id);
  }

  async setStatus(actor: Principal, id: string, input: EmergencyStatusInput, meta: RequestMeta) {
    const row = await this.openAlert(actor, id);
    const manages = actor.permissions.has('emergencies.manage');
    const attending = row.responders.some(
      (r) => r.userId === actor.userId && r.acknowledgedAt !== null,
    );
    // Whoever raised a mistaken alert may withdraw it.
    const allowed =
      manages || attending || (input.status === 'FALSE_ALARM' && row.raisedById === actor.userId);
    if (!allowed) {
      throw new ForbiddenException({
        code: 'NOT_RESPONDING',
        message: 'Acknowledge the alert before changing its status.',
      });
    }
    if (input.status !== 'FALSE_ALARM' && row.status === 'ACTIVE') {
      throw rule('NOT_ACKNOWLEDGED', 'The alert has not been acknowledged yet.');
    }
    if (input.status === row.status) {
      throw rule('ALERT_STATE', 'The alert already has that status.');
    }
    await this.prisma.$transaction(async (tx) => {
      const closing = input.status !== 'RESPONDING';
      await this.move(tx, id, input.version, {
        status: input.status,
        ...(closing ? { closedAt: new Date(), outcome: input.note } : {}),
      });
      await this.event(tx, actor, id, input.status, input.note ?? null);
      await this.log(actor, input.status.toLowerCase(), row, meta, tx);
    });
    return this.detail(actor, id);
  }

  async escalate(actor: Principal, id: string, input: EscalateEmergencyInput, meta: RequestMeta) {
    const row = await this.openAlert(actor, id);
    if (!actor.permissions.has('emergencies.manage') && row.raisedById !== actor.userId) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Only a supervisor or the person who raised the alert may escalate it.',
      });
    }
    await this.prisma.$transaction(async (tx) => {
      await this.move(tx, id, input.version, { level: { increment: 1 } });
      await this.event(tx, actor, id, 'ESCALATED', input.note);
      await this.log(actor, 'escalated', row, meta, tx);
    });
    return this.detail(actor, id);
  }

  async assign(actor: Principal, id: string, input: AssignResponderInput, meta: RequestMeta) {
    const row = await this.openAlert(actor, id);
    if (!(await this.staff.has(row, input.userId, 'emergencies.respond'))) {
      throw invalid('userId', 'That person cannot respond to alerts here.');
    }
    if (row.responders.some((r) => r.userId === input.userId)) {
      throw rule('ALREADY_ASSIGNED', 'That person is already on the response team.');
    }
    const names = await namesOf(this.prisma, [input.userId]);
    await this.prisma.$transaction(async (tx) => {
      await tx.emergencyResponder.create({
        data: { alertId: id, userId: input.userId, assignedById: actor.userId },
      });
      await this.event(tx, actor, id, 'RESPONDER_ASSIGNED', names(input.userId));
      await this.log(actor, 'responder_assigned', row, meta, tx);
    });
    return this.detail(actor, id);
  }

  async note(actor: Principal, id: string, input: EmergencyNoteInput, meta: RequestMeta) {
    const row = await this.openAlert(actor, id);
    await this.prisma.$transaction(async (tx) => {
      await this.event(tx, actor, id, 'NOTE', input.note);
      await this.log(actor, 'note_added', row, meta, tx);
    });
    return this.detail(actor, id);
  }

  /** Written once, after the alert is closed. */
  async review(actor: Principal, id: string, input: EmergencyReviewInput, meta: RequestMeta) {
    const row = await this.find(actor, id);
    if (OPEN.includes(row.status)) {
      throw rule('ALERT_OPEN', 'Review the alert after it has been closed.');
    }
    if (row.reviewedAt) throw rule('ALREADY_REVIEWED', 'This alert has already been reviewed.');
    await this.prisma.$transaction(async (tx) => {
      await this.move(tx, id, input.version, {
        review: input.review,
        reviewedAt: new Date(),
        reviewedById: actor.userId,
      });
      await this.event(tx, actor, id, 'REVIEWED');
      await this.log(actor, 'reviewed', row, meta, tx);
    });
    return this.detail(actor, id);
  }

  async instructions(actor: Principal): Promise<EmergencyInstructionEntry[]> {
    const { organizationId, facilityId } = actor.scope;
    if (!organizationId) return [];
    const rows = await this.prisma.emergencyInstruction.findMany({
      where: { organizationId, ...(facilityId ? { facilityId } : {}) },
      include: { facility: { select: { id: true, name: true } } },
      orderBy: [{ facilityId: 'asc' }, { category: 'asc' }],
    });
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.updatedById),
    );
    return rows.map((row) => ({
      facility: row.facility,
      category: row.category,
      instructions: row.instructions,
      updatedBy: names(row.updatedById),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async saveInstructions(actor: Principal, input: EmergencyInstructionInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const place = await resolvePlace(tx, actor, input.facilityId, actor.scope.branchId);
      const { facilityId, category, instructions } = input;
      const row = await tx.emergencyInstruction.upsert({
        where: { facilityId_category: { facilityId, category } },
        create: {
          organizationId: place.organizationId,
          facilityId,
          category,
          instructions,
          updatedById: actor.userId,
        },
        update: { instructions, updatedById: actor.userId, version: { increment: 1 } },
      });
      await this.access.record(
        actor,
        'emergency_instructions.saved',
        'emergency_instruction',
        row.id,
        place,
        meta,
        tx,
        { category },
        'INCIDENT',
      );
    });
    return this.instructions(actor);
  }

  private async present(actor: Principal, rows: Row[]): Promise<EmergencySummary[]> {
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.raisedById),
    );
    return rows.map((row) => ({
      id: row.id,
      category: row.category,
      status: row.status,
      level: row.level,
      location: row.location,
      resident: row.resident ? residentName(row.resident) : null,
      facility: row.facility,
      branch: row.branch,
      raisedBy: names(row.raisedById),
      raisedByMe: row.raisedById === actor.userId,
      raisedAt: row.raisedAt.toISOString(),
      acknowledgedAt: row.acknowledgedAt?.toISOString() ?? null,
      acknowledgedByMe: row.responders.some(
        (r) => r.userId === actor.userId && r.acknowledgedAt !== null,
      ),
    }));
  }

  private async find(actor: Principal, id: string): Promise<Row> {
    const row = await this.prisma.emergencyAlert.findFirst({
      where: { AND: [{ id }, this.scope(actor)] },
      include,
    });
    if (!row) throw new NotFoundException('Alert not found.');
    return row;
  }

  private async openAlert(actor: Principal, id: string) {
    const row = await this.find(actor, id);
    if (!OPEN.includes(row.status)) throw rule('ALERT_CLOSED', 'This alert is closed.');
    return row;
  }

  private async move(
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
    data: Prisma.EmergencyAlertUncheckedUpdateManyInput,
  ) {
    const updated = await tx.emergencyAlert.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
    });
    if (!updated.count) throw new ConflictException(versionConflict());
  }

  private event(
    tx: Prisma.TransactionClient,
    actor: Principal,
    alertId: string,
    kind: EmergencyEventKind,
    note: string | null = null,
  ) {
    return tx.emergencyEvent.create({ data: { alertId, kind, note, userId: actor.userId } });
  }

  private log(
    actor: Principal,
    action: string,
    row: { id: string; organizationId: string; facilityId: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
  ) {
    return this.access.record(
      actor,
      `emergency.${action}`,
      'emergency_alert',
      row.id,
      row,
      meta,
      tx,
      undefined,
      'INCIDENT',
    );
  }
}
