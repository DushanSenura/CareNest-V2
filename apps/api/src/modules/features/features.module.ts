import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { FeatureKey } from '@carenest/permissions';
import {
  type FeatureChoiceInput,
  featureChoiceSchema,
  featureKeySchema,
  type FeatureQuery,
  featureQuerySchema,
  type PlanFeaturesInput,
  planFeaturesSchema,
  type PlatformFeatureInput,
  platformFeatureSchema,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { FeaturesAdminService } from './features.admin.service.js';

@ApiTags('features')
@RequirePermission('platform_settings.manage')
@Controller('platform/features')
export class PlatformFeaturesController {
  constructor(private readonly service: FeaturesAdminService) {}

  @Get()
  read() {
    return this.service.platform();
  }

  @Get('history')
  history(@CurrentPrincipal() actor: Principal) {
    return this.service.history(actor);
  }

  @Put('plans/:planId')
  @ApiZodBody(planFeaturesSchema)
  setPlan(
    @Param('planId', ParseUUIDPipe) planId: string,
    @Body(new ZodPipe(planFeaturesSchema)) body: PlanFeaturesInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.setPlan(actor, planId, body, meta);
  }

  @Put(':feature')
  @ApiZodBody(platformFeatureSchema)
  set(
    @Param('feature', new ZodPipe(featureKeySchema)) feature: FeatureKey,
    @Body(new ZodPipe(platformFeatureSchema)) body: PlatformFeatureInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.setPlatform(actor, feature, body, meta);
  }
}

@ApiTags('features')
@RequirePermission('facilities.manage')
@Controller('features')
export class FeaturesController {
  constructor(private readonly service: FeaturesAdminService) {}

  @Get()
  read(
    @Query(new ZodPipe(featureQuerySchema)) query: FeatureQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.view(actor, query.facilityId);
  }

  @Get('history')
  history(@CurrentPrincipal() actor: Principal) {
    return this.service.history(actor);
  }

  @Put(':feature')
  @ApiZodBody(featureChoiceSchema)
  choose(
    @Param('feature', new ZodPipe(featureKeySchema)) feature: FeatureKey,
    @Body(new ZodPipe(featureChoiceSchema)) body: FeatureChoiceInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.choose(actor, feature, body, meta);
  }
}

@Module({
  controllers: [PlatformFeaturesController, FeaturesController],
  providers: [FeaturesAdminService],
})
export class FeaturesModule {}
