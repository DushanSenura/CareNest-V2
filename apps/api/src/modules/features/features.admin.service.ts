import { Injectable, NotFoundException } from '@nestjs/common';
import {
  FEATURE_KEYS,
  type FeatureKey,
  FEATURES,
  type FeatureState,
  resolveFeature,
} from '@carenest/permissions';
import type {
  FeatureChange,
  FeatureItem,
  FeaturesView,
  PlatformFeaturesView,
} from '@carenest/types';
import type {
  FeatureChoiceInput,
  PlanFeaturesInput,
  PlatformFeatureInput,
} from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { facilityScope } from '../../common/security/scope.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { organizationOf } from '../residents/facility.js';
import { FeatureService } from './feature.service.js';

const PLATFORM = 'platform';

const item = (key: FeatureKey): FeatureItem => {
  const definition = FEATURES[key];
  const needed: readonly string[] = ('dependsOn' in definition && definition.dependsOn) || [];
  return {
    key,
    label: definition.label,
    description: definition.description,
    needs: needed.map((other) => FEATURES[other as FeatureKey].label),
  };
};

@Injectable()
export class FeaturesAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly features: FeatureService,
  ) {}

  async platform(): Promise<PlatformFeaturesView> {
    const { platform } = await this.features.settings({ organizationId: null, facilityId: null });
    const plans = await this.prisma.subscriptionPlan.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true, excludedFeatures: true },
    });
    return {
      features: FEATURE_KEYS.map((key) => ({ ...item(key), state: platform[key] ?? 'ON' })),
      plans: plans.map(({ excludedFeatures, ...plan }) => ({
        ...plan,
        excluded: excludedFeatures,
      })),
    };
  }

  async setPlatform(
    actor: Principal,
    feature: FeatureKey,
    { state }: PlatformFeatureInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await this.write(tx, actor, feature, PLATFORM, {}, state);
      await this.record(tx, actor, meta, feature, { state, place: 'platform' });
    });
    this.features.forget();
    return this.platform();
  }

  async setPlan(actor: Principal, planId: string, input: PlanFeaturesInput, meta: RequestMeta) {
    const excludedFeatures = [...new Set(input.excluded)];
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.subscriptionPlan.updateMany({
        where: { id: planId },
        data: { excludedFeatures },
      });
      if (!changed.count) throw new NotFoundException('Plan not found.');
      await this.audit.record(
        {
          category: 'PLATFORM',
          action: 'feature.plan_changed',
          resourceType: 'feature',
          resourceId: planId,
          severity: 'WARNING',
          ...this.audit.actor(actor),
          metadata: { excluded: excludedFeatures.join(','), place: 'plan' },
        },
        meta,
        tx,
      );
    });
    this.features.forget();
    return this.platform();
  }

  async view(actor: Principal, asked?: string): Promise<FeaturesView> {
    const organizationId = organizationOf(actor);
    const facilityId = await this.facility(actor, asked);
    const settings = await this.features.settings({ organizationId, facilityId });
    const own = facilityId ? settings.facility : settings.organization;
    return {
      facilityId,
      features: FEATURE_KEYS.map((key) => ({
        ...item(key),
        choice: (own[key] as 'ON' | 'OFF' | undefined) ?? null,
        ...resolveFeature(key, settings),
      })),
    };
  }

  async choose(
    actor: Principal,
    feature: FeatureKey,
    { facilityId: asked, choice }: FeatureChoiceInput,
    meta: RequestMeta,
  ) {
    const organizationId = organizationOf(actor);
    const facilityId = await this.facility(actor, asked);
    const target = facilityId ?? organizationId;
    await this.prisma.$transaction(async (tx) => {
      if (choice === 'INHERIT') {
        await tx.featureFlag.deleteMany({ where: { feature, target } });
      } else {
        await this.write(tx, actor, feature, target, { organizationId, facilityId }, choice);
      }
      await this.record(
        tx,
        actor,
        meta,
        feature,
        { state: choice, place: facilityId ? 'facility' : 'organization' },
        { organizationId, facilityId },
      );
    });
    this.features.forget();
    return this.view(actor, facilityId ?? undefined);
  }

  /** Changes come from the audit log, so the history cannot be edited. */
  async history(actor: Principal): Promise<FeatureChange[]> {
    const rows = await this.prisma.auditLog.findMany({
      where: {
        resourceType: 'feature',
        ...(actor.role === 'SUPER_ADMIN'
          ? { organizationId: null }
          : {
              organizationId: organizationOf(actor),
              ...(actor.scope.facilityId ? { facilityId: actor.scope.facilityId } : {}),
            }),
      },
      orderBy: { sequence: 'desc' },
      take: 50,
    });
    const people = await this.prisma.user.findMany({
      where: { id: { in: rows.flatMap((row) => row.actorId ?? []) } },
      select: { id: true, firstName: true, lastName: true },
    });
    const names = new Map(
      people.map((person) => [person.id, `${person.firstName} ${person.lastName}`]),
    );
    return rows.map((row) => {
      const data = row.metadata as { state?: string; place?: string; excluded?: string };
      const known = FEATURES[row.resourceId as FeatureKey]?.label;
      return {
        id: row.id,
        occurredAt: row.occurredAt.toISOString(),
        actor: (row.actorId && names.get(row.actorId)) || null,
        feature: known ?? 'Subscription plan',
        change:
          data.place === 'plan'
            ? `plan excludes: ${data.excluded || 'nothing'}`
            : `${data.place}: ${(data.state ?? '').toLowerCase().replace('_', ' ')}`,
      };
    });
  }

  /**
   * The facility being configured. Someone confined to a facility may only configure that one;
   * anyone else chooses within their organization, or none for the organization itself.
   */
  private async facility(actor: Principal, asked?: string): Promise<string | null> {
    const id = asked ?? actor.scope.facilityId;
    if (!id) return null;
    const found = await this.prisma.facility.findFirst({
      where: { AND: [facilityScope(actor), { id }] },
      select: { id: true },
    });
    if (!found) throw new NotFoundException('Facility not found.');
    return found.id;
  }

  private write(
    tx: Prisma.TransactionClient,
    actor: Principal,
    feature: string,
    target: string,
    place: { organizationId?: string; facilityId?: string | null },
    state: FeatureState,
  ) {
    return tx.featureFlag.upsert({
      where: { feature_target: { feature, target } },
      create: { feature, target, ...place, state, updatedById: actor.userId },
      update: { state, updatedById: actor.userId },
    });
  }

  private record(
    tx: Prisma.TransactionClient,
    actor: Principal,
    meta: RequestMeta,
    feature: string,
    metadata: { state: string; place: string },
    where: { organizationId?: string; facilityId?: string | null } = {},
  ) {
    return this.audit.record(
      {
        category: 'ORGANIZATION',
        action: 'feature.changed',
        resourceType: 'feature',
        resourceId: feature,
        severity: 'WARNING',
        ...this.audit.actor(actor),
        ...where,
        metadata,
      },
      meta,
      tx,
    );
  }
}
