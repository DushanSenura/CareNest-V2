/**
 * What a family member may see. A link counts only while it is active and while the consent or
 * authority it rests on holds; this is decided again on every request.
 */
import { Injectable } from '@nestjs/common';
import type { Principal } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { ConsentType, FamilyScope } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { named } from '../care/common.js';
import { nowIn } from '../care/schedule.js';
import { ENDED } from '../residents/access.js';
import { fromDate } from '../residents/records.js';

const include = {
  resident: {
    select: {
      ...named.select,
      status: true,
      facilityId: true,
      facility: { select: { name: true, timezone: true } },
    },
  },
} satisfies Prisma.FamilyLinkInclude;
type Link = Prisma.FamilyLinkGetPayload<{ include: typeof include }>;
export type EffectiveLink = Link & { effective: FamilyScope[] };

/** Access lasts to the end of its last day, on the facility's calendar. */
export const hasExpired = (link: {
  expiresOn: Date | null;
  resident: { facility: { timezone: string } };
}) => !!link.expiresOn && fromDate(link.expiresOn) < nowIn(link.resident.facility.timezone).date;

/** After a residency ends, only the account and the papers remain visible. */
const AFTER_RESIDENCY: FamilyScope[] = ['BILLING', 'DOCUMENTS'];

@Injectable()
export class FamilyAccess {
  constructor(private readonly prisma: PrismaService) {}

  /** The latest recorded decision of a kind, per resident. */
  async consents(
    residentIds: string[],
    type: ConsentType,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<Set<string>> {
    const latest = await db.residentConsent.findMany({
      where: { residentId: { in: residentIds }, type },
      distinct: ['residentId'],
      orderBy: [{ residentId: 'asc' }, { effectiveOn: 'desc' }, { createdAt: 'desc' }],
    });
    return new Set(latest.filter((row) => row.decision === 'GRANTED').map((row) => row.residentId));
  }

  /** Applies consent and residency to stored links. Links that no longer count are dropped. */
  private async resolve(rows: Link[]): Promise<EffectiveLink[]> {
    const ids = rows.map((row) => row.residentId);
    const [sharing, photographs] = await Promise.all([
      this.consents(ids, 'INFORMATION_SHARING'),
      this.consents(ids, 'PHOTOGRAPHY'),
    ]);
    return rows.flatMap((row) => {
      if (hasExpired(row)) return [];
      if (row.basis === 'RESIDENT_CONSENT' && !sharing.has(row.residentId)) return [];
      const ended = (ENDED as readonly string[]).includes(row.resident.status);
      const effective = row.scopes.filter(
        (scope) =>
          (scope !== 'PHOTOS' || photographs.has(row.residentId)) &&
          (!ended || AFTER_RESIDENCY.includes(scope)),
      );
      return [{ ...row, effective }];
    });
  }

  /** The caller's links that are in force now. */
  async links(actor: Principal): Promise<EffectiveLink[]> {
    const { organizationId } = actor.scope;
    if (!organizationId) return [];
    const rows = await this.prisma.familyLink.findMany({
      where: { userId: actor.userId, organizationId, status: 'ACTIVE' },
      include,
      orderBy: { createdAt: 'asc' },
    });
    return this.resolve(rows);
  }

  /** Family members with a link in force for a resident, optionally for one kind of sharing. */
  async relativesOf(residentId: string, scope?: FamilyScope): Promise<string[]> {
    const rows = await this.prisma.familyLink.findMany({
      where: { residentId, status: 'ACTIVE', user: { status: 'ACTIVE' } },
      include,
    });
    const links = await this.resolve(rows);
    return links
      .filter((link) => !scope || link.effective.includes(scope))
      .map((link) => link.userId);
  }
}
