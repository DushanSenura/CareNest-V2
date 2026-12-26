import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  billingAgreementSchema,
  type BillingAgreementInput,
  billingContactSchema,
  type BillingContactInput,
  createTaxRateSchema,
  type CreateTaxRateInput,
  endAgreementSchema,
  type EndAgreementInput,
  financeRangeSchema,
  type FinanceRange,
  financeSettingsSchema,
  type FinanceSettingsInput,
  invoiceActionSchema,
  type InvoiceActionInput,
  updateTaxRateSchema,
  type UpdateTaxRateInput,
} from '@carenest/validation';
import { attachment } from '../../common/upload.js';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { AccountsService } from './accounts.service.js';
import { BillingService } from './billing.service.js';
import { FinanceDocumentsService } from './documents.service.js';

type Id = string;

@ApiTags('billing')
@Controller('finance')
export class AccountsController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly billing: BillingService,
    private readonly documents: FinanceDocumentsService,
  ) {}

  @RequirePermission('billing.read')
  @Get('tax-rates')
  taxRates(@CurrentPrincipal() actor: Principal) {
    return this.accounts.taxRates(actor);
  }

  @RequirePermission('billing.manage')
  @Post('tax-rates')
  @ApiZodBody(createTaxRateSchema)
  createTaxRate(
    @Body(new ZodPipe(createTaxRateSchema)) body: CreateTaxRateInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.accounts.createTaxRate(actor, body, meta);
  }

  @RequirePermission('billing.manage')
  @Put('tax-rates/:id')
  @ApiZodBody(updateTaxRateSchema)
  updateTaxRate(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateTaxRateSchema)) body: UpdateTaxRateInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.accounts.updateTaxRate(actor, id, body, meta);
  }

  @RequirePermission('billing.read')
  @Get('settings')
  settings(@CurrentPrincipal() actor: Principal) {
    return this.accounts.settings(actor);
  }

  /** An administrator's rule: the people who write invoices cannot switch their own check off. */
  @RequirePermission('facilities.manage')
  @Put('settings')
  @ApiZodBody(financeSettingsSchema)
  saveSettings(
    @Body(new ZodPipe(financeSettingsSchema)) body: FinanceSettingsInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.accounts.saveSettings(actor, body, meta);
  }

  @RequirePermission('billing.read')
  @Get('accounts/:id')
  account(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.accounts.account(actor, id);
  }

  @RequirePermission('billing.read')
  @Get('accounts/:id/statement')
  statement(
    @Param('id', ParseUUIDPipe) id: Id,
    @Query(new ZodPipe(financeRangeSchema)) query: FinanceRange,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.accounts.statement(actor, id, query);
  }

  @RequirePermission('billing.manage')
  @Get('accounts/:id/billable')
  billable(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.accounts.billable(actor, id);
  }

  @RequirePermission('billing.manage')
  @Post('accounts/:id/contacts')
  @ApiZodBody(billingContactSchema)
  addContact(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(billingContactSchema)) body: BillingContactInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.accounts.addContact(actor, id, body, meta);
  }

  @RequirePermission('billing.manage')
  @Delete('accounts/:id/contacts/:contactId')
  removeContact(
    @Param('id', ParseUUIDPipe) id: Id,
    @Param('contactId', ParseUUIDPipe) contactId: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.accounts.removeContact(actor, id, contactId, meta);
  }

  @RequirePermission('billing.manage')
  @Post('accounts/:id/agreements')
  @ApiZodBody(billingAgreementSchema)
  addAgreement(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(billingAgreementSchema)) body: BillingAgreementInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.accounts.addAgreement(actor, id, body, meta);
  }

  @RequirePermission('billing.manage')
  @HttpCode(200)
  @Post('accounts/:id/agreements/:agreementId/end')
  @ApiZodBody(endAgreementSchema)
  endAgreement(
    @Param('id', ParseUUIDPipe) id: Id,
    @Param('agreementId', ParseUUIDPipe) agreementId: Id,
    @Body(new ZodPipe(endAgreementSchema)) body: EndAgreementInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.accounts.endAgreement(actor, id, agreementId, body, meta);
  }

  @RequirePermission('billing.manage')
  @HttpCode(200)
  @Post('invoices/:id/approve')
  @ApiZodBody(invoiceActionSchema)
  approve(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(invoiceActionSchema)) body: InvoiceActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.billing.approve(actor, id, body.version, meta);
  }

  @RequirePermission('billing.manage')
  @HttpCode(200)
  @Post('invoices/:id/remind')
  remind(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.billing.remind(actor, id, meta);
  }

  @RequirePermission('billing.read')
  @Get('invoices/:id/pdf')
  invoicePdf(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.documents.invoice(actor, id, meta).then(attachment);
  }

  @RequirePermission('billing.read')
  @Get('adjustments/:id/pdf')
  creditNotePdf(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.documents.creditNote(actor, id, meta).then(attachment);
  }
}
