import { Injectable, type OnModuleInit } from '@nestjs/common';
import { PERMISSIONS, ROLE_DETAILS, ROLE_PERMISSIONS, ROLES } from '@carenest/permissions';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

/**
 * Mirrors `@carenest/permissions` into the database at start-up. Code is the source of truth;
 * manual changes to these tables are overwritten.
 */
@Injectable()
export class RoleSyncService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit(): Promise<void> {
    await this.sync();
  }

  async sync(): Promise<void> {
    await this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('carenest.role_sync'))`;
        await tx.permission.createMany({
          data: PERMISSIONS.map((key) => ({ key })),
          skipDuplicates: true,
        });
        await tx.permission.deleteMany({ where: { key: { notIn: [...PERMISSIONS] } } });
        for (const key of ROLES) {
          const { label } = ROLE_DETAILS[key];
          await tx.role.upsert({ where: { key }, create: { key, label }, update: { label } });
          const granted = [...ROLE_PERMISSIONS[key]];
          await tx.rolePermission.deleteMany({
            where: { roleKey: key, permissionKey: { notIn: granted } },
          });
          await tx.rolePermission.createMany({
            data: granted.map((permissionKey) => ({ roleKey: key, permissionKey })),
            skipDuplicates: true,
          });
        }
      },
      { timeout: 20_000 },
    );
  }
}
