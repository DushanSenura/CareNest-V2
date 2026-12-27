/** Which optional features apply to a place. Read on every request, so briefly cached. */
import { Injectable } from '@nestjs/common';
import {
  disabledPermissions,
  type FeatureSettings,
  type FeatureState,
  isFeature,
  type Permission,
} from '@carenest/permissions';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

/** How long another instance may keep applying the previous choice. */
const CACHE_MS = 15_000;

interface Place {
  organizationId: string | null;
  facilityId: string | null;
}

@Injectable()
export class FeatureService {
  private readonly cache = new Map<string, { at: number; value: Set<Permission> }>();

  constructor(private readonly prisma: PrismaService) {}

  async settings({ organizationId, facilityId }: Place): Promise<FeatureSettings> {
    const targets = ['platform', organizationId, facilityId].filter((id): id is string => !!id);
    const flags = await this.prisma.featureFlag.findMany({ where: { target: { in: targets } } });
    const of = (target: string | null) =>
      Object.fromEntries(
        flags
          .filter((flag) => flag.target === target && isFeature(flag.feature))
          .map((flag) => [flag.feature, flag.state as FeatureState]),
      );
    const subscription = organizationId
      ? await this.prisma.organizationSubscription.findFirst({
          where: { organizationId, supersededAt: null, status: { not: 'CANCELLED' } },
          select: { plan: { select: { excludedFeatures: true } } },
        })
      : null;
    return {
      platform: of('platform'),
      planExcludes: subscription?.plan.excludedFeatures ?? [],
      organization: of(organizationId),
      facility: of(facilityId),
    };
  }

  /** The permissions switched off for people working in this place. */
  async disabled(place: Place): Promise<Set<Permission>> {
    // Platform administrators belong to no organization and are never restricted.
    if (!place.organizationId) return new Set();
    const key = `${place.organizationId}:${place.facilityId ?? ''}`;
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;
    const value = disabledPermissions(await this.settings(place));
    this.cache.set(key, { at: Date.now(), value });
    return value;
  }

  async allowed(granted: Set<Permission>, place: Place): Promise<Set<Permission>> {
    const off = await this.disabled(place);
    return off.size ? new Set([...granted].filter((permission) => !off.has(permission))) : granted;
  }

  forget(): void {
    this.cache.clear();
  }
}
