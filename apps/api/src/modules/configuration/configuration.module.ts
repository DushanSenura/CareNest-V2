import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Module,
  Post,
  Put,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import {
  type BackupPolicyInput,
  backupPolicySchema,
  type OrganizationSettingsInput,
  organizationSettingsSchema,
} from '@carenest/validation';
import {
  AuthenticatedOnly,
  CurrentPrincipal,
  Meta,
  RequirePermission,
} from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { MAX_FILE_BYTES } from '../documents/files.js';
import { BackupPolicyService } from './backup-policy.service.js';
import { OrganizationSettingsService } from './organization-settings.service.js';
import { StorageQuotaGuard } from './storage-quota.guard.js';

@ApiTags('organization-settings')
@Controller('organization-settings')
export class OrganizationSettingsController {
  constructor(private readonly service: OrganizationSettingsService) {}

  @RequirePermission('facilities.manage')
  @Get()
  read(@CurrentPrincipal() actor: Principal) {
    return this.service.read(actor);
  }

  @RequirePermission('facilities.manage')
  @Put()
  @ApiZodBody(organizationSettingsSchema)
  update(
    @Body(new ZodPipe(organizationSettingsSchema)) body: OrganizationSettingsInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.update(actor, body, meta);
  }

  @RequirePermission('facilities.manage')
  @Post('logo')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 0 } }),
  )
  setLogo(
    @UploadedFile() file: { originalname: string; buffer: Buffer } | undefined,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    if (!file) throw new BadRequestException({ code: 'FILE_REFUSED', message: 'Choose a file.' });
    return this.service.setLogo(actor, file, meta);
  }

  // Everyone of the organization sees its logo; the service reads only their own.
  @AuthenticatedOnly()
  @Get('logo')
  async logo(@CurrentPrincipal() actor: Principal) {
    const file = await this.service.logo(actor);
    return new StreamableFile(file.stream as never, { type: file.mimeType });
  }
}

@ApiTags('backups')
@RequirePermission('platform_settings.manage')
@Controller('platform/backup-policy')
export class BackupPolicyController {
  constructor(private readonly service: BackupPolicyService) {}

  @Get()
  read() {
    return this.service.read();
  }

  @Put()
  @ApiZodBody(backupPolicySchema)
  update(
    @Body(new ZodPipe(backupPolicySchema)) body: BackupPolicyInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.update(actor, body, meta);
  }
}

@Module({
  controllers: [OrganizationSettingsController, BackupPolicyController],
  providers: [
    OrganizationSettingsService,
    BackupPolicyService,
    // Registered after the sign-in guards, so the organization is known.
    { provide: APP_GUARD, useClass: StorageQuotaGuard },
  ],
  exports: [BackupPolicyService],
})
export class ConfigurationModule {}
