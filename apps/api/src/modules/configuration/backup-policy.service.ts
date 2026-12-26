/** How often the backup service runs and how long it keeps files. It does the work itself. */
import { ConflictException, Injectable } from '@nestjs/common';
import type { BackupPolicyView } from '@carenest/types';
import { type BackupPolicyInput, backupPolicyDefaults } from '@carenest/validation';
import { versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';

export const BACKUP_POLICY_KEY = 'backup_policy';

@Injectable()
export class BackupPolicyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async read(): Promise<BackupPolicyView> {
    const row = await this.prisma.platformSetting.findUnique({
      where: { key: BACKUP_POLICY_KEY },
    });
    return {
      ...backupPolicyDefaults,
      ...(row?.value as object | undefined),
      version: row?.version ?? 0,
    };
  }

  async update(actor: Principal, { version, ...value }: BackupPolicyInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      if (version === 0) {
        await tx.platformSetting.create({
          data: { key: BACKUP_POLICY_KEY, value, updatedById: actor.userId },
        });
      } else {
        const changed = await tx.platformSetting.updateMany({
          where: { key: BACKUP_POLICY_KEY, version },
          data: { value, updatedById: actor.userId, version: { increment: 1 } },
        });
        if (changed.count !== 1) throw new ConflictException(versionConflict());
      }
      await this.audit.record(
        {
          category: 'PLATFORM',
          action: 'platform.backup_policy_changed',
          resourceType: 'setting',
          resourceId: BACKUP_POLICY_KEY,
          severity: 'WARNING',
          ...this.audit.actor(actor),
          metadata: value,
        },
        meta,
        tx,
      );
    });
    return this.read();
  }

  /**
   * Tells platform administrators when the last backup failed or none has succeeded for two
   * periods. Silent on an installation that has never run a backup.
   */
  async warnIfOverdue(now = new Date()): Promise<boolean> {
    const last = await this.prisma.backupJob.findFirst({ orderBy: { startedAt: 'desc' } });
    if (!last) return false;
    const good = await this.prisma.backupJob.findFirst({
      where: { status: 'SUCCEEDED' },
      orderBy: { startedAt: 'desc' },
    });
    const { everyHours } = await this.read();
    const stale = !good || now.getTime() - good.startedAt.getTime() > 2 * everyHours * 3_600_000;
    if (last.status !== 'FAILED' && !stale) return false;
    const watchers = await this.prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        assignments: {
          some: {
            organizationId: null,
            role: { permissions: { some: { permissionKey: 'platform.monitor' } } },
          },
        },
      },
      select: { id: true },
    });
    const ids = watchers.map((row) => row.id);
    const waiting = await this.notifications.pending(ids, 'backups');
    await this.notifications.send({
      userIds: ids.filter((id) => !waiting.has(id)),
      category: 'ALERT',
      title: last.status === 'FAILED' ? 'The last backup failed' : 'Backups are overdue',
      path: 'backups',
    });
    return true;
  }
}
