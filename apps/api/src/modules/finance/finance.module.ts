import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
} from '@nestjs/common';
import { ApiTags, ApiConsumes } from '@nestjs/swagger';
import {
  adjustmentSchema,
  type AdjustmentInput,
  approvePayableSchema,
  type ApprovePayableInput,
  billingProfileSchema,
  type BillingProfileInput,
  checkoutSchema,
  type CheckoutInput,
  createBillingPlanSchema,
  type CreateBillingPlanInput,
  createChargeSchema,
  type CreateChargeInput,
  createInvoiceSchema,
  type CreateInvoiceInput,
  decideExpenseSchema,
  type DecideExpenseInput,
  expenseSchema,
  type ExpenseInput,
  financeDecisionSchema,
  type FinanceDecisionInput,
  financeQuerySchema,
  type FinanceQuery,
  financeRangeSchema,
  type FinanceRange,
  generateInvoicesSchema,
  type GenerateInvoicesInput,
  invoiceActionSchema,
  type InvoiceActionInput,
  invoiceQuerySchema,
  type InvoiceQuery,
  paginationQuerySchema,
  type PaginationQuery,
  payExpenseSchema,
  type PayExpenseInput,
  paymentAllocationSchema,
  type PaymentAllocationInput,
  paymentQuerySchema,
  type PaymentQuery,
  paymentSchema,
  type PaymentInput,
  reconciliationQuerySchema,
  type ReconciliationQuery,
  reconciliationSchema,
  type ReconciliationInput,
  refundPaymentSchema,
  type RefundPaymentInput,
  refundRequestSchema,
  type RefundRequestInput,
  releaseSchema,
  type ReleaseInput,
  reversePaymentSchema,
  type ReversePaymentInput,
  supplierInvoiceSchema,
  type SupplierInvoiceInput,
  supplierPaymentSchema,
  type SupplierPaymentInput,
  updateBillingPlanSchema,
  type UpdateBillingPlanInput,
  updateChargeSchema,
  type UpdateChargeInput,
  updateInvoiceSchema,
  type UpdateInvoiceInput,
  voidInvoiceSchema,
  type VoidInvoiceInput,
  voidPayableSchema,
  type VoidPayableInput,
  archiveDocumentSchema,
  type ArchiveDocumentInput,
  recordDocumentSchema,
  type RecordDocumentInput,
} from '@carenest/validation';
import {
  CurrentPrincipal,
  Meta,
  Public,
  RequirePermission,
  SignedExternalRequest,
} from '../../common/security/decorators.js';
import {
  type AuthenticatedRequest,
  type Principal,
  type RequestMeta,
} from '../../common/security/principal.js';
import { attachment, requireFile, SingleFile } from '../../common/upload.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import type { RecordFile } from '../documents/record-documents.js';
import { CareAccess } from '../care/common.js';
import { FinanceAccess } from './access.js';
import { AccountsController } from './accounts.controller.js';
import { AccountsService } from './accounts.service.js';
import { FinanceDocumentsService } from './documents.service.js';
import { BillingService } from './billing.service.js';
import { PaymentProviders } from './gateway.js';
import { PayablesService } from './payables.service.js';
import { PaymentsService } from './payments.service.js';
import { FinanceReportsService } from './reports.service.js';

type Id = string;
type Key = string | undefined;

