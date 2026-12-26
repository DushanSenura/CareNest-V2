import {
  Body,
  Controller,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  type PaginationQuery,
  PLATFORM_SETTING_KEYS,
  type PlatformSettingKey,
  sessionQuerySchema,
  updateSettingSchema,
  type UpdateSettingInput,
} from '@carenest/validation';
import { z } from 'zod';
import {
  AuthenticatedOnly,
  CurrentPrincipal,
  Meta,
  RequirePermission,
} from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { HealthModule } from '../health/health.module.js';
import { PlatformService } from './platform.service.js';
import { PolicyService } from './policy.service.js';
import { securityPolicySchema, type SecurityPolicyInput } from '@carenest/validation';
import { SettingsService } from './settings.service.js';

const settingKey = new ZodPipe(z.enum(PLATFORM_SETTING_KEYS));
const jobParam = new ZodPipe(z.string().regex(/^[A-Za-z0-9:_-]{1,128}$/));

@ApiTags('platform')
@Controller('platform')
export class PlatformController {
  constructor(
    private readonly platform: PlatformService,
    private readonly settings: SettingsService,
    private readonly policy: PolicyService,
  ) {}

  /** The announcement and maintenance message every signed-in person may see. */
  @AuthenticatedOnly()
  @Get('notice')
  notice() {
    return this.settings.notice();
  }

  @RequirePermission('platform.monitor')
  @Get('overview')
  overview() {
    return this.platform.overview();
  }

  @RequirePermission('platform.monitor')
  @Get('health')
  health() {
    return this.platform.healthReport();
  }

  @RequirePermission('platform.monitor')
  @Post('jobs/:queue/:id/retry')
  @HttpCode(200)
  async retry(
    @Param('queue', jobParam) queue: string,
    @Param('id', jobParam) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    await this.platform.retryJob(actor, queue, id, meta);
    return { retried: true };
  }

  @RequirePermission('platform.monitor')
  @Get('integrations')
  integrations() {
    return this.platform.integrations();
  }

  @RequirePermission('platform_settings.manage')
  @Post('integrations/:key/test')
  @HttpCode(200)
  testIntegration(
    @Param('key', jobParam) key: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.platform.testIntegration(actor, key, meta);
  }

  @RequirePermission('platform_settings.manage')
  @Get('settings')
  listSettings() {
    return this.settings.list();
  }

  @RequirePermission('platform_settings.manage')
  @Get('security-policy')
  securityPolicy() {
    return this.policy.read();
  }

  @RequirePermission('platform_settings.manage')
  @Put('security-policy')
  @ApiZodBody(securityPolicySchema)
  updateSecurityPolicy(
    @Body(new ZodPipe(securityPolicySchema)) body: SecurityPolicyInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.policy.update(actor, body, meta);
  }

  @RequirePermission('platform_settings.manage')
  @Put('settings/:key')
  @ApiZodBody(updateSettingSchema)
  updateSetting(
    @Param('key', settingKey) key: PlatformSettingKey,
    @Body(new ZodPipe(updateSettingSchema)) body: UpdateSettingInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.settings.update(actor, key, body, meta);
  }
}

@ApiTags('security')
@RequirePermission('security.monitor', 'sessions.manage')
@Controller('security')
export class SecurityController {
  constructor(private readonly platform: PlatformService) {}

  @Get('sessions')
  sessions(
    @Query(new ZodPipe(sessionQuerySchema)) query: PaginationQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.platform.listSessions(actor, query);
  }

  @Post('sessions/:id/revoke')
  @HttpCode(200)
  async revoke(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    await this.platform.revokeSession(actor, id, meta);
    return { revoked: true };
  }
}

@Module({
  imports: [AuditLogsModule, HealthModule],
  controllers: [PlatformController, SecurityController],
  providers: [PlatformService],
})
export class PlatformModule {}
