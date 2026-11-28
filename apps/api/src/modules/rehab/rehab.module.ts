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
  activateRehabPlanSchema,
  type ActivateRehabPlanInput,
  assignEquipmentSchema,
  type AssignEquipmentInput,
  closeRehabPlanSchema,
  type CloseRehabPlanInput,
  createRehabPlanSchema,
  type CreateRehabPlanInput,
  createSessionSchema,
  type CreateSessionInput,
  equipmentQuerySchema,
  type EquipmentQuery,
  rehabPlanQuerySchema,
  type RehabPlanQuery,
  rehabProgressSchema,
  type RehabProgressInput,
  returnEquipmentSchema,
  type ReturnEquipmentInput,
  sessionOutcomeSchema,
  type SessionOutcomeInput,
  therapySessionQuerySchema,
  type TherapySessionQuery,
  updateRehabPlanSchema,
  type UpdateRehabPlanInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { CareAccess } from '../care/common.js';
import { RehabService } from './rehab.service.js';

type Id = string;

@ApiTags('rehabilitation')
@Controller('rehab')
export class RehabController {
  constructor(private readonly service: RehabService) {}

  @RequirePermission('rehabilitation.read')
  @Get('summary')
  summary(@CurrentPrincipal() actor: Principal) {
    return this.service.summary(actor);
  }

  @RequirePermission('rehabilitation.read')
  @Get('plans')
  plans(
    @Query(new ZodPipe(rehabPlanQuerySchema)) query: RehabPlanQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.plans(actor, query);
  }

  @RequirePermission('rehabilitation.read')
  @Get('plans/:id')
  plan(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.plan(actor, id);
  }

  @RequirePermission('rehabilitation.manage')
  @Post('plans')
  @ApiZodBody(createRehabPlanSchema)
  create(
    @Body(new ZodPipe(createRehabPlanSchema)) body: CreateRehabPlanInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createPlan(actor, body, meta);
  }

  @RequirePermission('rehabilitation.manage')
  @Put('plans/:id')
  @ApiZodBody(updateRehabPlanSchema)
  update(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateRehabPlanSchema)) body: UpdateRehabPlanInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updatePlan(actor, id, body, meta);
  }

  @RequirePermission('rehabilitation.manage')
  @Post('plans/:id/activation')
  @HttpCode(200)
  @ApiZodBody(activateRehabPlanSchema)
  activate(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(activateRehabPlanSchema)) body: ActivateRehabPlanInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.activatePlan(actor, id, body, meta);
  }

  @RequirePermission('rehabilitation.manage')
  @Post('plans/:id/closure')
  @HttpCode(200)
  @ApiZodBody(closeRehabPlanSchema)
  close(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(closeRehabPlanSchema)) body: CloseRehabPlanInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.closePlan(actor, id, body, meta);
  }

  @RequirePermission('rehabilitation.manage')
  @Post('goals/:id/progress')
  @ApiZodBody(rehabProgressSchema)
  progress(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(rehabProgressSchema)) body: RehabProgressInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.progress(actor, id, body, meta);
  }

  @RequirePermission('rehabilitation.read')
  @Get('sessions')
  sessions(
    @Query(new ZodPipe(therapySessionQuerySchema)) query: TherapySessionQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.sessions(actor, query);
  }

  @RequirePermission('rehabilitation.manage')
  @Post('sessions')
  @ApiZodBody(createSessionSchema)
  book(
    @Body(new ZodPipe(createSessionSchema)) body: CreateSessionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createSession(actor, body, meta);
  }

  @RequirePermission('rehabilitation.manage')
  @Post('sessions/:id/outcome')
  @HttpCode(200)
  @ApiZodBody(sessionOutcomeSchema)
  outcome(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(sessionOutcomeSchema)) body: SessionOutcomeInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.recordOutcome(actor, id, body, meta);
  }

  @RequirePermission('rehabilitation.read')
  @Get('equipment')
  equipment(
    @Query(new ZodPipe(equipmentQuerySchema)) query: EquipmentQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.equipment(actor, query);
  }

  @RequirePermission('rehabilitation.manage')
  @Post('equipment')
  @ApiZodBody(assignEquipmentSchema)
  assign(
    @Body(new ZodPipe(assignEquipmentSchema)) body: AssignEquipmentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.assign(actor, body, meta);
  }

  @RequirePermission('rehabilitation.manage')
  @Post('equipment/:id/return')
  @HttpCode(200)
  @ApiZodBody(returnEquipmentSchema)
  giveBack(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(returnEquipmentSchema)) body: ReturnEquipmentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.giveBack(actor, id, body, meta);
  }
}

@Module({ controllers: [RehabController], providers: [CareAccess, RehabService] })
export class RehabModule {}
