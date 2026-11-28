/** Dashboard counts, the resident health timeline and clinical activity reports. */
import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Permission } from '@carenest/permissions';
import type { ClinicalReport, ClinicalSummary, TimelineItem } from '@carenest/types';
import { type ClinicalReportQuery, RECORD_KINDS } from '@carenest/validation';
import type { Principal } from '../../common/security/principal.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { CareAccess, named } from '../care/common.js';
import { placeFilter } from '../residents/access.js';
import { namesOf, toDate } from '../residents/records.js';
import { HealthRecordsService } from './health.service.js';
import { RecordsService } from './records.service.js';

const DAY = 86_400_000;
const TIMELINE = 40;

const words = (value: string) => value.toLowerCase().replace(/_/g, ' ');
const sentence = (value: string) => words(value).replace(/^./, (c) => c.toUpperCase());

@Injectable()
export class OverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
    private readonly records: RecordsService,
    private readonly health: HealthRecordsService,
  ) {}

  assertReporter(actor: Principal) {
    if (!actor.permissions.has('vitals.read') || !actor.permissions.has('residents.read')) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Clinical access is required.' });
    }
  }

  async summary(actor: Principal): Promise<ClinicalSummary> {
    const may = (permission: Permission) => actor.permissions.has(permission);
    const resident = this.access.residents(actor);
    const today = await this.access.todayFor(actor);
    const dayAgo = new Date(Date.now() - DAY);

    const assigned = may('residents.read')
      ? await this.prisma.resident.count({
          where: {
            AND: [resident, { assignments: { some: { userId: actor.userId, endedAt: null } } }],
          },
        })
      : null;

    let vitals: ClinicalSummary['vitals'] = null;
    if (may('vitals.read')) {
      const where = { resident, correctedBy: null };
      vitals = {
        recordedToday: await this.prisma.vitalSet.count({
          where: { ...where, takenAt: { gte: toDate(today) } },
        }),
        flaggedLastDay: await this.prisma.vitalSet.count({
          where: { ...where, flagged: true, takenAt: { gte: dayAgo } },
        }),
      };
    }

    let escalations: ClinicalSummary['escalations'] = null;
    if (may('clinical_escalations.create') || may('clinical_escalations.respond')) {
      const rows = await this.prisma.clinicalEscalation.findMany({
        where: { resident, status: { not: 'RESOLVED' } },
        include: { resident: named },
        orderBy: [{ status: 'asc' }, { urgency: 'desc' }, { raisedAt: 'asc' }],
        take: 5,
      });
      escalations = {
        open: await this.prisma.clinicalEscalation.count({ where: { resident, status: 'OPEN' } }),
        acknowledged: await this.prisma.clinicalEscalation.count({
          where: { resident, status: 'ACKNOWLEDGED' },
        }),
        items: await this.health.presentEscalations(rows),
      };
    }

    const scope = this.records.scope(actor);
    const reviewsPending = may('medical_history.manage')
      ? await this.prisma.clinicalRecord.count({
          where: {
            AND: [
              scope,
              {
                reviewRequested: true,
                reviewedAt: null,
                signedAt: { not: null },
                authorId: { not: actor.userId },
              },
            ],
          },
        })
      : null;
    const writes =
      may('clinical_notes.create') || may('health_reports.create') || may('rehabilitation.manage');
    const drafts = writes
      ? await this.prisma.clinicalRecord.count({
          where: { AND: [scope, { authorId: actor.userId, signedAt: null }] },
        })
      : null;

    let labs: ClinicalSummary['labs'] = null;
    if (may('lab_requests.read')) {
      labs = {
        awaitingResult: await this.prisma.labRequest.count({
          where: { resident, status: { in: ['REQUESTED', 'SAMPLE_COLLECTED'] } },
        }),
        awaitingReview: await this.prisma.labRequest.count({
          where: { resident, status: 'RESULTED' },
        }),
      };
    }

    // Follow-up dates written on signed consultations and active treatment plans.
    let followUpsDue: number | null = null;
    if (may('medical_history.manage')) {
      const rows = await this.prisma.clinicalRecord.findMany({
        where: {
          AND: [
            scope,
            { kind: { in: ['CONSULTATION', 'TREATMENT_PLAN'] }, signedAt: { not: null } },
          ],
        },
        include: { versions: { orderBy: { number: 'desc' }, take: 1 } },
        orderBy: { updatedAt: 'desc' },
        take: 1000,
      });
      const horizon = addDays(today, 7);
      followUpsDue = rows.filter((row) => {
        const data = row.versions[0]!.data as { followUpOn?: string | null; state?: string };
        return data.state !== 'COMPLETED' && !!data.followUpOn && data.followUpOn <= horizon;
      }).length;
    }

    const concerns = may('observations.read')
      ? await this.prisma.careObservation.count({
          where: {
            resident,
            concern: true,
            createdAt: { gte: new Date(Date.now() - 7 * DAY) },
          },
        })
      : null;
    const incidentsOpen = may('incidents.read')
      ? await this.prisma.incident.count({
          where: {
            AND: [
              placeFilter(actor),
              { status: { not: 'RESOLVED' } },
              actor.role === 'CAREGIVER'
                ? { OR: [{ reportedById: actor.userId }, { resident }] }
                : {},
            ],
          },
        })
      : null;

    return {
      assignedResidents: assigned,
      vitals,
      escalations,
      reviewsPending,
      drafts,
      labs,
      followUpsDue,
      concerns,
      incidentsOpen,
    };
  }

  /** Newest first, drawn only from what the caller's role may already read. */
  async timeline(actor: Principal, residentId: string): Promise<TimelineItem[]> {
    await this.access.resident(actor, residentId);
    const may = (permission: Permission) => actor.permissions.has(permission);
    const items: (Omit<TimelineItem, 'by'> & { userId: string })[] = [];

    const records = await this.prisma.clinicalRecord.findMany({
      where: { AND: [this.records.scope(actor), { residentId, signedAt: { not: null } }] },
      include: { versions: { orderBy: { number: 'desc' }, take: 1 } },
      orderBy: { updatedAt: 'desc' },
      take: TIMELINE,
    });
    for (const row of records) {
      const version = row.versions[0]!;
      items.push({
        id: row.id,
        kind: RECORD_KINDS[row.kind].label,
        title: version.title,
        detail: version.number > 1 ? `Amended, version ${version.number}` : null,
        at: version.signedAt!.toISOString(),
        userId: version.authorId,
      });
    }
    if (may('vitals.read')) {
      for (const row of await this.prisma.vitalSet.findMany({
        where: { residentId, correctedBy: null },
        orderBy: { takenAt: 'desc' },
        take: TIMELINE,
      })) {
        items.push({
          id: row.id,
          kind: 'Vital signs',
          title: row.flagged ? 'Outside approved limits' : 'Measurements recorded',
          detail: null,
          at: row.takenAt.toISOString(),
          userId: row.recordedById,
        });
      }
    }
    if (may('allergies.read')) {
      for (const row of await this.prisma.allergyEvent.findMany({
        where: { residentId },
        include: { allergy: { select: { substance: true } } },
        orderBy: { createdAt: 'desc' },
        take: TIMELINE,
      })) {
        items.push({
          id: row.id,
          kind: 'Allergy',
          title: sentence(row.kind),
          detail: row.allergy?.substance ?? null,
          at: row.createdAt.toISOString(),
          userId: row.userId,
        });
      }
    }
    if (may('lab_requests.read')) {
      for (const row of await this.prisma.labRequest.findMany({
        where: { residentId },
        orderBy: { requestedAt: 'desc' },
        take: TIMELINE,
      })) {
        items.push({
          id: row.id,
          kind: 'Laboratory request',
          title: row.tests,
          detail: sentence(row.status),
          at: row.requestedAt.toISOString(),
          userId: row.requestedById,
        });
      }
    }
    if (may('clinical_escalations.create') || may('clinical_escalations.respond')) {
      for (const row of await this.prisma.clinicalEscalation.findMany({
        where: { residentId },
        orderBy: { raisedAt: 'desc' },
        take: TIMELINE,
      })) {
        items.push({
          id: row.id,
          kind: 'Escalation',
          title: row.summary,
          detail: `${sentence(row.urgency)} · ${words(row.status)}`,
          at: row.raisedAt.toISOString(),
          userId: row.raisedById,
        });
      }
    }
    if (may('incidents.read')) {
      for (const row of await this.prisma.incident.findMany({
        where: { residentId, ...placeFilter(actor) },
        orderBy: { occurredAt: 'desc' },
        take: TIMELINE,
      })) {
        items.push({
          id: row.id,
          kind: 'Incident',
          title: `${row.reference} · ${sentence(row.category)}`,
          detail: `${sentence(row.severity)} severity · ${words(row.status)}`,
          at: row.occurredAt.toISOString(),
          userId: row.reportedById,
        });
      }
    }
    const latest = items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 100);
    const names = await namesOf(
      this.prisma,
      latest.map((item) => item.userId),
    );
    return latest.map(({ userId, ...item }) => ({ ...item, by: names(userId) }));
  }

  /** Counts of clinical activity. No resident is named. */
  async report(actor: Principal, { from, to }: ClinicalReportQuery): Promise<ClinicalReport> {
    const resident = this.access.residents(actor);
    const within = { gte: toDate(from), lt: toDate(addDays(to, 1)) };
    const grouped = await this.prisma.clinicalRecord.groupBy({
      by: ['kind'],
      where: { AND: [this.records.scope(actor), { signedAt: within }] },
      _count: { _all: true },
      orderBy: { kind: 'asc' },
    });
    const vital = (flagged?: boolean) =>
      this.prisma.vitalSet.count({
        where: { resident, correctedBy: null, takenAt: within, flagged },
      });
    const escalation = this.prisma.clinicalEscalation;
    const lab = this.prisma.labRequest;
    return {
      from,
      to,
      records: grouped.map((row) => ({
        kind: RECORD_KINDS[row.kind].plural,
        signed: row._count._all,
      })),
      vitals: { recorded: await vital(), flagged: await vital(true) },
      escalations: {
        raised: await escalation.count({ where: { resident, raisedAt: within } }),
        resolved: await escalation.count({ where: { resident, resolvedAt: within } }),
        stillOpen: await escalation.count({ where: { resident, status: { not: 'RESOLVED' } } }),
      },
      labs: {
        requested: await lab.count({ where: { resident, requestedAt: within } }),
        reviewed: await lab.count({ where: { resident, reviewedAt: within } }),
      },
    };
  }
}
