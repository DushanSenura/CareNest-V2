/** Mandatory training requirements, who does not meet them, and expiry reminders. */
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { ComplianceEntry, TrainingRequirementEntry } from '@carenest/types';
import type { PaginationQuery, TrainingRequirementInput } from '@carenest/validation';
import { contains, Page } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { CredentialKind } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { rule } from '../care/common.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { fromDate, toDate } from '../residents/records.js';
import { employeeName, HrAccess, person } from './common.js';
import { CREDENTIAL_WARNING_DAYS, today } from './records.service.js';

interface Held {
  kind: CredentialKind;
  name: string;
  status: string;
  expiresOn: Date | null;
  verifiedAt: Date | null;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** What stands between a person and one requirement, if anything. */
export function gapFor(
  requirement: { kind: CredentialKind; name: string },
  held: Held[],
  day: string,
): 'MISSING' | 'EXPIRED' | 'UNVERIFIED' | null {
  const done = held.filter(
    (item) =>
      item.kind === requirement.kind &&
      same(item.name, requirement.name) &&
      item.status === 'COMPLETED',
  );
  const current = done.filter((item) => !item.expiresOn || fromDate(item.expiresOn) >= day);
  if (current.some((item) => item.verifiedAt)) return null;
  if (current.length) return 'UNVERIFIED';
  return done.length ? 'EXPIRED' : 'MISSING';
}

@Injectable()
export class TrainingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: HrAccess,
    private readonly notifications: NotificationsService,
  ) {}

  private current(organizationId: string) {
    return this.prisma.trainingRequirement.findMany({
      where: { organizationId, retiredAt: null },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }

  async requirements(actor: Principal): Promise<TrainingRequirementEntry[]> {
    const rows = await this.current(this.access.organization(actor));
    return rows.map(({ id, kind, name, jobTitle }) => ({ id, kind, name, jobTitle }));
  }

  /** A requirement binds the whole organization, so only an organization-wide role sets one. */
  private assertOrganizationWide(actor: Principal) {
    if (actor.scope.facilityId) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Requirements are set for the whole organization.',
      });
    }
  }

  async addRequirement(actor: Principal, input: TrainingRequirementInput, meta: RequestMeta) {
    this.assertOrganizationWide(actor);
    const organizationId = this.access.organization(actor);
    const jobTitle = input.jobTitle ?? null;
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`carenest.training.${organizationId}`}))`;
      const existing = await tx.trainingRequirement.findMany({
        where: { organizationId, retiredAt: null, kind: input.kind },
      });
      if (
        existing.some(
          (item) => same(item.name, input.name) && same(item.jobTitle ?? '', jobTitle ?? ''),
        )
      ) {
        throw rule('ALREADY_REQUIRED', 'That requirement already exists.');
      }
      const row = await tx.trainingRequirement.create({
        data: {
          organizationId,
          kind: input.kind,
          name: input.name,
          jobTitle,
          createdById: actor.userId,
        },
      });
      await this.access.record(
        actor,
        'training_requirement.added',
        'training_requirement',
        row.id,
        { organizationId },
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  async retireRequirement(actor: Principal, id: string, meta: RequestMeta) {
    this.assertOrganizationWide(actor);
    const organizationId = this.access.organization(actor);
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.trainingRequirement.updateMany({
        where: { id, organizationId, retiredAt: null },
        data: { retiredAt: new Date() },
      });
      if (!updated.count) throw new NotFoundException('Requirement not found.');
      await this.access.record(
        actor,
        'training_requirement.retired',
        'training_requirement',
        id,
        { organizationId },
        meta,
        tx,
      );
    });
    return { id };
  }

  /** Only people with something outstanding are listed. */
  async compliance(actor: Principal, query: PaginationQuery) {
    const requirements = await this.current(this.access.organization(actor));
    const people = requirements.length
      ? await this.prisma.employee.findMany({
          where: {
            AND: [
              this.access.scope(actor),
              { status: { not: 'OFFBOARDED' } },
              query.search
                ? {
                    user: {
                      OR: [
                        { firstName: contains(query.search) },
                        { lastName: contains(query.search) },
                      ],
                    },
                  }
                : {},
            ],
          },
          include: { user: person, credentials: true },
          orderBy: [{ number: 'asc' }, { id: 'asc' }],
        })
      : [];
    const day = today();
    const behind: ComplianceEntry[] = [];
    for (const row of people) {
      const gaps = requirements
        .filter((item) => !item.jobTitle || same(item.jobTitle, row.jobTitle))
        .flatMap((item) => {
          const state = gapFor(item, row.credentials, day);
          return state ? [{ requirementId: item.id, name: item.name, state }] : [];
        });
      if (gaps.length) {
        behind.push({ id: row.id, employee: employeeName(row), jobTitle: row.jobTitle, gaps });
      }
    }
    const start = (query.page - 1) * query.pageSize;
    return new Page(behind.slice(start, start + query.pageSize), behind.length, query);
  }

  /**
   * Tells people once when a record of theirs is about to expire and once when it has. Each row
   * is claimed before anyone is told, so several API instances can run this.
   */
  async remindDue(): Promise<number> {
    const day = today();
    const rows = await this.prisma.staffCredential.findMany({
      where: {
        status: 'COMPLETED',
        employee: { status: { not: 'OFFBOARDED' } },
        OR: [
          {
            remindedStage: null,
            expiresOn: { lte: toDate(addDays(day, CREDENTIAL_WARNING_DAYS)) },
          },
          { remindedStage: 'EXPIRING', expiresOn: { lt: toDate(day) } },
        ],
      },
      include: { employee: { select: { userId: true } } },
      take: 500,
    });
    let sent = 0;
    for (const row of rows) {
      const stage = fromDate(row.expiresOn!) < day ? 'EXPIRED' : 'EXPIRING';
      const claimed = await this.prisma.staffCredential.updateMany({
        where: { id: row.id, remindedStage: row.remindedStage },
        data: { remindedStage: stage },
      });
      if (!claimed.count) continue;
      sent += 1;
      await this.notifications.send({
        userIds: [row.employee.userId],
        category: 'STAFF',
        title:
          stage === 'EXPIRED'
            ? 'A qualification or training record of yours has expired'
            : 'A qualification or training record of yours expires soon',
        path: 'my-work',
      });
    }
    return sent;
  }
}
