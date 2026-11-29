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
  accessDecisionSchema,
  type AccessDecisionInput,
  acknowledgeSchema,
  type AcknowledgeInput,
  createAccessReviewSchema,
  type CreateAccessReviewInput,
  type PaginationQuery,
  paginationQuerySchema,
  securityQuerySchema,
  type SecurityQuery,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { AccessReviewsService } from './access-reviews.service.js';
import { SecurityEventsService } from './security-events.service.js';

type Id = string;

@ApiTags('security')
@Controller('security')
export class SecurityEventsController {
  constructor(private readonly service: SecurityEventsService) {}

  @RequirePermission('security.monitor', 'access_reviews.manage')
  @Get('overview')
  overview(@CurrentPrincipal() actor: Principal) {
    return this.service.overview(actor);
  }

  @RequirePermission('security.monitor', 'access_reviews.manage')
  @Get('events')
  events(
    @Query(new ZodPipe(securityQuerySchema)) query: SecurityQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('security.monitor', 'access_reviews.manage')
  @Post('events/:id/acknowledgement')
  @HttpCode(200)
  @ApiZodBody(acknowledgeSchema)
  async acknowledge(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(acknowledgeSchema)) body: AcknowledgeInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    await this.service.acknowledge(actor, id, body.note, meta);
    return { acknowledged: true };
  }

  @RequirePermission('backups.manage')
  @Get('backups')
  backups() {
    return this.service.backups();
  }
}

@ApiTags('access reviews')
@RequirePermission('access_reviews.manage')
@Controller('access-reviews')
export class AccessReviewsController {
  constructor(private readonly service: AccessReviewsService) {}

  @Get()
  list(
    @Query(new ZodPipe(paginationQuerySchema)) query: PaginationQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @Post()
  @ApiZodBody(createAccessReviewSchema)
  create(
    @Body(new ZodPipe(createAccessReviewSchema)) body: CreateAccessReviewInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.create(actor, body, meta);
  }

  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.detail(actor, id);
  }

  @Post(':id/items/:itemId/decision')
  @HttpCode(200)
  @ApiZodBody(accessDecisionSchema)
  async decide(
    @Param('id', ParseUUIDPipe) id: Id,
    @Param('itemId', ParseUUIDPipe) itemId: Id,
    @Body(new ZodPipe(accessDecisionSchema)) body: AccessDecisionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    await this.service.decide(actor, id, itemId, body, meta);
    return { decided: true };
  }

  @Post(':id/completion')
  @HttpCode(200)
  async complete(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    await this.service.complete(actor, id, meta);
    return { completed: true };
  }
}

@Module({
  controllers: [SecurityEventsController, AccessReviewsController],
  providers: [SecurityEventsService, AccessReviewsService],
})
export class SecurityAdminModule {}
