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
  UploadedFile,
} from '@nestjs/common';
import { ApiTags, ApiConsumes } from '@nestjs/swagger';
import {
  answerRequestSchema,
  type AnswerRequestInput,
  assetQuerySchema,
  type AssetQuery,
  completeWorkOrderSchema,
  type CompleteWorkOrderInput,
  createAssetSchema,
  type CreateAssetInput,
  createContractorSchema,
  type CreateContractorInput,
  createScheduleSchema,
  type CreateScheduleInput,
  createWorkOrderSchema,
  type CreateWorkOrderInput,
  dateRangeSchema,
  type DateRange,
  maintenanceQuerySchema,
  type MaintenanceQuery,
  maintenanceRequestSchema,
  type MaintenanceRequestInput,
  retireAssetSchema,
  type RetireAssetInput,
  transferAssetSchema,
  type TransferAssetInput,
  updateAssetSchema,
  type UpdateAssetInput,
  updateContractorSchema,
  type UpdateContractorInput,
  updateScheduleSchema,
  type UpdateScheduleInput,
  updateWorkOrderSchema,
  type UpdateWorkOrderInput,
  verifyWorkOrderSchema,
  type VerifyWorkOrderInput,
  workOrderCostSchema,
  type WorkOrderCostInput,
  workOrderQuerySchema,
  type WorkOrderQuery,
  workOrderStepSchema,
  type WorkOrderStepInput,
  archiveDocumentSchema,
  type ArchiveDocumentInput,
  recordDocumentSchema,
  type RecordDocumentInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { CareAccess } from '../care/common.js';
import { attachment, requireFile, SingleFile } from '../../common/upload.js';
import type { RecordFile } from '../documents/record-documents.js';
import { StaffDirectory } from '../incidents/staff.js';
import { AssetsService } from './assets.service.js';
import { WorkService } from './work.service.js';

type Id = string;

@ApiTags('assets')
@Controller('assets')
export class AssetsController {
  constructor(private readonly service: AssetsService) {}

  @RequirePermission('assets.read', 'assets.manage')
  @Get('documents/:id/download')
  downloadDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.downloadDocument(actor, id, meta).then(attachment);
  }

  @RequirePermission('assets.manage')
  @Post('documents/:id/archive')
  @HttpCode(200)
  @ApiZodBody(archiveDocumentSchema)
  archiveDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(archiveDocumentSchema)) body: ArchiveDocumentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.archiveDocument(actor, id, body.reason, meta);
  }

  @RequirePermission('assets.manage')
  @Post(':id/documents')
  @ApiConsumes('multipart/form-data')
  @SingleFile()
  addDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: RecordFile | undefined,
    @Body(new ZodPipe(recordDocumentSchema)) body: RecordDocumentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addDocument(actor, id, body.title, requireFile(file), meta);
  }

  @RequirePermission('assets.read', 'assets.manage')
  @Get()
  list(
    @Query(new ZodPipe(assetQuerySchema)) query: AssetQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('assets.read', 'assets.manage')
  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.detail(actor, id);
  }

  @RequirePermission('assets.manage')
  @Post()
  @ApiZodBody(createAssetSchema)
  create(
    @Body(new ZodPipe(createAssetSchema)) body: CreateAssetInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.create(actor, body, meta);
  }

  @RequirePermission('assets.manage')
  @Put(':id')
  @ApiZodBody(updateAssetSchema)
  update(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateAssetSchema)) body: UpdateAssetInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.update(actor, id, body, meta);
  }

  @RequirePermission('assets.manage')
  @Post(':id/transfer')
  @HttpCode(200)
  @ApiZodBody(transferAssetSchema)
  transfer(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(transferAssetSchema)) body: TransferAssetInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.transfer(actor, id, body, meta);
  }

  @RequirePermission('assets.manage')
  @Post(':id/retirement')
  @HttpCode(200)
  @ApiZodBody(retireAssetSchema)
  retire(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(retireAssetSchema)) body: RetireAssetInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.retire(actor, id, body, meta);
  }
}

@ApiTags('maintenance')
@Controller('maintenance')
export class MaintenanceController {
  constructor(private readonly service: WorkService) {}

  @RequirePermission('maintenance.request', 'maintenance.read', 'assets.read')
  @Get('options')
  options(@CurrentPrincipal() actor: Principal) {
    return this.service.options(actor);
  }

  @RequirePermission('maintenance.read', 'maintenance.manage')
  @Get('summary')
  summary(@CurrentPrincipal() actor: Principal) {
    return this.service.summary(actor);
  }

  @RequirePermission('maintenance.read', 'maintenance.manage')
  @Get('report')
  maintenanceReport(
    @Query(new ZodPipe(dateRangeSchema)) query: DateRange,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.maintenanceReport(actor, query);
  }

