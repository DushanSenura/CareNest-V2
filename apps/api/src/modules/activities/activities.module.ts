import {
  Body,
  Controller,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  activityProfileSchema,
  type ActivityProfileInput,
  activityQuerySchema,
  type ActivityQuery,
  activityRestrictionSchema,
  type ActivityRestrictionInput,
  closeActivitySchema,
  type CloseActivityInput,
  createActivitySchema,
  type CreateActivityInput,
  dateRangeSchema,
  type DateRange,
  enrolSchema,
  type EnrolInput,
  liftRestrictionSchema,
  type LiftRestrictionInput,
  participationSchema,
  type ParticipationInput,
  updateActivitySchema,
  type UpdateActivityInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { CareAccess } from '../care/common.js';
import { ActivitiesService } from './activities.service.js';

type Id = string;

@ApiTags('activities')
@Controller('activities')
export class ActivitiesController {
  constructor(private readonly service: ActivitiesService) {}

  @RequirePermission('activities.read', 'activities.manage')
  @Get('options')
  options(@CurrentPrincipal() actor: Principal) {
    return this.service.options(actor);
  }

  @RequirePermission('activities.read', 'activities.manage')
  @Get('report')
  report(
    @Query(new ZodPipe(dateRangeSchema)) query: DateRange,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.report(actor, query);
  }

  @RequirePermission('activities.read', 'activities.manage')
  @Get('residents/:id/profile')
  profile(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.profile(actor, id);
  }

  @RequirePermission('activities.manage')
  @Put('residents/:id/profile')
  @ApiZodBody(activityProfileSchema)
  saveProfile(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(activityProfileSchema)) body: ActivityProfileInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.saveProfile(actor, id, body, meta);
  }

  /** Restrictions are clinical decisions. */
  @RequirePermission('care_plans.review', 'medical_history.manage')
  @Post('residents/:id/restrictions')
  @ApiZodBody(activityRestrictionSchema)
  restrict(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(activityRestrictionSchema)) body: ActivityRestrictionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.restrict(actor, id, body, meta);
  }

  @RequirePermission('care_plans.review', 'medical_history.manage')
  @Post('restrictions/:id/lift')
  @HttpCode(200)
  @ApiZodBody(liftRestrictionSchema)
  lift(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(liftRestrictionSchema)) body: LiftRestrictionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.lift(actor, id, body.note, meta);
  }

  @RequirePermission('activities.read', 'activities.manage')
  @Get()
  list(
    @Query(new ZodPipe(activityQuerySchema)) query: ActivityQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('activities.read', 'activities.manage')
  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.detail(actor, id);
  }

  @RequirePermission('activities.manage')
  @Post()
  @ApiZodBody(createActivitySchema)
  create(
    @Body(new ZodPipe(createActivitySchema)) body: CreateActivityInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.create(actor, body, meta);
  }

  @RequirePermission('activities.manage')
  @Put(':id')
  @ApiZodBody(updateActivitySchema)
  update(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateActivitySchema)) body: UpdateActivityInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.update(actor, id, body, meta);
  }

  @RequirePermission('activities.manage')
  @Post(':id/closure')
  @HttpCode(200)
  @ApiZodBody(closeActivitySchema)
  close(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(closeActivitySchema)) body: CloseActivityInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.close(actor, id, body, meta);
  }

  @RequirePermission('activities.manage')
  @Post(':id/participants')
  @ApiZodBody(enrolSchema)
  enrol(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(enrolSchema)) body: EnrolInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.enrol(actor, id, body, meta);
  }

  @RequirePermission('activities.manage')
  @Put(':id/participants/:residentId')
  @ApiZodBody(participationSchema)
  participation(
    @Param('id', ParseUUIDPipe) id: Id,
    @Param('residentId', ParseUUIDPipe) residentId: Id,
    @Body(new ZodPipe(participationSchema)) body: ParticipationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.participation(actor, id, residentId, body, meta);
  }
}

@Module({
  controllers: [ActivitiesController],
  providers: [CareAccess, ActivitiesService],
})
export class ActivitiesModule {}