@ApiTags('billing')
@Controller('finance')
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly reports: FinanceReportsService,
  ) {}

  @RequirePermission('billing.read', 'expenses.manage')
  @Get('options')
  options(@CurrentPrincipal() actor: Principal) {
    return this.billing.options(actor);
  }

  @RequirePermission('billing.read')
  @Get('summary')
  summary(@CurrentPrincipal() actor: Principal) {
    return this.reports.summary(actor);
  }

  @RequirePermission('billing.read')
  @Get('report')
  report(
    @Query(new ZodPipe(financeRangeSchema)) query: FinanceRange,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.reports.report(actor, query);
  }

  /** Exporting needs permission to export as well as to see billing. */
  @RequirePermission('reports.export')
  @Post('report/export')
  @HttpCode(200)
  @ApiZodBody(financeRangeSchema)
  export(
    @Body(new ZodPipe(financeRangeSchema)) body: FinanceRange,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
    @Query('view') view?: string,
  ) {
    if (!actor.permissions.has('billing.read')) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Billing access is required.' });
    }
    return this.reports.export(actor, body, meta, view);
  }

  @RequirePermission('billing.read')
  @Get('charges')
  charges(@CurrentPrincipal() actor: Principal) {
    return this.billing.charges(actor);
  }

  @RequirePermission('billing.manage')
  @Post('charges')
  @ApiZodBody(createChargeSchema)
  createCharge(
    @Body(new ZodPipe(createChargeSchema)) body: CreateChargeInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.billing.createCharge(actor, body, meta);
  }

  @RequirePermission('billing.manage')
  @Put('charges/:id')
  @ApiZodBody(updateChargeSchema)
  updateCharge(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateChargeSchema)) body: UpdateChargeInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.billing.updateCharge(actor, id, body, meta);
  }

  @RequirePermission('billing.read')
  @Get('plans')
  plans(@CurrentPrincipal() actor: Principal) {
    return this.billing.plans(actor);
  }

  @RequirePermission('billing.manage')
  @Post('plans')
  @ApiZodBody(createBillingPlanSchema)
  createPlan(
    @Body(new ZodPipe(createBillingPlanSchema)) body: CreateBillingPlanInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.billing.createPlan(actor, body, meta);
  }

  @RequirePermission('billing.manage')
  @Put('plans/:id')
  @ApiZodBody(updateBillingPlanSchema)
  updatePlan(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateBillingPlanSchema)) body: UpdateBillingPlanInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.billing.updatePlan(actor, id, body, meta);
  }

  @RequirePermission('billing.read')
  @Get('accounts')
  accounts(
    @Query(new ZodPipe(paginationQuerySchema)) query: PaginationQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.billing.profiles(actor, query);
  }

  @RequirePermission('billing.manage')
  @Put('accounts/:id')
  @ApiZodBody(billingProfileSchema)
  saveProfile(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(billingProfileSchema)) body: BillingProfileInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.billing.saveProfile(actor, id, body, meta);
  }

  @RequirePermission('billing.read')
  @Get('invoices')
  invoices(
    @Query(new ZodPipe(invoiceQuerySchema)) query: InvoiceQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.billing.invoices(actor, query);
  }

  @RequirePermission('billing.read')
  @Get('invoices/:id')
  invoice(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.billing.invoice(actor, id);
  }

  @RequirePermission('billing.manage')
  @Post('invoices')
  @ApiZodBody(createInvoiceSchema)
  createInvoice(
    @Body(new ZodPipe(createInvoiceSchema)) body: CreateInvoiceInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.billing.createInvoice(actor, body, meta);
  }

  @RequirePermission('billing.manage')
  @Post('invoice-runs')
  @ApiZodBody(generateInvoicesSchema)
  generate(
    @Body(new ZodPipe(generateInvoicesSchema)) body: GenerateInvoicesInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.billing.generate(actor, body, meta);
  }

  @RequirePermission('billing.manage')
  @Put('invoices/:id')
  @ApiZodBody(updateInvoiceSchema)
  updateInvoice(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateInvoiceSchema)) body: UpdateInvoiceInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.billing.updateInvoice(actor, id, body, meta);
  }

  @RequirePermission('billing.manage')
  @Post('invoices/:id/issue')
  @HttpCode(200)
  @ApiZodBody(invoiceActionSchema)
  issue(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(invoiceActionSchema)) body: InvoiceActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.billing.issue(actor, id, body.version, meta);
  }

  @RequirePermission('billing.manage')
  @Post('invoices/:id/void')
  @HttpCode(200)
  @ApiZodBody(voidInvoiceSchema)
  voidInvoice(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(voidInvoiceSchema)) body: VoidInvoiceInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.billing.voidInvoice(actor, id, body.version, body.reason, meta);
  }

  @RequirePermission('billing.manage')
  @Post('invoices/:id/adjustments')
  @ApiZodBody(adjustmentSchema)
  propose(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(adjustmentSchema)) body: AdjustmentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.billing.propose(actor, id, body, meta);
  }

  @RequirePermission('billing.manage')
  @Post('adjustments/:id/decision')
  @HttpCode(200)
  @ApiZodBody(financeDecisionSchema)
  decide(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(financeDecisionSchema)) body: FinanceDecisionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.billing.decide(actor, id, body, meta);
  }
}

@ApiTags('payments')
@Controller('finance')
export class PaymentsController {
  constructor(private readonly service: PaymentsService) {}

  @RequirePermission('billing.read')
  @Get('gateway')
  gateway() {
    return this.service.gateway();
  }

  @RequirePermission('billing.read', 'payments.record')
  @Get('payments')
  list(
    @Query(new ZodPipe(paymentQuerySchema)) query: PaymentQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('billing.read', 'payments.record')
  @Get('payments/:id')
  detail(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.detail(actor, id);
  }

  @RequirePermission('payments.record')
  @Post('payments')
  @ApiZodBody(paymentSchema)
  record(
    @Body(new ZodPipe(paymentSchema)) body: PaymentInput,
    @Headers('idempotency-key') key: Key,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.record(actor, key, body, meta);
  }

  @RequirePermission('payments.record')
  @Post('payments/:id/allocations')
  @HttpCode(200)
  @ApiZodBody(paymentAllocationSchema)
  allocate(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(paymentAllocationSchema)) body: PaymentAllocationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.allocate(actor, id, body, meta);
  }

