import {
  Body,
  Controller,
  Get,
  Headers,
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
  approveOrderSchema,
  type ApproveOrderInput,
  closeProcurementSchema,
  type CloseProcurementInput,
  countActionSchema,
  type CountActionInput,
  createItemSchema,
  type CreateItemInput,
  createLocationSchema,
  type CreateLocationInput,
  createPurchaseOrderSchema,
  type CreatePurchaseOrderInput,
  createPurchaseRequestSchema,
  type CreatePurchaseRequestInput,
  createSupplierSchema,
  type CreateSupplierInput,
  dateRangeSchema,
  type DateRange,
  decideRequestSchema,
  type DecideRequestInput,
  goodsReceiptSchema,
  type GoodsReceiptInput,
  itemQuerySchema,
  type ItemQuery,
  itemReorderSchema,
  type ItemReorderInput,
  openingStockSchema,
  type OpeningStockInput,
  purchaseQuerySchema,
  type PurchaseQuery,
  saveCountSchema,
  type SaveCountInput,
  startCountSchema,
  type StartCountInput,
  stockAdjustmentSchema,
  type StockAdjustmentInput,
  stockIssueSchema,
  type StockIssueInput,
  stockQuerySchema,
  type StockQuery,
  stockTransferSchema,
  type StockTransferInput,
  updateItemSchema,
  type UpdateItemInput,
  updateLocationSchema,
  type UpdateLocationInput,
  updatePurchaseOrderSchema,
  type UpdatePurchaseOrderInput,
  updateSupplierSchema,
  type UpdateSupplierInput,
  chooseQuotationSchema,
  type ChooseQuotationInput,
  quotationSchema,
  type QuotationInput,
  supplierReturnSchema,
  type SupplierReturnInput,
  archiveDocumentSchema,
  type ArchiveDocumentInput,
  supplierProductSchema,
  type SupplierProductInput,
  supplierContractSchema,
  type SupplierContractInput,
  recordDocumentSchema,
  type RecordDocumentInput,
  kitchenTransferSchema,
  type KitchenTransferInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { CareAccess } from '../care/common.js';
import { attachment, requireFile, SingleFile } from '../../common/upload.js';
import type { RecordFile } from '../documents/record-documents.js';
import { ProcurementService } from './procurement.service.js';
import { StockService } from './stock.service.js';

type Id = string;
type Key = string | undefined;

@ApiTags('inventory')
@Controller('inventory')
export class InventoryController {
  constructor(private readonly service: StockService) {}

  @RequirePermission(
    'inventory.read',
    'procurement.request',
    'procurement.manage',
    'procurement.approve',
  )
  @Get('options')
  options(@CurrentPrincipal() actor: Principal) {
    return this.service.options(actor);
  }

  @RequirePermission('inventory.read')
  @Get('summary')
  summary(@CurrentPrincipal() actor: Principal) {
    return this.service.summary(actor);
  }

  @RequirePermission('inventory.read')
  @Get('report')
  report(
    @Query(new ZodPipe(dateRangeSchema)) query: DateRange,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.report(actor, query);
  }

  @RequirePermission('inventory.read')
  @Get('items')
  items(
    @Query(new ZodPipe(itemQuerySchema)) query: ItemQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.items(actor, query);
  }

  @RequirePermission('inventory.manage')
  @Post('items')
  @ApiZodBody(createItemSchema)
  createItem(
    @Body(new ZodPipe(createItemSchema)) body: CreateItemInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createItem(actor, body, meta);
  }

  @RequirePermission('inventory.manage')
  @Put('items/:id')
  @ApiZodBody(updateItemSchema)
  updateItem(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateItemSchema)) body: UpdateItemInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateItem(actor, id, body, meta);
  }

  @RequirePermission('inventory.read')
  @Get('locations')
  locations(@CurrentPrincipal() actor: Principal) {
    return this.service.locations(actor);
  }

  @RequirePermission('inventory.manage')
  @Post('locations')
  @ApiZodBody(createLocationSchema)
  createLocation(
    @Body(new ZodPipe(createLocationSchema)) body: CreateLocationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createLocation(actor, body, meta);
  }

  @RequirePermission('inventory.manage')
  @Put('locations/:id')
  @ApiZodBody(updateLocationSchema)
  updateLocation(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateLocationSchema)) body: UpdateLocationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateLocation(actor, id, body, meta);
  }

  @RequirePermission('inventory.manage')
  @Put('reorder-levels')
  @ApiZodBody(itemReorderSchema)
  reorderLevel(
    @Body(new ZodPipe(itemReorderSchema)) body: ItemReorderInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.setReorderLevel(actor, body, meta);
  }

  @RequirePermission('inventory.read')
  @Get('stock')
  lots(
    @Query(new ZodPipe(stockQuerySchema)) query: StockQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.lots(actor, query);
  }

  @RequirePermission('inventory.read')
  @Get('movements')
  movements(
    @Query(new ZodPipe(stockQuerySchema)) query: StockQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.movements(actor, query);
  }

  /** Creating stock without a receipt is an adjustment. */
  @RequirePermission('inventory.adjust')
  @Post('stock/opening')
  @ApiZodBody(openingStockSchema)
  opening(
    @Body(new ZodPipe(openingStockSchema)) body: OpeningStockInput,
    @Headers('idempotency-key') key: Key,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.opening(actor, key, body, meta);
  }

  @RequirePermission('inventory.manage')
  @Post('stock/issues')
  @ApiZodBody(stockIssueSchema)
  issue(
    @Body(new ZodPipe(stockIssueSchema)) body: StockIssueInput,
    @Headers('idempotency-key') key: Key,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.issue(actor, key, body, meta);
  }

  /** Hands stock to the kitchen, whose own ledger then holds it. */
  @RequirePermission('inventory.manage')
  @Post('stock/kitchen-transfers')
  @ApiZodBody(kitchenTransferSchema)
  toKitchen(
    @Body(new ZodPipe(kitchenTransferSchema)) body: KitchenTransferInput,
    @CurrentPrincipal() actor: Principal,
    @Headers('idempotency-key') key: Key,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.toKitchen(actor, key, body, meta);
  }

  @RequirePermission('inventory.manage')
  @Post('stock/transfers')
  @ApiZodBody(stockTransferSchema)
  transfer(
    @Body(new ZodPipe(stockTransferSchema)) body: StockTransferInput,
    @Headers('idempotency-key') key: Key,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.transfer(actor, key, body, meta);
  }

  @RequirePermission('inventory.adjust')
  @Post('stock/adjustments')
  @ApiZodBody(stockAdjustmentSchema)
  adjust(
    @Body(new ZodPipe(stockAdjustmentSchema)) body: StockAdjustmentInput,
    @Headers('idempotency-key') key: Key,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.adjust(actor, key, body, meta);
  }

  @RequirePermission('inventory.read')
  @Get('counts')
  counts(@CurrentPrincipal() actor: Principal) {
    return this.service.counts(actor);
  }

  @RequirePermission('inventory.manage')
  @Post('counts')
  @ApiZodBody(startCountSchema)
  startCount(
    @Body(new ZodPipe(startCountSchema)) body: StartCountInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.startCount(actor, body, meta);
  }

  @RequirePermission('inventory.manage')
  @Put('counts/:id')
  @ApiZodBody(saveCountSchema)
  saveCount(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(saveCountSchema)) body: SaveCountInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.saveCount(actor, id, body, meta);
  }

  @RequirePermission('inventory.adjust')
  @Post('counts/:id/posting')
  @HttpCode(200)
  @ApiZodBody(countActionSchema)
  postCount(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(countActionSchema)) body: CountActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.postCount(actor, id, body.version, meta);
  }

  @RequirePermission('inventory.manage')
  @Post('counts/:id/cancellation')
  @HttpCode(200)
  @ApiZodBody(countActionSchema)
  cancelCount(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(countActionSchema)) body: CountActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.cancelCount(actor, id, body.version, meta);
  }
}

