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
  assignResponderSchema,
  type AssignResponderInput,
  clinicalReportQuerySchema,
  type ClinicalReportQuery,
  completeActionSchema,
  type CompleteActionInput,
  createIncidentSchema,
  type CreateIncidentInput,
  emergencyInstructionSchema,
  type EmergencyInstructionInput,
  emergencyNoteSchema,
  type EmergencyNoteInput,
  emergencyQuerySchema,
  type EmergencyQuery,
  emergencyReviewSchema,
  type EmergencyReviewInput,
  emergencyStatusSchema,
  type EmergencyStatusInput,
  escalateEmergencySchema,
  type EscalateEmergencyInput,
  incidentActionSchema,
  type IncidentActionInput,
  incidentNoteSchema,
  type IncidentNoteInput,
  incidentQuerySchema,
  type IncidentQuery,
  incidentReviewSchema,
  type IncidentReviewInput,
  raiseEmergencySchema,
  type RaiseEmergencyInput,
  reopenIncidentSchema,
  type ReopenIncidentInput,
  resolveIncidentSchema,
  type ResolveIncidentInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { CareAccess } from '../care/common.js';
import { EmergenciesService } from './emergencies.service.js';
import { IncidentsService } from './incidents.service.js';
import { StaffDirectory } from './staff.js';

type Id = string;

@ApiTags('incidents')
@Controller('incidents')
export class IncidentsController {
  constructor(private readonly service: IncidentsService) {}

  @RequirePermission('incidents.read')
  @Get()
  list(
    @Query(new ZodPipe(incidentQuerySchema)) query: IncidentQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('incidents.read')
  @Get('report')
  report(
    @Query(new ZodPipe(clinicalReportQuerySchema)) query: ClinicalReportQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.report(actor, query);
  }

  @RequirePermission('reports.export')
  @Post('report/export')
  @HttpCode(200)
  @ApiZodBody(clinicalReportQuerySchema)
  export(
    @Body(new ZodPipe(clinicalReportQuerySchema)) body: ClinicalReportQuery,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    // An export needs both exporting and incident access.
    return this.service.export(actor, body, meta);
  }

  @RequirePermission('incidents.read')
  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.detail(actor, id);
  }

  @RequirePermission('incidents.review')
  @Get(':id/assignees')
  assignees(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.assignees(actor, id);
  }

  @RequirePermission('incidents.create')
  @Post()
  @ApiZodBody(createIncidentSchema)
  create(
    @Body(new ZodPipe(createIncidentSchema)) body: CreateIncidentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.create(actor, body, meta);
  }

  @RequirePermission('incidents.create', 'incidents.review')
  @Post(':id/notes')
  @ApiZodBody(incidentNoteSchema)
  note(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(incidentNoteSchema)) body: IncidentNoteInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.note(actor, id, body, meta);
  }

  @RequirePermission('incidents.review')
  @Post(':id/review')
  @HttpCode(200)
  @ApiZodBody(incidentReviewSchema)
  review(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(incidentReviewSchema)) body: IncidentReviewInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.review(actor, id, body, meta);
  }

  @RequirePermission('incidents.review')
  @Post(':id/actions')
  @ApiZodBody(incidentActionSchema)
  addAction(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(incidentActionSchema)) body: IncidentActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addAction(actor, id, body, meta);
  }

  @RequirePermission('incidents.read')
  @Post('actions/:id/completion')
  @HttpCode(200)
  @ApiZodBody(completeActionSchema)
  complete(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(completeActionSchema)) body: CompleteActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.completeAction(actor, id, body, meta);
  }

  @RequirePermission('incidents.review')
  @Post(':id/resolution')
  @HttpCode(200)
  @ApiZodBody(resolveIncidentSchema)
  resolve(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(resolveIncidentSchema)) body: ResolveIncidentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.resolve(actor, id, body, meta);
  }

  @RequirePermission('incidents.review')
  @Post(':id/reopening')
  @HttpCode(200)
  @ApiZodBody(reopenIncidentSchema)
  reopen(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(reopenIncidentSchema)) body: ReopenIncidentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.reopen(actor, id, body, meta);
  }
}

@ApiTags('emergencies')
@Controller('emergencies')
export class EmergenciesController {
  constructor(private readonly service: EmergenciesService) {}

  @RequirePermission('emergencies.raise')
  @Get()
  list(
    @Query(new ZodPipe(emergencyQuerySchema)) query: EmergencyQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('emergencies.raise')
  @Get('active')
  active(@CurrentPrincipal() actor: Principal) {
    return this.service.active(actor);
  }

  @RequirePermission('emergencies.raise')
  @Get('options')
  options(@CurrentPrincipal() actor: Principal) {
    return this.service.options(actor);
  }

  @RequirePermission('emergencies.raise')
  @Get('instructions')
  instructions(@CurrentPrincipal() actor: Principal) {
    return this.service.instructions(actor);
  }

  @RequirePermission('emergencies.manage')
  @Put('instructions')
  @ApiZodBody(emergencyInstructionSchema)
  saveInstructions(
    @Body(new ZodPipe(emergencyInstructionSchema)) body: EmergencyInstructionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.saveInstructions(actor, body, meta);
  }

  @RequirePermission('emergencies.raise')
  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.detail(actor, id);
  }

  @RequirePermission('emergencies.raise')
  @Post()
  @ApiZodBody(raiseEmergencySchema)
  raise(
    @Body(new ZodPipe(raiseEmergencySchema)) body: RaiseEmergencyInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.raise(actor, body, meta);
  }

  @RequirePermission('emergencies.respond')
  @Post(':id/acknowledgement')
  @HttpCode(200)
  acknowledge(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.acknowledge(actor, id, meta);
  }

  @RequirePermission('emergencies.raise')
  @Post(':id/status')
  @HttpCode(200)
  @ApiZodBody(emergencyStatusSchema)
  status(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(emergencyStatusSchema)) body: EmergencyStatusInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.setStatus(actor, id, body, meta);
  }

  @RequirePermission('emergencies.raise')
  @Post(':id/escalation')
  @HttpCode(200)
  @ApiZodBody(escalateEmergencySchema)
  escalate(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(escalateEmergencySchema)) body: EscalateEmergencyInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.escalate(actor, id, body, meta);
  }

  @RequirePermission('emergencies.manage')
  @Post(':id/responders')
  @ApiZodBody(assignResponderSchema)
  assign(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(assignResponderSchema)) body: AssignResponderInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.assign(actor, id, body, meta);
  }

  @RequirePermission('emergencies.raise')
  @Post(':id/notes')
  @ApiZodBody(emergencyNoteSchema)
  note(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(emergencyNoteSchema)) body: EmergencyNoteInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.note(actor, id, body, meta);
  }

  @RequirePermission('emergencies.manage')
  @Post(':id/review')
  @HttpCode(200)
  @ApiZodBody(emergencyReviewSchema)
  review(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(emergencyReviewSchema)) body: EmergencyReviewInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.review(actor, id, body, meta);
  }
}

@Module({
  controllers: [IncidentsController, EmergenciesController],
  providers: [CareAccess, StaffDirectory, IncidentsService, EmergenciesService],
})
export class IncidentsModule {}
