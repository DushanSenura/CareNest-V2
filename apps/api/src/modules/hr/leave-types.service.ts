/**
 * Kinds of leave. The built-in kinds carry no entitlement: CareNest assumes no statutory figures.
 * An organization adds its own kinds and sets yearly days for any of them.
 */
import { ForbiddenException, Injectable } from '@nestjs/common';
import type { LeaveTypeEntry } from '@carenest/types';
import { LEAVE_TYPES, type LeaveTypeInput } from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { HrAccess } from './common.js';

const builtIn = (code: string) => (LEAVE_TYPES as readonly string[]).includes(code);

/** Every kind of leave of one organization, built-in ones first. */
export async function leaveTypesOf(
  db: Prisma.TransactionClient,
  organizationId: string,
): Promise<LeaveTypeEntry[]> {
  const rows = await db.leaveTypeSetting.findMany({
    where: { organizationId },
    orderBy: { code: 'asc' },
  });
  const codes = [...LEAVE_TYPES, ...rows.map((row) => row.code).filter((code) => !builtIn(code))];
  return codes.map((code) => {
    const row = rows.find((item) => item.code === code);
    return {
      code,
      builtIn: builtIn(code),
      defaultDays:
        row?.defaultDays === undefined || row.defaultDays === null ? null : Number(row.defaultDays),
      categories: row?.categories ?? [],
      paid: row ? row.paid : code !== 'UNPAID',
      active: row?.active ?? true,
    };
  });
}

@Injectable()
export class LeaveTypesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: HrAccess,
  ) {}

  list(actor: Principal) {
    return leaveTypesOf(this.prisma, this.access.organization(actor));
  }

  /** The rules apply to the whole organization, so a facility-limited account cannot set them. */
  async save(actor: Principal, input: LeaveTypeInput, meta: RequestMeta) {
    const organizationId = this.access.organization(actor);
    if (actor.scope.facilityId) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Leave types are set for the whole organization.',
      });
    }
    const code = input.name
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/_+$/, '');
    const data = {
      defaultDays: input.defaultDays ?? null,
      categories: input.categories,
      paid: input.paid,
      active: input.active,
      updatedById: actor.userId,
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.leaveTypeSetting.upsert({
        where: { organizationId_code: { organizationId, code } },
        create: { organizationId, code, ...data },
        update: data,
      });
      await this.access.record(
        actor,
        'leave_type.saved',
        'leave_type',
        code,
        { organizationId, facilityId: null },
        meta,
        tx,
      );
    });
    return { code };
  }
}