@ApiTags('procurement')
@Controller('procurement')
export class ProcurementController {
  constructor(private readonly service: ProcurementService) {}

  @RequirePermission(
    'suppliers.manage',
    'procurement.manage',
    'procurement.approve',
    'expenses.manage',
  )
  @Get('suppliers')
  suppliers(@CurrentPrincipal() actor: Principal) {
    return this.service.suppliers(actor);
  }

  @RequirePermission(
    'suppliers.manage',
    'procurement.manage',
    'procurement.approve',
    'expenses.manage',
  )
  @Get('suppliers/:id')
  supplierDetail(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.supplierDetail(actor, id);
  }

  @RequirePermission(
    'suppliers.manage',
    'procurement.manage',
    'procurement.approve',
    'expenses.manage',
  )
  @Get('supplier-documents/:id/download')
  downloadDocument(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.downloadDocument(actor, id, meta).then(attachment);
  }

  @RequirePermission('suppliers.manage')
  @Post('suppliers/:id/products')
  @ApiZodBody(supplierProductSchema)
  addProduct(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(supplierProductSchema)) body: SupplierProductInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addProduct(actor, id, body, meta);
  }

  @RequirePermission('suppliers.manage')
  @HttpCode(200)
  @Post('suppliers/:id/products/:productId/removal')
  removeProduct(
    @Param('id', ParseUUIDPipe) id: Id,
    @Param('productId', ParseUUIDPipe) productId: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.removeProduct(actor, id, productId, meta);
  }

  @RequirePermission('suppliers.manage')
  @Post('suppliers/:id/contracts')
  @ApiZodBody(supplierContractSchema)
  addContract(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(supplierContractSchema)) body: SupplierContractInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addContract(actor, id, body, meta);
  }

  @RequirePermission('suppliers.manage')
  @Post('suppliers/:id/documents')
  @ApiConsumes('multipart/form-data')
  @SingleFile()
  addDocument(
    @Param('id', ParseUUIDPipe) id: Id,
    @UploadedFile() file: RecordFile | undefined,
    @Body(new ZodPipe(recordDocumentSchema)) body: RecordDocumentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addDocument(actor, id, body.title, requireFile(file), meta);
  }

  @RequirePermission('suppliers.manage')
  @HttpCode(200)
  @Post('supplier-documents/:id/archive')
  @ApiZodBody(archiveDocumentSchema)
  archiveDocument(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(archiveDocumentSchema)) body: ArchiveDocumentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.archiveDocument(actor, id, body.reason, meta);
  }

  @RequirePermission('procurement.manage', 'procurement.approve', 'expenses.manage')
  @Get('report')
  report(
    @Query(new ZodPipe(dateRangeSchema)) query: DateRange,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.report(actor, query);
  }

  @RequirePermission('suppliers.manage')
  @Post('suppliers')
  @ApiZodBody(createSupplierSchema)
  createSupplier(
    @Body(new ZodPipe(createSupplierSchema)) body: CreateSupplierInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createSupplier(actor, body, meta);
  }

  @RequirePermission('suppliers.manage')
  @Put('suppliers/:id')
  @ApiZodBody(updateSupplierSchema)
  updateSupplier(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateSupplierSchema)) body: UpdateSupplierInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateSupplier(actor, id, body, meta);
  }

  @RequirePermission('procurement.request', 'procurement.approve', 'procurement.manage')
  @Get('requests')
  requests(
    @Query(new ZodPipe(purchaseQuerySchema)) query: PurchaseQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.requests(actor, query);
  }

  @RequirePermission('procurement.request')
  @Post('requests')
  @ApiZodBody(createPurchaseRequestSchema)
  createRequest(
    @Body(new ZodPipe(createPurchaseRequestSchema)) body: CreatePurchaseRequestInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createRequest(actor, body, meta);
  }

  @RequirePermission('procurement.approve', 'procurement.manage')
  @Get('requests/:id/quotations')
  quotations(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.quotations(actor, id);
  }

  @RequirePermission('procurement.manage')
  @Post('requests/:id/quotations')
  @ApiZodBody(quotationSchema)
  addQuotation(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(quotationSchema)) body: QuotationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addQuotation(actor, id, body, meta);
  }

  @RequirePermission('procurement.manage')
  @Post('quotations/:id/selection')
  @HttpCode(200)
  @ApiZodBody(chooseQuotationSchema)
  chooseQuotation(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(chooseQuotationSchema)) body: ChooseQuotationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.chooseQuotation(actor, id, body, meta);
  }

  @RequirePermission('procurement.manage')
  @Post('orders/:id/returns')
  @ApiZodBody(supplierReturnSchema)
  returnToSupplier(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(supplierReturnSchema)) body: SupplierReturnInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.returnToSupplier(actor, id, body, meta);
  }

  @RequirePermission('procurement.approve')
  @Post('requests/:id/decision')
  @HttpCode(200)
  @ApiZodBody(decideRequestSchema)
  decideRequest(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(decideRequestSchema)) body: DecideRequestInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.decideRequest(actor, id, body, meta);
  }

  @RequirePermission('procurement.request', 'procurement.manage')
  @Post('requests/:id/cancellation')
  @HttpCode(200)
  @ApiZodBody(closeProcurementSchema)
  cancelRequest(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(closeProcurementSchema)) body: CloseProcurementInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.cancelRequest(actor, id, body.version, body.reason, meta);
  }

  @RequirePermission(
    'procurement.manage',
    'procurement.approve',
    'inventory.manage',
    'expenses.manage',
  )
  @Get('orders')
  orders(
    @Query(new ZodPipe(purchaseQuerySchema)) query: PurchaseQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.orders(actor, query);
  }

  @RequirePermission(
    'procurement.manage',
    'procurement.approve',
    'inventory.manage',
    'expenses.manage',
  )
  @Get('orders/:id')
  order(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.order(actor, id);
  }

  @RequirePermission('procurement.manage')
  @Post('orders')
  @ApiZodBody(createPurchaseOrderSchema)
  createOrder(
    @Body(new ZodPipe(createPurchaseOrderSchema)) body: CreatePurchaseOrderInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createOrder(actor, body, meta);
  }

  @RequirePermission('procurement.manage')
  @Put('orders/:id')
  @ApiZodBody(updatePurchaseOrderSchema)
  updateOrder(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updatePurchaseOrderSchema)) body: UpdatePurchaseOrderInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateOrder(actor, id, body, meta);
  }

  @RequirePermission('procurement.approve')
  @Post('orders/:id/approval')
  @HttpCode(200)
  @ApiZodBody(approveOrderSchema)
  approveOrder(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(approveOrderSchema)) body: ApproveOrderInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.approveOrder(actor, id, body.version, meta);
  }

  @RequirePermission('procurement.manage')
  @Post('orders/:id/closure')
  @HttpCode(200)
  @ApiZodBody(closeProcurementSchema)
  closeOrder(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(closeProcurementSchema)) body: CloseProcurementInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.closeOrder(actor, id, body.version, body.reason, meta);
  }

  @RequirePermission('inventory.manage')
  @Post('orders/:id/receipts')
  @ApiZodBody(goodsReceiptSchema)
  receive(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(goodsReceiptSchema)) body: GoodsReceiptInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.receive(actor, id, body, meta);
  }
}

@Module({
  controllers: [InventoryController, ProcurementController],
  providers: [CareAccess, StockService, ProcurementService],
})
export class InventoryModule {}
