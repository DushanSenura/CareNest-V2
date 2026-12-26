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
  callSchema,
  type CallInput,
  closeVisitSchema,
  type CloseVisitInput,
  createVisitSchema,
  type CreateVisitInput,
  decideVisitSchema,
  type DecideVisitInput,
  deliverySchema,
  type DeliveryInput,
  handOverSchema,
  type HandOverInput,
  liftRestrictionSchema,
  type LiftRestrictionInput,
  paginationQuerySchema,
  type PaginationQuery,
  receptionQuerySchema,
  type ReceptionQuery,
  visitActionSchema,
  type VisitActionInput,
  visitorRestrictionSchema,
  type VisitorRestrictionInput,
  visitQuerySchema,
  type VisitQuery,
  dateRangeSchema,
  type DateRange,
  updateVisitorSchema,
  type UpdateVisitorInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { CareAccess } from '../care/common.js';
import { ReceptionService } from './reception.service.js';
import { VisitsService } from './visits.service.js';

type Id = string;

@ApiTags('visits')
@Controller('visits')
export class VisitsController {
  constructor(private readonly service: VisitsService) {}

  @RequirePermission('visitors.read', 'visitors.manage')
  @Get('report')
  report(
    @Query(new ZodPipe(dateRangeSchema)) query: DateRange,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.report(actor, query);
  }

  @RequirePermission('visitors.read', 'visitors.manage')
  @Get('options')
  options(@CurrentPrincipal() actor: Principal) {
    return this.service.options(actor);
  }

  @RequirePermission('visitors.read', 'visitors.manage')
  @Get()
  list(
    @Query(new ZodPipe(visitQuerySchema)) query: VisitQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('visitors.manage')
  @Post()
  @ApiZodBody(createVisitSchema)
  create(
    @Body(new ZodPipe(createVisitSchema)) body: CreateVisitInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.create(actor, body, meta);
  }

  @RequirePermission('visitors.manage')
  @Post(':id/decision')
  @HttpCode(200)
  @ApiZodBody(decideVisitSchema)
  decide(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(decideVisitSchema)) body: DecideVisitInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.decide(actor, id, body, meta);
  }

  @RequirePermission('visitors.manage')
  @Post(':id/check-in')
  @HttpCode(200)
  @ApiZodBody(visitActionSchema)
  checkIn(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(visitActionSchema)) body: VisitActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.checkIn(actor, id, body.version, meta);
  }

  @RequirePermission('visitors.manage')
  @Post(':id/check-out')
  @HttpCode(200)
  @ApiZodBody(visitActionSchema)
  checkOut(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(visitActionSchema)) body: VisitActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.checkOut(actor, id, body.version, meta);
  }

  @RequirePermission('visitors.manage')
  @Post(':id/closure')
  @HttpCode(200)
  @ApiZodBody(closeVisitSchema)
  close(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(closeVisitSchema)) body: CloseVisitInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.close(actor, id, body, meta);
  }
}

@ApiTags('visitors')
@Controller('visitors')
export class VisitorsController {
  constructor(private readonly service: VisitsService) {}

  @RequirePermission('visitors.manage')
  @Put(':id')
  @ApiZodBody(updateVisitorSchema)
  update(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateVisitorSchema)) body: UpdateVisitorInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateVisitor(actor, id, body, meta);
  }

  @RequirePermission('visitors.read', 'visitors.manage')
  @Get()
  list(
    @Query(new ZodPipe(paginationQuerySchema)) query: PaginationQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.visitors(actor, query);
  }

  @RequirePermission('visitors.manage', 'residents.update', 'care_plans.review')
  @Post(':id/restrictions')
  @ApiZodBody(visitorRestrictionSchema)
  restrict(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(visitorRestrictionSchema)) body: VisitorRestrictionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.restrict(actor, id, body, meta);
  }

  /** Whoever can add a restriction at the desk cannot also remove it there. */
  @RequirePermission('residents.update', 'care_plans.review')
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
}

@ApiTags('reception')
@Controller('reception')
export class ReceptionController {
  constructor(private readonly service: ReceptionService) {}

  @RequirePermission('visitors.read', 'visitors.manage')
  @Get('summary')
  summary(@CurrentPrincipal() actor: Principal) {
    return this.service.summary(actor);
  }

  @RequirePermission('visitors.manage')
  @Get('calls')
  calls(
    @Query(new ZodPipe(receptionQuerySchema)) query: ReceptionQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.calls(actor, query);
  }

  @RequirePermission('visitors.manage')
  @Post('calls')
  @ApiZodBody(callSchema)
  logCall(
    @Body(new ZodPipe(callSchema)) body: CallInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.logCall(actor, body, meta);
  }

  @RequirePermission('visitors.manage')
  @Post('calls/:id/follow-up')
  @HttpCode(200)
  followUp(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.followUp(actor, id, meta);
  }

  @RequirePermission('visitors.manage')
  @Get('deliveries')
  deliveries(
    @Query(new ZodPipe(receptionQuerySchema)) query: ReceptionQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.deliveries(actor, query);
  }

  @RequirePermission('visitors.manage')
  @Post('deliveries')
  @ApiZodBody(deliverySchema)
  receive(
    @Body(new ZodPipe(deliverySchema)) body: DeliveryInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.receive(actor, body, meta);
  }

  @RequirePermission('visitors.manage')
  @Post('deliveries/:id/handover')
  @HttpCode(200)
  @ApiZodBody(handOverSchema)
  handOver(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(handOverSchema)) body: HandOverInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.handOver(actor, id, body.handedTo, meta);
  }
}

@Module({
  controllers: [VisitsController, VisitorsController, ReceptionController],
  providers: [CareAccess, VisitsService, ReceptionService],
})
export class VisitorsModule {}
