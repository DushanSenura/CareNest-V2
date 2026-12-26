/** Choices an organization makes for itself: branding, regional defaults and optional features. */
import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { OrganizationSettingsView } from '@carenest/types';
import type { OrganizationSettingsInput } from '@carenest/validation';
import { versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { rule } from '../care/common.js';
import { inspectFile } from '../documents/files.js';
import { invalid } from '../hr/common.js';
import { organizationOf } from '../residents/facility.js';
import { storageLimit, storageUsed } from './storage-usage.js';

@Injectable()
export class OrganizationSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  /** Changing the organization's own choices needs a role over the whole of it. */
  private whole(actor: Principal): string {
    if (actor.scope.facilityId) {
      throw rule('ORGANIZATION_ONLY', 'Only an organization administrator changes these.');
    }
    return organizationOf(actor);
  }

  async read(actor: Principal): Promise<OrganizationSettingsView> {
    const id = organizationOf(actor);
    const organization = await this.prisma.organization.findUniqueOrThrow({
      where: { id },
      include: { settings: true },
    });
    const { settings } = organization;
    return {
      organization: organization.name,
      displayName: settings?.displayName ?? null,
      hasLogo: !!settings?.logoKey,
      defaultTimezone: settings?.defaultTimezone ?? null,
      offlineCare: settings?.offlineCare ?? false,
      carePlanSecondReview: settings?.carePlanSecondReview ?? false,
      version: settings?.version ?? 0,
      storage: {
        usedBytes: await storageUsed(this.prisma, id),
        limitBytes: await storageLimit(this.prisma, id),
      },
    };
  }

  async update(
    actor: Principal,
    { version, ...input }: OrganizationSettingsInput,
    meta: RequestMeta,
  ) {
    const organizationId = this.whole(actor);
    const data = { ...input, updatedById: actor.userId };
    await this.prisma.$transaction(async (tx) => {
      if (version === 0) {
        const made = await tx.organizationSettings.createMany({
          data: { organizationId, ...data },
          skipDuplicates: true,
        });
        if (!made.count) throw new ConflictException(versionConflict());
      } else {
        const changed = await tx.organizationSettings.updateMany({
          where: { organizationId, version },
          data: { ...data, version: { increment: 1 } },
        });
        if (changed.count !== 1) throw new ConflictException(versionConflict());
      }
      await this.record(actor, 'organization.settings_changed', meta, {
        offlineCare: input.offlineCare,
        carePlanSecondReview: input.carePlanSecondReview,
      });
    });
    return this.read(actor);
  }

  async setLogo(
    actor: Principal,
    file: { originalname: string; buffer: Buffer },
    meta: RequestMeta,
  ) {
    const organizationId = this.whole(actor);
    const { mimeType } = inspectFile(file.buffer, file.originalname);
    await this.storage.assertClean(file.buffer);
    if (!mimeType.startsWith('image/')) throw invalid('file', 'Choose a PNG or JPEG picture.');
    const key = `logos/${organizationId}/${randomUUID()}`;
    await this.storage.put(key, file.buffer, mimeType).catch(() => {
      throw new ServiceUnavailableException('Files cannot be stored right now.');
    });
    const before = await this.prisma.organizationSettings.findUnique({
      where: { organizationId },
    });
    const logo = { logoKey: key, logoType: mimeType, updatedById: actor.userId };
    await this.prisma.organizationSettings.upsert({
      where: { organizationId },
      create: { organizationId, ...logo },
      update: { ...logo, version: { increment: 1 } },
    });
    await this.record(actor, 'organization.logo_set', meta);
    if (before?.logoKey) await this.storage.remove(before.logoKey).catch(() => undefined);
    return this.read(actor);
  }

  async logo(actor: Principal) {
    const row = await this.prisma.organizationSettings.findUnique({
      where: { organizationId: organizationOf(actor) },
    });
    if (!row?.logoKey || !row.logoType) throw new NotFoundException('No logo.');
    return { stream: await this.storage.get(row.logoKey), mimeType: row.logoType };
  }

  private record(
    actor: Principal,
    action: string,
    meta: RequestMeta,
    metadata?: Record<string, boolean>,
  ) {
    const organizationId = organizationOf(actor);
    return this.audit.record(
      {
        category: 'ORGANIZATION',
        action,
        resourceType: 'organization',
        resourceId: organizationId,
        organizationId,
        ...this.audit.actor(actor),
        metadata,
      },
      meta,
    );
  }
}
