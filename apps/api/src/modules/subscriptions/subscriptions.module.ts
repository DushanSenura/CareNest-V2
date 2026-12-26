import {
  Body,
  Controller,
  Get,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  HttpCode,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  assignSubscriptionSchema,
  type AssignSubscriptionInput,
  createPlanSchema,
  type CreatePlanInput,
  type PaginationQuery,
  paginationQuerySchema,
  updatePlanSchema,
  type UpdatePlanInput,
  graceDaysSchema,
  type GraceDaysInput,
  renewSubscriptionSchema,
  type RenewSubscriptionInput,
  platformInvoiceSchema,
  type PlatformInvoiceInput,
  platformPaymentSchema,
  type PlatformPaymentInput,
  platformReasonSchema,
  type PlatformReasonInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { PlatformBillingService } from './billing.service.js';
import { SubscriptionsService } from './subscriptions.service.js';

@ApiTags('subscriptions')
@RequirePermission('subscriptions.manage')
@Controller('subscriptions')
export class SubscriptionsController {
  constructor(private readonly service: SubscriptionsService) {}

  @Get('plans')
  plans(@Query(new ZodPipe(paginationQuerySchema)) query: PaginationQuery) {
    return this.service.listPlans(query);
  }

  @Post('plans')
  @ApiZodBody(createPlanSchema)
  createPlan(
    @Body(new ZodPipe(createPlanSchema)) body: CreatePlanInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createPlan(actor, body, meta);
  }

  @Patch('plans/:id')
  @ApiZodBody(updatePlanSchema)
  updatePlan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updatePlanSchema)) body: UpdatePlanInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updatePlan(actor, id, body, meta);
  }

  @Get('organizations')
  list(@Query(new ZodPipe(paginationQuerySchema)) query: PaginationQuery) {
    return this.service.list(query);
  }

  @Get('organizations/:id')
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.detail(id);
  }

  @Put('organizations/:id')
  @ApiZodBody(assignSubscriptionSchema)
  assign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(assignSubscriptionSchema)) body: AssignSubscriptionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.assign(actor, id, body, meta);
  }
}

@ApiTags('subscriptions')
@RequirePermission('subscriptions.manage')
@Controller('subscriptions')
export class PlatformBillingController {
  constructor(
    private readonly billing: PlatformBillingService,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  @Put('grace-period')
  @ApiZodBody(graceDaysSchema)
  grace(
    @Body(new ZodPipe(graceDaysSchema)) body: GraceDaysInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.billing.saveGraceDays(actor, body.days, meta);
  }

  @HttpCode(200)
  @Post('organizations/:id/renew')
  @ApiZodBody(renewSubscriptionSchema)
  renew(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(renewSubscriptionSchema)) body: RenewSubscriptionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.subscriptions.renew(actor, id, body.months, meta);
  }

  @Post('organizations/:id/invoices')
  @ApiZodBody(platformInvoiceSchema)
  raise(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(platformInvoiceSchema)) body: PlatformInvoiceInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.billing.raise(actor, id, body, meta);
  }

  @Post('invoices/:id/payments')
  @ApiZodBody(platformPaymentSchema)
  pay(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(platformPaymentSchema)) body: PlatformPaymentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.billing.pay(actor, id, body, meta);
  }

  @HttpCode(200)
  @Post('invoices/:id/void')
  @ApiZodBody(platformReasonSchema)
  voidInvoice(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(platformReasonSchema)) body: PlatformReasonInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.billing.void(actor, id, body.reason, meta);
  }

  @HttpCode(200)
  @Post('payments/:id/reversal')
  @ApiZodBody(platformReasonSchema)
  reverse(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(platformReasonSchema)) body: PlatformReasonInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.billing.reverse(actor, id, body.reason, meta);
  }
}

@Module({
  controllers: [SubscriptionsController, PlatformBillingController],
  providers: [SubscriptionsService, PlatformBillingService],
})
export class SubscriptionsModule {}
