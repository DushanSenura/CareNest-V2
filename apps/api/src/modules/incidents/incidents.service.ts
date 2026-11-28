/** Incident reporting, follow-up actions, supervisor review and resolution. */
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { IncidentDetail, IncidentReport, IncidentSummary, Named } from '@carenest/types';
import type {
  ClinicalReportQuery,
  CompleteActionInput,
  CreateIncidentInput,
  IncidentActionInput,
  IncidentNoteInput,
  IncidentQuery,
  IncidentReviewInput,
  ReopenIncidentInput,
  ResolveIncidentInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { IncidentEventKind } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { csvCell } from '../audit-logs/audit-query.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { CareAccess, named, residentName, rule } from '../care/common.js';
import { documentCategories, placeFilter, resolvePlace } from '../residents/access.js';
import { fromDate, namesOf, nextReference, toDate } from '../residents/records.js';
import { StaffDirectory } from './staff.js';

const include = {
  resident: named,
  facility: { select: { id: true, name: true } },
  actions: { orderBy: { createdAt: 'asc' } },
} as const;
type Row = Prisma.IncidentGetPayload<{ include: typeof include }>;

const CLOCK_SKEW_MS = 5 * 60_000;
const invalid = (path: string, message: string) =>
  new BadRequestException({ code: 'VALIDATION_FAILED', message, details: [{ path, message }] });

@Injectable()
export class IncidentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
    private readonly staff: StaffDirectory,
    private readonly audit: AuditService,
  ) {}

  /** The caller's place; caregivers see their own reports and their assigned residents. */
  private scope(actor: Principal): Prisma.IncidentWhereInput {
    const rules: Prisma.IncidentWhereInput[] = [placeFilter(actor)];
    if (actor.role === 'CAREGIVER') {
      rules.push({
        OR: [{ reportedById: actor.userId }, { resident: this.access.residents(actor) }],
      });
    }
    return { AND: rules };
  }

  private filter(actor: Principal, query: IncidentQuery): Prisma.IncidentWhereInput {
    return {
      AND: [
        this.scope(actor),
        {
          status: query.status,
          category: query.category,
          severity: query.severity,
          residentId: query.residentId,
        },
        query.search
          ? {
              OR: [
                { reference: contains(query.search) },
                { location: contains(query.search) },
                { resident: { lastName: contains(query.search) } },
                { resident: { firstName: contains(query.search) } },
              ],
            }
          : {},
      ],
    };
  }

  async list(actor: Principal, query: IncidentQuery) {
    const where = this.filter(actor, query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.incident.findMany({
        where,
        include,
        orderBy: [{ occurredAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.incident.count({ where }),
    ]);
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.reportedById),
    );
    return new Page(
      rows.map((row) => this.summary(row, names)),
      total,
      query,
    );
  }

  /** Colleagues at the incident's facility who can open it, and so can be given an action. */
  async assignees(actor: Principal, id: string): Promise<Named[]> {
    const row = await this.find(actor, id);
    const users = await this.prisma.user.findMany({
      where: this.staff.where(row.organizationId, row.facilityId, 'incidents.read'),
      select: named.select,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 500,
    });
    return users.map(residentName);
  }

  async detail(actor: Principal, id: string): Promise<IncidentDetail> {
    const row = await this.find(actor, id);
    const events = await this.prisma.incidentEvent.findMany({
      where: { incidentId: id },
      include: { document: { select: { id: true, title: true, category: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const names = await namesOf(this.prisma, [
      row.reportedById,
      ...events.map((e) => e.userId),
      ...row.actions.flatMap((a) =>
        [a.assigneeId, a.completedById].filter((value): value is string => !!value),
      ),
    ]);
    const visible = documentCategories(actor);
    const mayOpen = actor.permissions.has('documents.read');
    return {
      ...this.summary(row, names),
      description: row.description,
      immediateAction: row.immediateAction,
      resolution: row.resolution,
      resolvedAt: row.resolvedAt?.toISOString() ?? null,
      reportedAt: row.reportedAt.toISOString(),
      events: events.map((event) => ({
        id: event.id,
        kind: event.kind,
        note: event.note,
        document:
          event.document && mayOpen && visible.includes(event.document.category)
            ? { id: event.document.id, title: event.document.title }
            : null,
        by: names(event.userId),
        at: event.createdAt.toISOString(),
      })),
      actions: row.actions.map((action) => ({
        id: action.id,
        description: action.description,
        assignee: action.assigneeId
          ? { id: action.assigneeId, name: names(action.assigneeId) }
          : null,
        dueOn: action.dueOn ? fromDate(action.dueOn) : null,
        completed: action.completedAt
          ? {
              by: names(action.completedById!),
              at: action.completedAt.toISOString(),
              outcome: action.outcome ?? '',
            }
          : null,
      })),
      version: row.version,
    };
  }

  async create(actor: Principal, input: CreateIncidentInput, meta: RequestMeta) {
    const occurredAt = new Date(input.occurredAt);
    if (occurredAt.getTime() > Date.now() + CLOCK_SKEW_MS) {
      throw invalid('occurredAt', 'The time cannot be in the future.');
    }
    return this.prisma.$transaction(async (tx) => {
      const resident = input.residentId
        ? await this.access.resident(actor, input.residentId, tx)
        : null;
      if (resident && resident.facilityId !== input.facilityId) {
        throw invalid('residentId', 'That resident is not at this facility.');
      }
      const branchId = input.branchId ?? resident?.branchId ?? actor.scope.branchId ?? null;
      const place = await resolvePlace(tx, actor, input.facilityId, branchId);
      const reference = await nextReference(tx, place.organizationId, 'INC');
      const row = await tx.incident.create({
        data: {
          organizationId: place.organizationId,
          facilityId: place.facilityId,
          branchId: place.branchId,
          residentId: resident?.id ?? null,
          reference,
          category: input.category,
          severity: input.severity,
          occurredAt,
          location: input.location,
          description: input.description,
          immediateAction: input.immediateAction ?? null,
          reportedById: actor.userId,
          events: { create: { kind: 'REPORTED', userId: actor.userId } },
        },
      });
      await this.log(actor, 'reported', row, meta, tx);
      return { id: row.id, reference };
    });
  }

  async note(actor: Principal, id: string, input: IncidentNoteInput, meta: RequestMeta) {
    const row = await this.open(actor, id);
    if (input.documentId) {
      const document =
        row.residentId && actor.permissions.has('documents.read')
          ? await this.prisma.residentDocument.findFirst({
              where: {
                id: input.documentId,
                residentId: row.residentId,
                archivedAt: null,
                category: { in: documentCategories(actor) },
              },
            })
          : null;
      if (!document) throw invalid('documentId', 'Choose a document of the resident involved.');
    }
    await this.prisma.$transaction(async (tx) => {
      await this.event(tx, actor, id, input.documentId ? 'DOCUMENT_ADDED' : 'NOTE', input.note, {
        documentId: input.documentId ?? null,
      });
      await this.log(actor, 'note_added', row, meta, tx);
    });
    return this.detail(actor, id);
  }

  /** Starts the supervisor review, or changes the severity during it. */
  async review(actor: Principal, id: string, input: IncidentReviewInput, meta: RequestMeta) {
    const row = await this.open(actor, id);
    if (row.reportedById === actor.userId) {
      throw new ForbiddenException({
        code: 'OWN_INCIDENT',
        message: 'Someone other than the reporter must review this incident.',
      });
    }
    await this.prisma.$transaction(async (tx) => {
      await this.move(tx, id, input.version, row.status, {
        status: 'UNDER_REVIEW',
        severity: input.severity,
        reviewerId: actor.userId,
      });
      if (row.status === 'REPORTED') {
        await this.event(tx, actor, id, 'REVIEW_STARTED', input.note);
      }
      if (row.severity !== input.severity) {
        await this.event(
          tx,
          actor,
          id,
          'SEVERITY_CHANGED',
          `${row.severity} to ${input.severity}. ${input.note}`.slice(0, 2000),
        );
      } else if (row.status !== 'REPORTED') {
        await this.event(tx, actor, id, 'NOTE', input.note);
      }
      await this.log(actor, 'reviewed', row, meta, tx);
    });
    return this.detail(actor, id);
  }

  async addAction(actor: Principal, id: string, input: IncidentActionInput, meta: RequestMeta) {
    const row = await this.open(actor, id);
    if (input.assigneeId && !(await this.staff.has(row, input.assigneeId, 'incidents.read'))) {
      throw invalid('assigneeId', 'That person cannot be given this action.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.incidentAction.create({
        data: {
          incidentId: id,
          description: input.description,
          assigneeId: input.assigneeId ?? null,
          dueOn: input.dueOn ? toDate(input.dueOn) : null,
          createdById: actor.userId,
        },
      });
      await this.event(tx, actor, id, 'ACTION_ADDED', input.description);
      await this.log(actor, 'action_added', row, meta, tx);
    });
    return this.detail(actor, id);
  }

  /** The person given an action, or a reviewer, records how it ended. */
  async completeAction(
    actor: Principal,
    actionId: string,
    input: CompleteActionInput,
    meta: RequestMeta,
  ) {
    const action = await this.prisma.incidentAction.findFirst({
      where: { id: actionId, incident: this.scope(actor) },
    });
    if (!action) throw new NotFoundException('Action not found.');
    if (action.assigneeId !== actor.userId && !actor.permissions.has('incidents.review')) {
      throw new ForbiddenException({
        code: 'NOT_ASSIGNED',
        message: 'Only the assigned person or a reviewer may complete this action.',
      });
    }
    const row = await this.open(actor, action.incidentId);
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.incidentAction.updateMany({
        where: { id: actionId, completedAt: null },
        data: { completedAt: new Date(), completedById: actor.userId, outcome: input.outcome },
      });
      if (!updated.count) throw rule('ACTION_DONE', 'This action is already complete.');
      await this.event(tx, actor, row.id, 'ACTION_COMPLETED', input.outcome);
      await this.log(actor, 'action_completed', row, meta, tx);
    });
    return this.detail(actor, row.id);
  }

  async resolve(actor: Principal, id: string, input: ResolveIncidentInput, meta: RequestMeta) {
    const row = await this.open(actor, id);
    if (row.status !== 'UNDER_REVIEW') {
      throw rule('NOT_REVIEWED', 'Review the incident before resolving it.');
    }
    await this.prisma.$transaction(async (tx) => {
      if (await tx.incidentAction.count({ where: { incidentId: id, completedAt: null } })) {
        throw rule('ACTIONS_OPEN', 'Complete every follow-up action first.');
      }
      await this.move(tx, id, input.version, 'UNDER_REVIEW', {
        status: 'RESOLVED',
        resolution: input.resolution,
        resolvedAt: new Date(),
        reviewerId: actor.userId,
      });
      await this.event(tx, actor, id, 'RESOLVED', input.resolution.slice(0, 2000));
      await this.log(actor, 'resolved', row, meta, tx);
    });
    return this.detail(actor, id);
  }

  async reopen(actor: Principal, id: string, input: ReopenIncidentInput, meta: RequestMeta) {
    const row = await this.find(actor, id);
    if (row.status !== 'RESOLVED') throw rule('NOT_RESOLVED', 'This incident is still open.');
    await this.prisma.$transaction(async (tx) => {
      // The earlier resolution stays on the timeline.
      await this.move(tx, id, input.version, 'RESOLVED', {
        status: 'UNDER_REVIEW',
        resolution: null,
        resolvedAt: null,
        reviewerId: actor.userId,
      });
      await this.event(tx, actor, id, 'REOPENED', input.reason);
      await this.log(actor, 'reopened', row, meta, tx);
    });
    return this.detail(actor, id);
  }

  private range({ from, to }: ClinicalReportQuery) {
    return { occurredAt: { gte: toDate(from), lt: toDate(addDays(to, 1)) } };
  }

  async report(actor: Principal, query: ClinicalReportQuery): Promise<IncidentReport> {
    const rows = await this.prisma.incident.findMany({
      where: { AND: [this.scope(actor), this.range(query)] },
      select: { category: true, severity: true, status: true },
    });
    const count = <K extends 'category' | 'severity'>(key: K) => {
      const totals = new Map<string, number>();
      for (const row of rows) totals.set(row[key], (totals.get(row[key]) ?? 0) + 1);
      return [...totals].map(([value, total]) => ({ value, total }));
    };
    return {
      ...query,
      total: rows.length,
      open: rows.filter((row) => row.status !== 'RESOLVED').length,
      byCategory: count('category').map((c) => ({ category: c.value, count: c.total })),
      bySeverity: count('severity').map((s) => ({ severity: s.value, count: s.total })),
    };
  }

  /** One line per incident. Descriptions and names stay in CareNest. */
  async export(actor: Principal, query: ClinicalReportQuery, meta: RequestMeta) {
    if (!actor.permissions.has('incidents.read')) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Incident access is required.' });
    }
    const rows = await this.prisma.incident.findMany({
      where: { AND: [this.scope(actor), this.range(query)] },
      include: { facility: { select: { name: true } } },
      orderBy: { occurredAt: 'asc' },
      take: 5000,
    });
    const header = ['Reference', 'Occurred', 'Facility', 'Category', 'Severity', 'Status'];
    const lines = rows.map((row) => [
      row.reference,
      row.occurredAt.toISOString(),
      row.facility.name,
      row.category,
      row.severity,
      row.status,
    ]);
    await this.audit.record(
      {
        category: 'INCIDENT',
        action: 'incident.report_exported',
        resourceType: 'incident_report',
        organizationId: actor.scope.organizationId,
        facilityId: actor.scope.facilityId,
        ...this.audit.actor(actor),
        metadata: { from: query.from, to: query.to, rows: rows.length },
      },
      meta,
    );
    return {
      fileName: `incidents-${query.from}-to-${query.to}.csv`,
      csv: [header, ...lines].map((line) => line.map(csvCell).join(',')).join('\r\n'),
    };
  }

  private summary(row: Row, names: (id: string) => string): IncidentSummary {
    return {
      id: row.id,
      reference: row.reference,
      category: row.category,
      severity: row.severity,
      status: row.status,
      occurredAt: row.occurredAt.toISOString(),
      location: row.location,
      resident: row.resident ? residentName(row.resident) : null,
      facility: row.facility,
      reportedBy: names(row.reportedById),
      openActions: row.actions.filter((action) => !action.completedAt).length,
    };
  }

  private async find(actor: Principal, id: string): Promise<Row> {
    const row = await this.prisma.incident.findFirst({
      where: { AND: [{ id }, this.scope(actor)] },
      include,
    });
    if (!row) throw new NotFoundException('Incident not found.');
    return row;
  }

  private async open(actor: Principal, id: string) {
    const row = await this.find(actor, id);
    if (row.status === 'RESOLVED') {
      throw rule('INCIDENT_RESOLVED', 'This incident is resolved. Reopen it to add to it.');
    }
    return row;
  }

  private async move(
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
    from: Row['status'],
    data: Prisma.IncidentUncheckedUpdateManyInput,
  ) {
    const updated = await tx.incident.updateMany({
      where: { id, version, status: from },
      data: { ...data, version: { increment: 1 } },
    });
    if (!updated.count) throw new ConflictException(versionConflict());
  }

  private event(
    tx: Prisma.TransactionClient,
    actor: Principal,
    incidentId: string,
    kind: IncidentEventKind,
    note: string | null,
    extra: { documentId?: string | null } = {},
  ) {
    return tx.incidentEvent.create({
      data: { incidentId, kind, note, userId: actor.userId, ...extra },
    });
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
      `incident.${action}`,
      'incident',
      row.id,
      row,
      meta,
      tx,
      undefined,
      'INCIDENT',
    );
  }
}