  @RequirePermission('payments.record')
  @Post('payments/:id/releases')
  @HttpCode(200)
  @ApiZodBody(releaseSchema)
  release(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(releaseSchema)) body: ReleaseInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.release(actor, id, body, meta);
  }

  @RequirePermission('payments.record')
  @Post('payments/:id/reversal')
  @HttpCode(200)
  @ApiZodBody(reversePaymentSchema)
  reverse(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(reversePaymentSchema)) body: ReversePaymentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.reverse(actor, id, body.version, body.reason, meta);
  }

  @RequirePermission('billing.read', 'payments.refund')
  @Get('refunds')
  refunds(
    @Query(new ZodPipe(financeQuerySchema)) query: FinanceQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.refunds(actor, query);
  }

  @RequirePermission('payments.refund')
  @Post('payments/:id/refunds')
  @ApiZodBody(refundRequestSchema)
  requestRefund(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(refundRequestSchema)) body: RefundRequestInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.requestRefund(actor, id, body, meta);
  }

  @RequirePermission('payments.refund', 'billing.manage')
  @Post('refunds/:id/decision')
  @HttpCode(200)
  @ApiZodBody(financeDecisionSchema)
  decideRefund(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(financeDecisionSchema)) body: FinanceDecisionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.decideRefund(actor, id, body, meta);
  }

  @RequirePermission('payments.refund')
  @Post('refunds/:id/payment')
  @HttpCode(200)
  @ApiZodBody(refundPaymentSchema)
  payRefund(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(refundPaymentSchema)) body: RefundPaymentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.payRefund(actor, id, body, meta);
  }

  @RequirePermission('payments.record')
  @Post('invoices/:id/checkout')
  @ApiZodBody(checkoutSchema)
  checkout(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(checkoutSchema)) body: CheckoutInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.checkout(actor, id, body, meta);
  }
}

@ApiTags('payment notifications')
@Controller('payment-notifications')
export class PaymentNotificationsController {
  constructor(private readonly service: PaymentsService) {}

  /**
   * Called by a payment provider, not a browser. It has no session or origin; the provider's
   * signature over the exact bytes received is its only credential.
   */
  @Public()
  @SignedExternalRequest()
  @Post(':provider')
  @HttpCode(200)
  notify(
    @Param('provider') provider: string,
    @Req() request: AuthenticatedRequest & { rawBody?: Buffer },
    @Meta() meta: RequestMeta,
  ) {
    return this.service.notify(provider, request.rawBody, request.headers, meta);
  }
}

@ApiTags('payables')
@Controller('finance')
export class PayablesController {
  constructor(private readonly service: PayablesService) {}

  @RequirePermission(
    'expenses.manage',
    'billing.manage',
    'procurement.manage',
    'procurement.approve',
  )
  @Get('supplier-invoices')
  supplierInvoices(
    @Query(new ZodPipe(financeQuerySchema)) query: FinanceQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.supplierInvoices(actor, query);
  }

  @RequirePermission('expenses.manage')
  @Post('supplier-invoices')
  @ApiZodBody(supplierInvoiceSchema)
  recordSupplierInvoice(
    @Body(new ZodPipe(supplierInvoiceSchema)) body: SupplierInvoiceInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.recordSupplierInvoice(actor, body, meta);
  }

