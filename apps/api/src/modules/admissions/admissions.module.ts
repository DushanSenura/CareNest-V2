import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  admitSchema,
  type AdmitInput,
  applicationActionSchema,
  type ApplicationActionInput,
  applicationQuerySchema,
  type ApplicationQuery,
  assessmentSchema,
  type AssessmentInput,
  createApplicationSchema,
  type CreateApplicationInput,
  createEnquirySchema,
  type CreateEnquiryInput,
  decisionSchema,
  type DecisionInput,
  removeContactSchema,
  enquiryQuerySchema,
  type EnquiryQuery,
  updateApplicationSchema,
  type UpdateApplicationInput,
  updateEnquirySchema,
  type UpdateEnquiryInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { AllocationsService } from '../accommodation/allocations.service.js';
import { FamilyModule } from '../family/family.module.js';
import { AdmissionsService } from './admissions.service.js';
import { RegistrationController } from './registration.controller.js';
import { RegistrationService } from './registration.service.js';

@ApiTags('admissions')
@Controller('admissions')
export class AdmissionsController {
  constructor(private readonly service: AdmissionsService) {}

  @RequirePermission('admissions.read', 'admission_enquiries.manage')
  @Get('enquiries')
  enquiries(
    @Query(new ZodPipe(enquiryQuerySchema)) query: EnquiryQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.listEnquiries(actor, query);
  }

  @RequirePermission('admission_enquiries.manage')
  @Post('enquiries')
  @ApiZodBody(createEnquirySchema)
  createEnquiry(
    @Body(new ZodPipe(createEnquirySchema)) body: CreateEnquiryInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createEnquiry(actor, body, meta);
  }

  @RequirePermission('admission_enquiries.manage')
  @Patch('enquiries/:id')
  @ApiZodBody(updateEnquirySchema)
  updateEnquiry(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updateEnquirySchema)) body: UpdateEnquiryInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateEnquiry(actor, id, body, meta);
  }

  @RequirePermission('admissions.read')
  @Get('applications')
  list(
    @Query(new ZodPipe(applicationQuerySchema)) query: ApplicationQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('admissions.read')
  @Get('applications/:id')
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() actor: Principal) {
    return this.service.detail(actor, id);
  }

  @RequirePermission('admissions.create')
  @Post('applications')
  @ApiZodBody(createApplicationSchema)
  create(
    @Body(new ZodPipe(createApplicationSchema)) body: CreateApplicationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.create(actor, body, meta);
  }

  @RequirePermission('admissions.create')
  @Patch('applications/:id')
  @ApiZodBody(updateApplicationSchema)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updateApplicationSchema)) body: UpdateApplicationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.update(actor, id, body, meta);
  }

  @RequirePermission('admissions.create')
  @Post('applications/:id/submit')
  @HttpCode(200)
  @ApiZodBody(applicationActionSchema)
  submit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(applicationActionSchema)) body: ApplicationActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.submit(actor, id, body, meta);
  }

  /** Drafts and withdrawn applications can be deleted; everything else is kept. */
  @RequirePermission('residents.register')
  @Delete('applications/:id')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodPipe(removeContactSchema)) query: { version: number },
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.remove(actor, id, query.version, meta);
  }

  @RequirePermission('assessments.create')
  @Post('applications/:id/assessments')
  @ApiZodBody(assessmentSchema)
  assess(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(assessmentSchema)) body: AssessmentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.assess(actor, id, body, meta);
  }

  @RequirePermission('admissions.approve')
  @Post('applications/:id/approve')
  @HttpCode(200)
  @ApiZodBody(applicationActionSchema)
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(applicationActionSchema)) body: ApplicationActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.approve(actor, id, body, meta);
  }

  @RequirePermission('admissions.approve')
  @Post('applications/:id/reject')
  @HttpCode(200)
  @ApiZodBody(decisionSchema)
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(decisionSchema)) body: DecisionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.reject(actor, id, body, meta);
  }

  @RequirePermission('admissions.create')
  @Post('applications/:id/withdraw')
  @HttpCode(200)
  @ApiZodBody(decisionSchema)
  withdraw(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(decisionSchema)) body: DecisionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.withdraw(actor, id, body, meta);
  }

  @RequirePermission('admissions.approve')
  @Post('applications/:id/admit')
  @HttpCode(200)
  @ApiZodBody(admitSchema)
  admit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(admitSchema)) body: AdmitInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.admit(actor, id, body, meta);
  }
}

@Module({
  imports: [FamilyModule],
  controllers: [AdmissionsController, RegistrationController],
  providers: [AdmissionsService, RegistrationService, AllocationsService],
})
export class AdmissionsModule {}
