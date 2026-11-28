import {
  Body,
  Controller,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Permission } from '@carenest/permissions';
import {
  acknowledgeEscalationSchema,
  type AcknowledgeEscalationInput,
  amendRecordSchema,
  type AmendRecordInput,
  clinicalReportQuerySchema,
  type ClinicalReportQuery,
  correctVitalsSchema,
  type CorrectVitalsInput,
  createAllergySchema,
  type CreateAllergyInput,
  createEscalationSchema,
  type CreateEscalationInput,
  createLabSchema,
  type CreateLabInput,
  createRecordSchema,
  type CreateRecordInput,
  createThresholdSchema,
  type CreateThresholdInput,
  createVitalsSchema,
  type CreateVitalsInput,
  escalationQuerySchema,
  type EscalationQuery,
  labCancelSchema,
  type LabCancelInput,
  labCollectSchema,
  type LabCollectInput,
  labQuerySchema,
  type LabQuery,
  labResultSchema,
  type LabResultInput,
  labReviewSchema,
  type LabReviewInput,
  noKnownAllergiesSchema,
  type NoKnownAllergiesInput,
  recordQuerySchema,
  type RecordQuery,
  resolveEscalationSchema,
  type ResolveEscalationInput,
  reviewRecordSchema,
  type ReviewRecordInput,
  signRecordSchema,
  type SignRecordInput,
  updateAllergySchema,
  type UpdateAllergyInput,
  updateRecordSchema,
  type UpdateRecordInput,
  vitalQuerySchema,
  type VitalQuery,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { CareAccess } from '../care/common.js';
import { HealthRecordsService } from './health.service.js';
import { LabsService } from './labs.service.js';
import { OverviewService } from './overview.service.js';
import { RecordsService } from './records.service.js';
import { KIND_RULES } from './rules.js';

type Id = string;

/** Any permission that reads, or writes, some kind of record. The service narrows by kind. */
const READ = [...new Set(Object.values(KIND_RULES).map((rule) => rule.read))] as [
  Permission,
  ...Permission[],
];
const WRITE = [...new Set(Object.values(KIND_RULES).flatMap((rule) => rule.write))] as [
  Permission,
  ...Permission[],
];
const ESCALATIONS = ['clinical_escalations.create', 'clinical_escalations.respond'] as const;
const CLINICAL = [...READ, 'vitals.read'] as [Permission, ...Permission[]];

@ApiTags('clinical records')
@Controller('clinical')
export class RecordsController {
  constructor(private readonly service: RecordsService) {}

  @RequirePermission(...READ)
  @Get('records')
  list(
    @Query(new ZodPipe(recordQuerySchema)) query: RecordQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission(...READ)
  @Get('records/:id')
  detail(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.detail(actor, id);
  }

  @RequirePermission(...WRITE)
  @Post('residents/:id/records')
  @ApiZodBody(createRecordSchema)
  create(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(createRecordSchema)) body: CreateRecordInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.create(actor, body, id, meta);
  }

  @RequirePermission(...WRITE)
  @Put('records/:id')
  @ApiZodBody(updateRecordSchema)
  update(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateRecordSchema)) body: UpdateRecordInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.update(actor, id, body, meta);
  }

  @RequirePermission(...WRITE)
  @Post('records/:id/sign')
  @HttpCode(200)
  @ApiZodBody(signRecordSchema)
  sign(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(signRecordSchema)) body: SignRecordInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.sign(actor, id, body, meta);
  }

  @RequirePermission(...WRITE)
  @Post('records/:id/amendments')
  @ApiZodBody(amendRecordSchema)
  amend(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(amendRecordSchema)) body: AmendRecordInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.amend(actor, id, body, meta);
  }

  @RequirePermission('medical_history.manage')
  @Post('records/:id/review')
  @HttpCode(200)
  @ApiZodBody(reviewRecordSchema)
  review(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(reviewRecordSchema)) body: ReviewRecordInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.review(actor, id, body, meta);
  }
}

@ApiTags('clinical health')
@Controller('clinical')
export class HealthRecordsController {
  constructor(private readonly service: HealthRecordsService) {}

  @RequirePermission('allergies.read')
  @Get('residents/:id/allergies')
  allergies(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.allergies(actor, id);
  }