  @RequirePermission('billing.manage', 'procurement.approve')
  @Post('supplier-invoices/:id/approval')
  @HttpCode(200)
  @ApiZodBody(approvePayableSchema)
  approve(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(approvePayableSchema)) body: ApprovePayableInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.approveSupplierInvoice(actor, id, body, meta);
  }

  @RequirePermission('expenses.manage')
  @Post('supplier-invoices/:id/void')
  @HttpCode(200)
  @ApiZodBody(voidPayableSchema)
  voidInvoice(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(voidPayableSchema)) body: VoidPayableInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.voidSupplierInvoice(actor, id, body, meta);
  }

  @RequirePermission('expenses.manage')
  @Post('supplier-invoices/:id/payments')
  @ApiZodBody(supplierPaymentSchema)
  pay(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(supplierPaymentSchema)) body: SupplierPaymentInput,
    @Headers('idempotency-key') key: Key,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.paySupplier(actor, key, id, body, meta);
  }

  @RequirePermission(
    'expenses.manage',
    'billing.manage',
    'procurement.manage',
    'procurement.approve',
  )
  @Get('supplier-invoices/:id/documents')
  invoiceDocuments(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.invoiceDocuments(actor, id);
  }

  @RequirePermission('expenses.manage')
  @Post('supplier-invoices/:id/documents')
  @ApiConsumes('multipart/form-data')
  @SingleFile()
  addInvoiceDocument(
    @Param('id', ParseUUIDPipe) id: Id,
    @UploadedFile() file: RecordFile | undefined,
    @Body(new ZodPipe(recordDocumentSchema)) body: RecordDocumentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addInvoiceDocument(actor, id, body.title, requireFile(file), meta);
  }

  @RequirePermission(
    'expenses.manage',
    'billing.manage',
    'procurement.manage',
    'procurement.approve',
  )
  @Get('supplier-invoice-documents/:id/download')
  downloadInvoiceDocument(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.downloadInvoiceDocument(actor, id, meta).then(attachment);
  }

  @RequirePermission('expenses.manage')
  @HttpCode(200)
  @Post('supplier-invoice-documents/:id/archive')
  @ApiZodBody(archiveDocumentSchema)
  archiveInvoiceDocument(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(archiveDocumentSchema)) body: ArchiveDocumentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.archiveInvoiceDocument(actor, id, body.reason, meta);
  }

  @RequirePermission('expenses.manage', 'billing.manage')
  @Get('expenses')
  expenses(
    @Query(new ZodPipe(financeQuerySchema)) query: FinanceQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.expenses(actor, query);
  }

  @RequirePermission('expenses.manage', 'billing.manage')
  @Get('expenses/:id/documents')
  expenseDocuments(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.expenseDocuments(actor, id);
  }

  @RequirePermission('expenses.manage')
  @Post('expenses/:id/documents')
  @ApiConsumes('multipart/form-data')
  @SingleFile()
  addExpenseDocument(
    @Param('id', ParseUUIDPipe) id: Id,
    @UploadedFile() file: RecordFile | undefined,
    @Body(new ZodPipe(recordDocumentSchema)) body: RecordDocumentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addExpenseDocument(actor, id, body.title, requireFile(file), meta);
  }

  @RequirePermission('expenses.manage', 'billing.manage')
  @Get('expense-documents/:id/download')
  downloadExpenseDocument(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.downloadExpenseDocument(actor, id, meta).then(attachment);
  }

  @RequirePermission('expenses.manage')
  @HttpCode(200)
  @Post('expense-documents/:id/archive')
  @ApiZodBody(archiveDocumentSchema)
  archiveExpenseDocument(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(archiveDocumentSchema)) body: ArchiveDocumentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.archiveExpenseDocument(actor, id, body.reason, meta);
  }

  @RequirePermission('expenses.manage')
  @Post('expenses')
  @ApiZodBody(expenseSchema)
  recordExpense(
    @Body(new ZodPipe(expenseSchema)) body: ExpenseInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.recordExpense(actor, body, meta);
  }

  @RequirePermission('expenses.manage', 'billing.manage')
  @Post('expenses/:id/decision')
  @HttpCode(200)
  @ApiZodBody(decideExpenseSchema)
  decideExpense(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(decideExpenseSchema)) body: DecideExpenseInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.decideExpense(actor, id, body, meta);
  }

  @RequirePermission('expenses.manage')
  @Post('expenses/:id/payment')
  @HttpCode(200)
  @ApiZodBody(payExpenseSchema)
  payExpense(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(payExpenseSchema)) body: PayExpenseInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.payExpense(actor, id, body, meta);
  }

  @RequirePermission('expenses.manage', 'billing.manage')
  @Get('ledger')
  journal(
    @Query(new ZodPipe(financeQuerySchema)) query: FinanceQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.journal(actor, query);
  }

  @RequirePermission('payments.record')
  @Get('reconciliation/entries')
  unreconciled(
    @Query(new ZodPipe(reconciliationQuerySchema)) query: ReconciliationQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.unreconciled(actor, query);
  }

  @RequirePermission('payments.record', 'expenses.manage', 'billing.manage')
  @Get('reconciliations')
  reconciliations(@CurrentPrincipal() actor: Principal) {
    return this.service.reconciliations(actor);
  }

  @RequirePermission('payments.record')
  @Post('reconciliations')
  @ApiZodBody(reconciliationSchema)
  reconcile(
    @Body(new ZodPipe(reconciliationSchema)) body: ReconciliationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.reconcile(actor, body, meta);
  }
}

@Module({
  controllers: [
    BillingController,
    PaymentsController,
    PaymentNotificationsController,
    PayablesController,
    AccountsController,
  ],
  providers: [
    CareAccess,
    FinanceAccess,
    PaymentProviders,
    BillingService,
    PaymentsService,
    PayablesService,
    FinanceReportsService,
    AccountsService,
    FinanceDocumentsService,
  ],
  exports: [PaymentProviders],
})
export class FinanceModule {}