  @RequirePermission('maintenance.request', 'maintenance.read', 'maintenance.manage')
  @Get('requests')
  requests(
    @Query(new ZodPipe(maintenanceQuerySchema)) query: MaintenanceQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.requests(actor, query);
  }

  @RequirePermission('maintenance.request')
  @Post('requests')
  @ApiZodBody(maintenanceRequestSchema)
  report(
    @Body(new ZodPipe(maintenanceRequestSchema)) body: MaintenanceRequestInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.report(actor, body, meta);
  }

  @RequirePermission('maintenance.request', 'maintenance.manage')
  @Post('requests/:id/answer')
  @HttpCode(200)
  @ApiZodBody(answerRequestSchema)
  answer(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(answerRequestSchema)) body: AnswerRequestInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.answer(actor, id, body, meta);
  }

  @RequirePermission('maintenance.request', 'maintenance.read', 'maintenance.manage')
  @Get('orders')
  orders(
    @Query(new ZodPipe(workOrderQuerySchema)) query: WorkOrderQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.orders(actor, query);
  }

  @RequirePermission('maintenance.request', 'maintenance.read', 'maintenance.manage')
  @Get('orders/:id')
  order(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.order(actor, id);
  }

  @RequirePermission('maintenance.manage')
  @Post('orders')
  @ApiZodBody(createWorkOrderSchema)
  createOrder(
    @Body(new ZodPipe(createWorkOrderSchema)) body: CreateWorkOrderInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createOrder(actor, body, meta);
  }

  @RequirePermission('maintenance.manage')
  @Put('orders/:id')
  @ApiZodBody(updateWorkOrderSchema)
  updateOrder(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateWorkOrderSchema)) body: UpdateWorkOrderInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateOrder(actor, id, body, meta);
  }

  @RequirePermission('maintenance.manage')
  @Post('orders/:id/step')
  @HttpCode(200)
  @ApiZodBody(workOrderStepSchema)
  step(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(workOrderStepSchema)) body: WorkOrderStepInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.step(actor, id, body, meta);
  }

  @RequirePermission('maintenance.manage')
  @Post('orders/:id/completion')
  @HttpCode(200)
  @ApiZodBody(completeWorkOrderSchema)
  complete(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(completeWorkOrderSchema)) body: CompleteWorkOrderInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.complete(actor, id, body, meta);
  }

  /** The requester, or someone who oversees maintenance, confirms the work. */
  @RequirePermission('maintenance.request', 'maintenance.read', 'maintenance.manage')
  @Post('orders/:id/verification')
  @HttpCode(200)
  @ApiZodBody(verifyWorkOrderSchema)
  verify(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(verifyWorkOrderSchema)) body: VerifyWorkOrderInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.verify(actor, id, body, meta);
  }

  @RequirePermission('maintenance.manage')
  @Post('orders/:id/costs')
  @ApiZodBody(workOrderCostSchema)
  addCost(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(workOrderCostSchema)) body: WorkOrderCostInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addCost(actor, id, body, meta);
  }

  @RequirePermission('maintenance.read', 'maintenance.manage')
  @Get('schedules')
  schedules(@CurrentPrincipal() actor: Principal) {
    return this.service.schedules(actor);
  }

  @RequirePermission('maintenance.manage')
  @Post('schedules')
  @ApiZodBody(createScheduleSchema)
  createSchedule(
    @Body(new ZodPipe(createScheduleSchema)) body: CreateScheduleInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createSchedule(actor, body, meta);
  }

  @RequirePermission('maintenance.manage')
  @Put('schedules/:id')
  @ApiZodBody(updateScheduleSchema)
  updateSchedule(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateScheduleSchema)) body: UpdateScheduleInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateSchedule(actor, id, body, meta);
  }

  @RequirePermission('maintenance.manage')
  @Post('due-work')
  openDue(@CurrentPrincipal() actor: Principal, @Meta() meta: RequestMeta) {
    return this.service.openDue(actor, meta);
  }

  @RequirePermission('maintenance.read', 'maintenance.manage')
  @Get('contractors')
  contractors(@CurrentPrincipal() actor: Principal) {
    return this.service.contractors(actor);
  }

  @RequirePermission('maintenance.manage')
  @Post('contractors')
  @ApiZodBody(createContractorSchema)
  createContractor(
    @Body(new ZodPipe(createContractorSchema)) body: CreateContractorInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createContractor(actor, body, meta);
  }

  @RequirePermission('maintenance.manage')
  @Put('contractors/:id')
  @ApiZodBody(updateContractorSchema)
  updateContractor(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateContractorSchema)) body: UpdateContractorInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateContractor(actor, id, body, meta);
  }
}

@Module({
  controllers: [AssetsController, MaintenanceController],
  providers: [CareAccess, StaffDirectory, AssetsService, WorkService],
})
export class MaintenanceModule {}
