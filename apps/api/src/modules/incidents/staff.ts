/** Which active colleagues at a facility hold a permission. */
import { Injectable } from '@nestjs/common';
import type { Permission } from '@carenest/permissions';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

interface Place {
  organizationId: string;
  facilityId: string;
}

@Injectable()
export class StaffDirectory {
  constructor(private readonly prisma: PrismaService) {}

  where(
    organizationId: string,
    facilityId: string | null,
    permission: Permission,
  ): Prisma.UserWhereInput {
    return {
      status: 'ACTIVE',
      assignments: {
        some: {
          organizationId,
          ...(facilityId ? { OR: [{ facilityId: null }, { facilityId }] } : {}),
          role: { permissions: { some: { permissionKey: permission } } },
        },
      },
    };
  }

  async has(place: Place, userId: string, permission: Permission): Promise<boolean> {
    const count = await this.prisma.user.count({
      where: {
        AND: [{ id: userId }, this.where(place.organizationId, place.facilityId, permission)],
      },
    });
    return count > 0;
  }
}
