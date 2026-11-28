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
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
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

@Module({ controllers: [SubscriptionsController], providers: [SubscriptionsService] })
export class SubscriptionsModule {}
