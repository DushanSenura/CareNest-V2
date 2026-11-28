import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import {
  adjustStockSchema,
  type AdjustStockInput,
  administerSchema,
  type AdministerInput,
  administrationQuerySchema,
  type AdministrationQuery,
  amendPrescriptionSchema,
  type AmendPrescriptionInput,
  batchQuerySchema,
  type BatchQuery,
  cancelRequestSchema,
  type CancelRequestInput,
  clinicalReportQuerySchema,
  type ClinicalReportQuery,
  correctAdministrationSchema,
  type CorrectAdministrationInput,
  createMedicationSchema,
  type CreateMedicationInput,
  createPrescriptionSchema,
  type CreatePrescriptionInput,
  dispenseRequestQuerySchema,
  type DispenseRequestQuery,
  dispenseRequestSchema,
  type DispenseRequestInput,
  dispenseSchema,
  type DispenseInput,
  dispensingQuerySchema,
  type DispensingQuery,
  disposeStockSchema,
  type DisposeStockInput,
  medicationQuerySchema,
  type MedicationQuery,
  movementQuerySchema,
  type MovementQuery,
  prescriptionActionSchema,
  type PrescriptionActionInput,
  prescriptionNoteSchema,
  type PrescriptionNoteInput,
  prescriptionQuerySchema,
  type PrescriptionQuery,
  prescriptionReviewSchema,
  type PrescriptionReviewInput,
  prescriptionStatusSchema,
  type PrescriptionStatusInput,
  receiveStockSchema,
  type ReceiveStockInput,
  reorderLevelSchema,
  type ReorderLevelInput,
  returnMedicationSchema,
  type ReturnMedicationInput,
  scheduleQuerySchema,
  type ScheduleQuery,
  transferStockSchema,
  type TransferStockInput,
  updateMedicationSchema,
  type UpdateMedicationInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { CareAccess } from '../care/common.js';
import { AdministrationService } from './administration.service.js';
import { MedicationAccess } from './common.js';
import { DispensingService } from './dispensing.service.js';
import { MedicationOverviewService } from './overview.service.js';
import { PrescriptionsService } from './prescriptions.service.js';
import { StockService } from './stock.service.js';

type Id = string;
const KEY = 'idempotency-key';
/** Documents the header that makes a critical operation safe to repeat. */
const Idempotent = () =>
  ApiHeader({ name: 'Idempotency-Key', required: true, description: 'Unique per intended action' });

@ApiTags('medication stock')
@Controller('medication')
export class StockController {
  constructor(private readonly service: StockService) {}

  @RequirePermission('medication_stock.read', 'medications.dispense')
  @Get('catalogue')
  medications(
    @Query(new ZodPipe(medicationQuerySchema)) query: MedicationQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.medications(actor, query);
  }

  @RequirePermission('medications.dispense')
  @Post('catalogue')
  @ApiZodBody(createMedicationSchema)
  create(
    @Body(new ZodPipe(createMedicationSchema)) body: CreateMedicationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createMedication(actor, body, meta);
  }

  @RequirePermission('medications.dispense')
  @Patch('catalogue/:id')
  @ApiZodBody(updateMedicationSchema)
  update(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateMedicationSchema)) body: UpdateMedicationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateMedication(actor, id, body, meta);
  }

  @RequirePermission('medication_stock.read')
  @Get('stock')
  levels(@CurrentPrincipal() actor: Principal) {
    return this.service.levels(actor);
  }

  @RequirePermission('medication_stock.manage')
  @Put('stock/reorder-level')
  @ApiZodBody(reorderLevelSchema)
  reorder(
    @Body(new ZodPipe(reorderLevelSchema)) body: ReorderLevelInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.setReorderLevel(actor, body, meta);
  }

  @RequirePermission('medication_stock.manage')
  @Get('destinations')
  destinations(@CurrentPrincipal() actor: Principal) {
    return this.service.destinations(actor);
  }

  @RequirePermission('medication_stock.read')
  @Get('batches')
  batches(
    @Query(new ZodPipe(batchQuerySchema)) query: BatchQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.batches(actor, query);
  }

  @RequirePermission('medication_stock.read')
  @Get('movements')
  movements(
    @Query(new ZodPipe(movementQuerySchema)) query: MovementQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.movements(actor, query);
  }

  @RequirePermission('medication_stock.manage')
  @Post('batches')
  @Idempotent()
  @ApiZodBody(receiveStockSchema)
  receive(
    @Body(new ZodPipe(receiveStockSchema)) body: ReceiveStockInput,
    @Headers(KEY) key: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.receive(actor, body, key, meta);
  }

  @RequirePermission('medication_stock.manage')
  @Post('batches/:id/adjustment')
  @Idempotent()
  @ApiZodBody(adjustStockSchema)
  adjust(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(adjustStockSchema)) body: AdjustStockInput,
    @Headers(KEY) key: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.adjust(actor, id, body, key, meta);
  }

  @RequirePermission('medication_stock.manage')
  @Post('batches/:id/disposal')
  @Idempotent()
  @ApiZodBody(disposeStockSchema)
  dispose(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(disposeStockSchema)) body: DisposeStockInput,
    @Headers(KEY) key: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.dispose(actor, id, body, key, meta);
  }

  @RequirePermission('medication_stock.manage')
  @Post('batches/:id/transfer')
  @Idempotent()
  @ApiZodBody(transferStockSchema)
  transfer(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(transferStockSchema)) body: TransferStockInput,
    @Headers(KEY) key: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.transfer(actor, id, body, key, meta);
  }
}

