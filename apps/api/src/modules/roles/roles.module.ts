import { Controller, Get, Module } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../../common/security/decorators.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

/** Read-only: grants are defined in code. */
@ApiTags('roles and permissions')
@RequirePermission('staff.manage', 'admin_accounts.manage')
@Controller()
export class RolesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('roles')
  async roles() {
    const roles = await this.prisma.role.findMany({
      orderBy: { key: 'asc' },
      include: { permissions: { orderBy: { permissionKey: 'asc' } } },
    });
    return roles.map(({ key, label, permissions }) => ({
      key,
      label,
      permissions: permissions.map((grant) => grant.permissionKey),
    }));
  }

  @Get('permissions')
  async permissions() {
    const rows = await this.prisma.permission.findMany({ orderBy: { key: 'asc' } });
    return rows.map((row) => row.key);
  }
}

@Module({ controllers: [RolesController] })
export class RolesModule {}
