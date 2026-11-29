import {
  Body,
  Controller,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  cancelConsultationSchema,
  type CancelConsultationInput,
  completeConsultationSchema,
  type CompleteConsultationInput,
  consultationConsentSchema,
  type ConsultationConsentInput,
  consultationQuerySchema,
  type ConsultationQuery,
  consultationStatusSchema,
  type ConsultationStatusInput,
  createConsultationSchema,
  type CreateConsultationInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { CareAccess } from '../care/common.js';
import { FamilyAccess } from '../family/access.js';
import { StaffDirectory } from '../incidents/staff.js';
import { ConsultationsService } from './consultations.service.js';
import { VideoProviders } from './video.js';

type Id = string;

@ApiTags('telemedicine')
@Controller('consultations')
export class ConsultationsController {
  constructor(private readonly service: ConsultationsService) {}

  @RequirePermission('telemedicine.manage')
  @Get('options')
  options(@CurrentPrincipal() actor: Principal) {
    return this.service.options(actor);
  }

  @RequirePermission('telemedicine.read')
  @Get()
  list(
    @Query(new ZodPipe(consultationQuerySchema)) query: ConsultationQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('telemedicine.manage')
  @Post()
  @ApiZodBody(createConsultationSchema)
  create(
    @Body(new ZodPipe(createConsultationSchema)) body: CreateConsultationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.create(actor, body, meta);
  }

  @RequirePermission('telemedicine.manage', 'telemedicine.consult')
  @Post(':id/consent')
  @HttpCode(200)
  @ApiZodBody(consultationConsentSchema)
  consent(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(consultationConsentSchema)) body: ConsultationConsentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.consent(actor, id, body.consentBy, body.version, meta);
  }

  @RequirePermission('telemedicine.manage', 'telemedicine.consult')
  @Post(':id/status')
  @HttpCode(200)
  @ApiZodBody(consultationStatusSchema)
  move(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(consultationStatusSchema)) body: ConsultationStatusInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.move(actor, id, body, meta);
  }

  @RequirePermission('telemedicine.consult')
  @Post(':id/completion')
  @HttpCode(200)
  @ApiZodBody(completeConsultationSchema)
  complete(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(completeConsultationSchema)) body: CompleteConsultationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.complete(actor, id, body, meta);
  }

  @RequirePermission('telemedicine.manage', 'telemedicine.consult')
  @Post(':id/cancellation')
  @HttpCode(200)
  @ApiZodBody(cancelConsultationSchema)
  cancel(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(cancelConsultationSchema)) body: CancelConsultationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.cancel(actor, id, body.reason, body.version, meta);
  }
}

@Module({
  controllers: [ConsultationsController],
  providers: [ConsultationsService, CareAccess, StaffDirectory, FamilyAccess, VideoProviders],
})
export class TelemedicineModule {}
