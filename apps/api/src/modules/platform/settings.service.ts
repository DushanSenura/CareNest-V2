import { ConflictException, Injectable } from '@nestjs/common';
import type { PlatformNotice, PlatformSetting } from '@carenest/types';
import {
  PLATFORM_SETTING_KEYS,
  type PlatformSettingKey,
  type UpdateSettingInput,
} from '@carenest/validation';
import { versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';

interface Value {
  enabled: boolean;
  message: string;
}

const OFF: Value = { enabled: false, message: '' };

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get(key: PlatformSettingKey): Promise<PlatformSetting> {
    const row = await this.prisma.platformSetting.findUnique({ where: { key } });
    const value = (row?.value as Value | undefined) ?? OFF;
    return {
      key,
      enabled: value.enabled,
      message: value.message,
      version: row?.version ?? 0,
      updatedAt: row?.updatedAt.toISOString() ?? null,
    };
  }

  list(): Promise<PlatformSetting[]> {
    return Promise.all(PLATFORM_SETTING_KEYS.map((key) => this.get(key)));
  }

  async notice(): Promise<PlatformNotice> {
    const [maintenance, announcement] = await Promise.all([
      this.get('maintenance'),
      this.get('announcement'),
    ]);
    return {
      maintenance: maintenance.enabled ? maintenance.message : null,
      announcement: announcement.enabled ? announcement.message : null,
    };
  }

  async update(
    actor: Principal,
    key: PlatformSettingKey,
    { version, ...value }: UpdateSettingInput,
    meta: RequestMeta,
  ): Promise<PlatformSetting> {
    await this.prisma.$transaction(async (tx) => {
      if (version === 0) {
        // A concurrent first save fails on the primary key and is reported as a conflict.
        await tx.platformSetting.create({ data: { key, value, updatedById: actor.userId } });
      } else {
        const updated = await tx.platformSetting.updateMany({
          where: { key, version },
          data: { value, updatedById: actor.userId, version: { increment: 1 } },
        });
        if (updated.count !== 1) throw new ConflictException(versionConflict());
      }
      await this.audit.record(
        {
          category: 'PLATFORM',
          action: 'platform.setting_changed',
          resourceType: 'setting',
          resourceId: key,
          severity: key === 'maintenance' ? 'CRITICAL' : 'INFO',
          ...this.audit.actor(actor),
          metadata: { enabled: value.enabled },
        },
        meta,
        tx,
      );
    });
    return this.get(key);
  }
}
