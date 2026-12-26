/**
 * Refuses an upload that would pass the plan's storage allowance. It reads the announced size, so
 * it runs before the file is received. Reading and every other action are never affected.
 */
import {
  type CanActivate,
  ConflictException,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/security/principal.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { storageLimit, storageUsed } from './storage-usage.js';

@Injectable()
export class StorageQuotaGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const organizationId = request.principal?.scope.organizationId;
    if (!organizationId || !request.headers['content-type']?.startsWith('multipart/')) return true;
    const limit = await storageLimit(this.prisma, organizationId);
    if (limit === null) return true;
    const incoming = Number(request.headers['content-length'] ?? 0);
    if ((await storageUsed(this.prisma, organizationId)) + incoming > limit) {
      throw new ConflictException({
        code: 'PLAN_LIMIT_REACHED',
        message: 'The storage included in the subscription is full. Existing files stay available.',
      });
    }
    return true;
  }
}
