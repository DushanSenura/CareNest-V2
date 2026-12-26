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
  StreamableFile,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  createSavedReportSchema,
  type CreateSavedReportInput,
  reportExportSchema,
  type ReportExportInput,
  reportQuerySchema,
  type ReportQuery,
  updateSavedReportSchema,
  type UpdateSavedReportInput,
} from '@carenest/validation';
import { z } from 'zod';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { CareModule } from '../care/care.module.js';
import { HrModule } from '../hr/hr.module.js';
import { MessagingModule } from '../messaging/messaging.module.js';
import { ReportsService } from './reports.service.js';
import { SchedulingModule } from '../scheduling/scheduling.module.js';
import { ConfigurationModule } from '../configuration/configuration.module.js';
import { AlertsModule } from '../alerts/alerts.module.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { TREND_READERS, trends } from './trends.js';
import { SchedulerService } from './scheduler.service.js';

type Id = string;
const key = new ZodPipe(z.string().regex(/^[a-z]+\.[a-z]+$/));

@ApiTags('dashboard')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly prisma: PrismaService) {}

  @RequirePermission(...TREND_READERS)
  @Get('trends')
  trends(@CurrentPrincipal() actor: Principal) {
    return trends(this.prisma, actor);
  }
}

@ApiTags('reports')
@RequirePermission('reports.read')
@Controller('reports')
export class ReportsController {
  constructor(private readonly service: ReportsService) {}

  @Get()
  catalogue(@CurrentPrincipal() actor: Principal) {
    return this.service.catalogue(actor);
  }

  @Get('saved')
  saved(@CurrentPrincipal() actor: Principal) {
    return this.service.saved(actor);
  }

  @Post('saved')
  @ApiZodBody(createSavedReportSchema)
  save(
    @Body(new ZodPipe(createSavedReportSchema)) body: CreateSavedReportInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.save(actor, body, meta);
  }

  @Put('saved/:id')
  @ApiZodBody(updateSavedReportSchema)
  async change(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateSavedReportSchema)) body: UpdateSavedReportInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    await this.service.change(actor, id, body, meta);
    return { saved: true };
  }

  @RequirePermission('reports.export')
  @Post('saved/:id/run')
  @HttpCode(200)
  runNow(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.runNow(actor, id, meta);
  }

  @RequirePermission('reports.export')
  @Get('runs/:id/file')
  async download(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ): Promise<StreamableFile> {
    const file = await this.service.download(actor, id, meta);
    return new StreamableFile(file.stream, {
      type: file.mimeType,
      disposition: `attachment; filename="${file.fileName}"`,
    });
  }

  @Get(':key')
  run(
    @Param('key', key) reportKey: string,
    @Query(new ZodPipe(reportQuerySchema)) query: ReportQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.run(actor, reportKey, query);
  }

  /** A POST because it is recorded: exporting is itself an audited action. */
  @RequirePermission('reports.export')
  @Post(':key/export')
  @HttpCode(200)
  @ApiZodBody(reportExportSchema)
  export(
    @Param('key', key) reportKey: string,
    @Body(new ZodPipe(reportExportSchema)) body: ReportExportInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.export(actor, reportKey, body, meta);
  }
}

@Module({
  imports: [
    AlertsModule,
    ConfigurationModule,
    MessagingModule,
    HrModule,
    CareModule,
    SchedulingModule,
  ],
  controllers: [DashboardController, ReportsController],
  providers: [ReportsService, SchedulerService],
  exports: [ReportsService],
})
export class ReportingModule {}