@ApiTags('prescriptions')
@Controller('medication/prescriptions')
export class PrescriptionsController {
  constructor(private readonly service: PrescriptionsService) {}

  @RequirePermission('medications.read')
  @Get()
  list(
    @Query(new ZodPipe(prescriptionQuerySchema)) query: PrescriptionQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('medications.prescribe')
  @Get('choices')
  choices(@CurrentPrincipal() actor: Principal) {
    return this.service.catalogue(actor);
  }

  @RequirePermission('medications.read')
  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.detail(actor, id);
  }

  @RequirePermission('medications.prescribe')
  @Post()
  @ApiZodBody(createPrescriptionSchema)
  create(
    @Body(new ZodPipe(createPrescriptionSchema)) body: CreatePrescriptionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.create(actor, body, meta);
  }

  @RequirePermission('medications.prescribe')
  @Post(':id/amendments')
  @ApiZodBody(amendPrescriptionSchema)
  amend(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(amendPrescriptionSchema)) body: AmendPrescriptionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.amend(actor, id, body, meta);
  }

  @RequirePermission('medications.prescribe')
  @Post(':id/status')
  @HttpCode(200)
  @ApiZodBody(prescriptionStatusSchema)
  status(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(prescriptionStatusSchema)) body: PrescriptionStatusInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.setStatus(actor, id, body, meta);
  }

  @RequirePermission('medications.dispense')
  @Post(':id/verification')
  @HttpCode(200)
  @ApiZodBody(prescriptionActionSchema)
  verify(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(prescriptionActionSchema)) body: PrescriptionActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.verify(actor, id, body, meta);
  }

  @RequirePermission('medications.review')
  @Post(':id/queries')
  @ApiZodBody(prescriptionNoteSchema)
  query(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(prescriptionNoteSchema)) body: PrescriptionNoteInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.query(actor, id, body, meta);
  }

  @RequirePermission('medications.prescribe')
  @Post(':id/answers')
  @ApiZodBody(prescriptionNoteSchema)
  answer(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(prescriptionNoteSchema)) body: PrescriptionNoteInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.answer(actor, id, body, meta);
  }

  @RequirePermission('medications.review')
  @Post(':id/reviews')
  @ApiZodBody(prescriptionReviewSchema)
  review(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(prescriptionReviewSchema)) body: PrescriptionReviewInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.review(actor, id, body, meta);
  }
}

@ApiTags('dispensing')
@Controller('medication')
export class DispensingController {
  constructor(private readonly service: DispensingService) {}

