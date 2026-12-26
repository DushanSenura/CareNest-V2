import {
  Body,
  Controller,
  Get,
  HttpCode,
  Module,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  ALERT_KINDS,
  type AlertKindName,
  alertQuerySchema,
  type AlertQuery,
  alertRuleActionSchema,
  alertRuleSchema,
  type AlertRuleInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { CareAccess } from '../care/common.js';
import { StaffDirectory } from '../incidents/staff.js';
import { ALERT_READERS, AlertsService } from './alerts.service.js';

const kindPipe = new ParseEnumPipe(Object.fromEntries(ALERT_KINDS.map((kind) => [kind, kind])));

@ApiTags('alerts')
@Controller('alerts')
export class AlertsController {
  constructor(private readonly service: AlertsService) {}

  /** The list holds only the kinds the caller's permissions cover. */
  @RequirePermission(...ALERT_READERS)
  @Get()
  list(
    @Query(new ZodPipe(alertQuerySchema)) query: AlertQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission(...ALERT_READERS)
  @HttpCode(200)
  @Post(':id/acknowledgement')
  acknowledge(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.acknowledge(actor, id, meta);
  }

  @RequirePermission('facilities.manage', 'clinical_thresholds.approve')
  @Get('rules')
  rules(@CurrentPrincipal() actor: Principal) {
    return this.service.rules(actor);
  }

  @RequirePermission('facilities.manage')
  @Put('rules/:kind')
  @ApiZodBody(alertRuleSchema)
  saveRule(
    @Param('kind', kindPipe) kind: AlertKindName,
    @Body(new ZodPipe(alertRuleSchema)) body: AlertRuleInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.saveRule(actor, kind, body, meta);
  }

  @RequirePermission('clinical_thresholds.approve')
  @HttpCode(200)
  @Post('rules/:kind/approval')
  @ApiZodBody(alertRuleActionSchema)
  approve(
    @Param('kind', kindPipe) kind: AlertKindName,
    @Body(new ZodPipe(alertRuleActionSchema)) body: { version: number },
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.approveRule(actor, kind, body.version, meta);
  }
}

@Module({
  controllers: [AlertsController],
  providers: [AlertsService, CareAccess, StaffDirectory],
  exports: [AlertsService],
})
export class AlertsModule {}
