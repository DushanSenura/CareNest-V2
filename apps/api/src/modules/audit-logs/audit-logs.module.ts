import { Body, Controller, Get, HttpCode, Module, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type AuditQuery, auditQuerySchema } from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { AuditQueryService } from './audit-query.service.js';
import { AuditService } from './audit.service.js';

@ApiTags('audit logs')
@Controller('audit-logs')
export class AuditLogsController {
  constructor(
    private readonly queries: AuditQueryService,
    private readonly audit: AuditService,
  ) {}

  @RequirePermission('audit_logs.read')
  @Get()
  list(
    @Query(new ZodPipe(auditQuerySchema)) query: AuditQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.queries.list(actor, query);
  }

  /** A POST because it is recorded: exporting is itself an audited action. */
  @RequirePermission('audit_logs.read')
  @Post('export')
  @HttpCode(200)
  @ApiZodBody(auditQuerySchema)
  export(
    @Body(new ZodPipe(auditQuerySchema)) query: AuditQuery,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.queries.export(actor, query, meta);
  }

  @RequirePermission('security.monitor')
  @Get('verify')
  verify() {
    return this.audit.verifyChain();
  }
}

@Module({
  controllers: [AuditLogsController],
  providers: [AuditQueryService],
  exports: [AuditQueryService],
})
export class AuditLogsModule {}
