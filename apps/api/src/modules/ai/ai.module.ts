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
  aiDraftSchema,
  type AiDraftInput,
  aiReviewSchema,
  type AiReviewInput,
  type PaginationQuery,
  paginationQuerySchema,
} from '@carenest/validation';
import {
  CurrentPrincipal,
  Meta,
  RequirePermission,
  SensitiveRateLimit,
} from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { ReportingModule } from '../reporting/reporting.module.js';
import { AiService } from './ai.service.js';
import { AiProviders } from './provider.js';

@ApiTags('ai assistance')
@RequirePermission('ai.use')
@Controller('ai')
export class AiController {
  constructor(private readonly service: AiService) {}

  @Get('options')
  options(@CurrentPrincipal() actor: Principal) {
    return this.service.options(actor);
  }

  @Get('drafts')
  list(
    @Query(new ZodPipe(paginationQuerySchema)) query: PaginationQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @SensitiveRateLimit()
  @Post('drafts')
  @ApiZodBody(aiDraftSchema)
  draft(
    @Body(new ZodPipe(aiDraftSchema)) body: AiDraftInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.draft(actor, body, meta);
  }

  @Post('drafts/:id/review')
  @HttpCode(200)
  @ApiZodBody(aiReviewSchema)
  async review(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(aiReviewSchema)) body: AiReviewInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    await this.service.review(actor, id, body, meta);
    return { reviewed: true };
  }
}

@Module({
  imports: [ReportingModule],
  controllers: [AiController],
  providers: [AiService, AiProviders],
})
export class AiModule {}
