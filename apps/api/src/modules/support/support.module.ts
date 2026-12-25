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
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  supportCloseSchema,
  type SupportCloseInput,
  supportEscalateSchema,
  type SupportEscalateInput,
  supportQuerySchema,
  type SupportQuery,
  supportReplySchema,
  type SupportReplyInput,
  supportTicketSchema,
  type SupportTicketInput,
  supportUpdateSchema,
  type SupportUpdateInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { SupportService } from './support.service.js';

type Id = string;

@ApiTags('support')
@Controller('support-tickets')
export class SupportController {
  constructor(private readonly service: SupportService) {}

  @RequirePermission('support.use', 'support.manage')
  @Get()
  list(
    @Query(new ZodPipe(supportQuerySchema)) query: SupportQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('support.use')
  @Post()
  @ApiZodBody(supportTicketSchema)
  create(
    @Body(new ZodPipe(supportTicketSchema)) body: SupportTicketInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.create(actor, body, meta);
  }

  @RequirePermission('support.use', 'support.manage')
  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.detail(actor, id);
  }

  @RequirePermission('support.use', 'support.manage')
  @Post(':id/replies')
  @ApiZodBody(supportReplySchema)
  reply(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(supportReplySchema)) body: SupportReplyInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.reply(actor, id, body, meta);
  }

  @RequirePermission('support.manage')
  @Patch(':id')
  @ApiZodBody(supportUpdateSchema)
  update(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(supportUpdateSchema)) body: SupportUpdateInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.update(actor, id, body, meta);
  }

  @RequirePermission('support.manage')
  @Post(':id/escalate')
  @HttpCode(200)
  @ApiZodBody(supportEscalateSchema)
  escalate(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(supportEscalateSchema)) body: SupportEscalateInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.escalate(actor, id, body, meta);
  }

  @RequirePermission('support.use')
  @Post(':id/close')
  @HttpCode(200)
  @ApiZodBody(supportCloseSchema)
  close(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(supportCloseSchema)) body: SupportCloseInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.close(actor, id, body, meta);
  }
}

@Module({ controllers: [SupportController], providers: [SupportService] })
export class SupportModule {}