  @RequirePermission('medications.read')
  @Get('requests')
  requests(
    @Query(new ZodPipe(dispenseRequestQuerySchema)) query: DispenseRequestQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.requests(actor, query);
  }

  @RequirePermission('medications.administer', 'medications.prescribe')
  @Post('requests')
  @ApiZodBody(dispenseRequestSchema)
  request(
    @Body(new ZodPipe(dispenseRequestSchema)) body: DispenseRequestInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.request(actor, body, meta);
  }

  @RequirePermission('medications.administer', 'medications.prescribe', 'medications.dispense')
  @Post('requests/:id/cancellation')
  @HttpCode(200)
  @ApiZodBody(cancelRequestSchema)
  cancel(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(cancelRequestSchema)) body: CancelRequestInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.cancel(actor, id, body, meta);
  }

  @RequirePermission('medications.read')
  @Get('dispensings')
  dispensings(
    @Query(new ZodPipe(dispensingQuerySchema)) query: DispensingQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.dispensings(actor, query);
  }

  @RequirePermission('medications.dispense')
  @Post('dispensings')
  @Idempotent()
  @ApiZodBody(dispenseSchema)
  dispense(
    @Body(new ZodPipe(dispenseSchema)) body: DispenseInput,
    @Headers(KEY) key: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.dispense(actor, body, key, meta);
  }

  @RequirePermission('medications.dispense')
  @Post('dispensings/:id/returns')
  @Idempotent()
  @ApiZodBody(returnMedicationSchema)
  giveBack(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(returnMedicationSchema)) body: ReturnMedicationInput,
    @Headers(KEY) key: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.giveBack(actor, id, body, key, meta);
  }
}

@ApiTags('medication administration')
@Controller('medication')
export class AdministrationController {
  constructor(
    private readonly service: AdministrationService,
    private readonly overview: MedicationOverviewService,
  ) {}

  @RequirePermission('medications.read')
  @Get('schedule')
  schedule(
    @Query(new ZodPipe(scheduleQuerySchema)) query: ScheduleQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.schedule(actor, query);
  }

  @RequirePermission('medications.read')
  @Get('administrations')
  list(
    @Query(new ZodPipe(administrationQuerySchema)) query: AdministrationQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('medications.administer')
  @Post('administrations')
  @Idempotent()
  @ApiZodBody(administerSchema)
  administer(
    @Body(new ZodPipe(administerSchema)) body: AdministerInput,
    @Headers(KEY) key: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.administer(actor, body, key, meta);
  }

  @RequirePermission('medications.administer')
  @Post('administrations/:id/corrections')
  @Idempotent()
  @ApiZodBody(correctAdministrationSchema)
  correct(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(correctAdministrationSchema)) body: CorrectAdministrationInput,
    @Headers(KEY) key: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.correct(actor, id, body, key, meta);
  }

  @RequirePermission('medications.read', 'medication_stock.read')
  @Get('summary')
  summary(@CurrentPrincipal() actor: Principal) {
    return this.overview.summary(actor);
  }

  @RequirePermission('medications.read', 'medication_stock.read')
  @Get('reports')
  report(
    @Query(new ZodPipe(clinicalReportQuerySchema)) query: ClinicalReportQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.overview.report(actor, query);
  }

  @RequirePermission('reports.export')
  @Post('reports/export')
  @HttpCode(200)
  @ApiZodBody(clinicalReportQuerySchema)
  export(
    @Body(new ZodPipe(clinicalReportQuerySchema)) body: ClinicalReportQuery,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    // An export needs both exporting and stock access.
    return this.overview.export(actor, body, meta);
  }
}

@Module({
  controllers: [
    StockController,
    PrescriptionsController,
    DispensingController,
    AdministrationController,
  ],
  providers: [
    CareAccess,
    MedicationAccess,
    StockService,
    PrescriptionsService,
    DispensingService,
    AdministrationService,
    MedicationOverviewService,
  ],
})
export class MedicationModule {}