  @RequirePermission('allergies.manage')
  @Post('residents/:id/allergies')
  @ApiZodBody(createAllergySchema)
  addAllergy(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(createAllergySchema)) body: CreateAllergyInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addAllergy(actor, id, body, meta);
  }

  @RequirePermission('allergies.manage')
  @Post('residents/:id/allergies/none-known')
  @HttpCode(200)
  @ApiZodBody(noKnownAllergiesSchema)
  noneKnown(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(noKnownAllergiesSchema)) body: NoKnownAllergiesInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.confirmNoKnownAllergies(actor, id, body, meta);
  }

  @RequirePermission('allergies.manage')
  @Patch('allergies/:id')
  @ApiZodBody(updateAllergySchema)
  updateAllergy(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateAllergySchema)) body: UpdateAllergyInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateAllergy(actor, id, body, meta);
  }

  @RequirePermission('vitals.read')
  @Get('vitals')
  vitals(
    @Query(new ZodPipe(vitalQuerySchema)) query: VitalQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.vitals(actor, query);
  }

  @RequirePermission('vitals.create')
  @Post('residents/:id/vitals')
  @ApiZodBody(createVitalsSchema)
  addVitals(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(createVitalsSchema)) body: CreateVitalsInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addVitals(actor, id, body, meta);
  }

  @RequirePermission('vitals.create')
  @Post('vitals/:id/corrections')
  @ApiZodBody(correctVitalsSchema)
  correctVitals(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(correctVitalsSchema)) body: CorrectVitalsInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.correctVitals(actor, id, body, meta);
  }

  @RequirePermission('vitals.read')
  @Get('thresholds')
  thresholds(@CurrentPrincipal() actor: Principal) {
    return this.service.thresholds(actor);
  }

  @RequirePermission('vitals.create')
  @Post('thresholds')
  @ApiZodBody(createThresholdSchema)
  propose(
    @Body(new ZodPipe(createThresholdSchema)) body: CreateThresholdInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.proposeThreshold(actor, body, meta);
  }

  @RequirePermission('clinical_thresholds.approve')
  @Post('thresholds/:id/approve')
  @HttpCode(200)
  approve(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.decideThreshold(actor, id, 'approve', meta);
  }

  @RequirePermission('clinical_thresholds.approve')
  @Post('thresholds/:id/retire')
  @HttpCode(200)
  retire(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.decideThreshold(actor, id, 'retire', meta);
  }

  @RequirePermission(...ESCALATIONS)
  @Get('escalations')
  escalations(
    @Query(new ZodPipe(escalationQuerySchema)) query: EscalationQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.escalations(actor, query);
  }

  @RequirePermission('clinical_escalations.create')
  @Post('escalations')
  @ApiZodBody(createEscalationSchema)
  escalate(
    @Body(new ZodPipe(createEscalationSchema)) body: CreateEscalationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.escalate(actor, body, meta);
  }

  @RequirePermission('clinical_escalations.respond')
  @Post('escalations/:id/acknowledgement')
  @HttpCode(200)
  @ApiZodBody(acknowledgeEscalationSchema)
  acknowledge(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(acknowledgeEscalationSchema)) body: AcknowledgeEscalationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.acknowledge(actor, id, body, meta);
  }

  @RequirePermission('clinical_escalations.respond')
  @Post('escalations/:id/resolution')
  @HttpCode(200)
  @ApiZodBody(resolveEscalationSchema)
  resolve(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(resolveEscalationSchema)) body: ResolveEscalationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.resolve(actor, id, body, meta);
  }
}

@ApiTags('laboratory')
@Controller('clinical/labs')
export class LabsController {
  constructor(private readonly service: LabsService) {}

  @RequirePermission('lab_requests.read')
  @Get()
  list(@Query(new ZodPipe(labQuerySchema)) query: LabQuery, @CurrentPrincipal() actor: Principal) {
    return this.service.list(actor, query);
  }

  @RequirePermission('lab_requests.manage')
  @Post()
  @ApiZodBody(createLabSchema)
  create(
    @Body(new ZodPipe(createLabSchema)) body: CreateLabInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.create(actor, body, meta);
  }

  @RequirePermission('lab_requests.read')
  @Post(':id/collection')
  @HttpCode(200)
  @ApiZodBody(labCollectSchema)
  collect(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(labCollectSchema)) body: LabCollectInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.collect(actor, id, body, meta);
  }

  @RequirePermission('lab_requests.manage')
  @Post(':id/results')
  @ApiZodBody(labResultSchema)
  result(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(labResultSchema)) body: LabResultInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addResult(actor, id, body, meta);
  }

  @RequirePermission('lab_requests.manage')
  @Post(':id/review')
  @HttpCode(200)
  @ApiZodBody(labReviewSchema)
  review(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(labReviewSchema)) body: LabReviewInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.review(actor, id, body, meta);
  }

  @RequirePermission('lab_requests.manage')
  @Post(':id/cancellation')
  @HttpCode(200)
  @ApiZodBody(labCancelSchema)
  cancel(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(labCancelSchema)) body: LabCancelInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.cancel(actor, id, body, meta);
  }
}

@ApiTags('clinical overview')
@Controller('clinical')
export class OverviewController {
  constructor(private readonly service: OverviewService) {}

  @RequirePermission(...CLINICAL)
  @Get('summary')
  summary(@CurrentPrincipal() actor: Principal) {
    return this.service.summary(actor);
  }

  @RequirePermission(...CLINICAL)
  @Get('residents/:id/timeline')
  timeline(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.timeline(actor, id);
  }

  @RequirePermission('reports.read')
  @Get('reports')
  report(
    @Query(new ZodPipe(clinicalReportQuerySchema)) query: ClinicalReportQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    // A report needs both reporting and clinical access.
    this.service.assertReporter(actor);
    return this.service.report(actor, query);
  }
}

@Module({
  controllers: [RecordsController, HealthRecordsController, LabsController, OverviewController],
  providers: [CareAccess, RecordsService, HealthRecordsService, LabsService, OverviewService],
})
export class ClinicalModule {}
