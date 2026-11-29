import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Module,
  Param,
  ParseEnumPipe,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import {
  accessDecisionGrantSchema,
  type AccessGrantDecisionInput,
  type AccessGrantInput,
  accessGrantSchema,
  type CorrectionQuery,
  correctionQuerySchema,
  type CorrectionRejectionInput,
  correctionRejectionSchema,
  type CorrectionRequestInput,
  correctionRequestSchema,
  type CreateDailyReportInput,
  createDailyReportSchema,
  type DailyAmendmentInput,
  dailyAmendmentSchema,
  type DailyBoardQuery,
  dailyBoardQuerySchema,
  DAILY_CATEGORIES,
  type DailyCategoryKey,
  type DailyDraftInput,
  dailyDraftSchema,
  type DailyEntryInput,
  dailyEntrySchema,
  type DailyMarkInput,
  dailyMarkSchema,
  type DailyReviewInput,
  dailyReviewSchema,
  type DailyScheduleInput,
  dailyScheduleSchema,
  type DailyStatisticsQuery,
  dailyStatisticsQuerySchema,
  type HistoryQuery,
  historyQuerySchema,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { StaffDirectory } from '../incidents/staff.js';
import { DailyAccess } from './access.js';
import { DailyAmendmentsService } from './amendments.service.js';
import { DailyGrantsService } from './grants.service.js';
import { DailyJobsService } from './jobs.service.js';
import { DailyReportsService } from './reports.service.js';
import { DailyStatisticsService } from './statistics.service.js';

const CATEGORY = Object.fromEntries(DAILY_CATEGORIES.map((key) => [key, key]));

const CONTRIBUTE = [
  'daily_reports.add_care_entry',
  'daily_reports.add_nursing_entry',
  'daily_reports.add_medical_entry',
] as const;

/** No route finalizes, unlocks or deletes a report. */
@ApiTags('daily resident reports')
@Controller('daily-reports')
export class DailyReportsController {
  constructor(
    private readonly reports: DailyReportsService,
    private readonly amendments: DailyAmendmentsService,
    private readonly jobs: DailyJobsService,
    private readonly counts: DailyStatisticsService,
  ) {}

  @RequirePermission('daily_reports.read')
  @Get()
  board(
    @Query(new ZodPipe(dailyBoardQuerySchema)) query: DailyBoardQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.reports.board(actor, query);
  }

  @RequirePermission('daily_reports.create')
  @Post()
  @ApiZodBody(createDailyReportSchema)
  create(
    @Body(new ZodPipe(createDailyReportSchema)) body: CreateDailyReportInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.reports.create(actor, body, meta);
  }

  @RequirePermission('daily_reports.monitor')
  @Get('statistics')
  statistics(
    @Query(new ZodPipe(dailyStatisticsQuerySchema)) query: DailyStatisticsQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.counts.statistics(actor, query);
  }

  @RequirePermission('daily_reports.monitor')
  @Get('jobs')
  status(@CurrentPrincipal() actor: Principal) {
    return this.jobs.status(actor);
  }

  @RequirePermission('daily_reports.manage_jobs')
  @Post('jobs/recovery')
  @HttpCode(200)
  recover(@CurrentPrincipal() actor: Principal, @Meta() meta: RequestMeta) {
    return this.jobs.recover(actor, meta);
  }

  @RequirePermission('daily_reports.request_amendment', 'daily_reports.amend_finalized')
  @Get('correction-requests')
  requests(
    @Query(new ZodPipe(correctionQuerySchema)) query: CorrectionQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.amendments.requests(actor, query);
  }

  @RequirePermission('daily_reports.amend_finalized')
  @Post('correction-requests/:id/rejection')
  @HttpCode(200)
  @ApiZodBody(correctionRejectionSchema)
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(correctionRejectionSchema)) body: CorrectionRejectionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.amendments.reject(actor, id, body, meta);
  }

  @RequirePermission('daily_reports.read')
  @Get(':id')
  detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.reports.detail(actor, id, meta);
  }

  @RequirePermission('daily_reports.read')
  @Get(':id/revisions/:number')
  revision(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('number', ParseIntPipe) number: number,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.reports.detail(actor, id, meta, number);
  }

  @RequirePermission('daily_reports.export')
  @Get(':id/export')
  async export(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('revision', new ParseIntPipe({ optional: true })) revision: number | undefined,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    const file = await this.reports.export(actor, id, revision, meta);
    return new StreamableFile(file.data, {
      type: 'application/pdf',
      disposition: `attachment; filename="${file.fileName}"`,
      length: file.data.length,
    });
  }

  @RequirePermission(...CONTRIBUTE)
  @Post(':id/entries')
  @ApiHeader({ name: 'idempotency-key', required: true })
  @ApiZodBody(dailyEntrySchema)
  add(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(dailyEntrySchema)) body: DailyEntryInput,
    @Headers('idempotency-key') key: string | undefined,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.reports.addEntry(actor, id, body, key, meta);
  }

  @RequirePermission(...CONTRIBUTE)
  @Put(':id/drafts/:category')
  @ApiZodBody(dailyDraftSchema)
  saveDraft(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('category', new ParseEnumPipe(CATEGORY)) category: DailyCategoryKey,
    @Body(new ZodPipe(dailyDraftSchema)) body: DailyDraftInput,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.reports.saveDraft(actor, id, category, body);
  }

  @RequirePermission(...CONTRIBUTE)
  @Delete(':id/drafts/:category')
  discardDraft(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('category', new ParseEnumPipe(CATEGORY)) category: DailyCategoryKey,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.reports.discardDraft(actor, id, category);
  }

  @RequirePermission(...CONTRIBUTE)
  @Post(':id/marks')
  @ApiZodBody(dailyMarkSchema)
  mark(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(dailyMarkSchema)) body: DailyMarkInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.reports.mark(actor, id, body, meta);
  }

  @RequirePermission('daily_reports.review')
  @Post(':id/review')
  @HttpCode(200)
  @ApiZodBody(dailyReviewSchema)
  review(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(dailyReviewSchema)) body: DailyReviewInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.reports.review(actor, id, body, meta);
  }

  @RequirePermission('daily_reports.amend_finalized')
  @Post(':id/amendments')
  @ApiZodBody(dailyAmendmentSchema)
  amend(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(dailyAmendmentSchema)) body: DailyAmendmentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.amendments.amend(actor, id, body, meta);
  }

  @RequirePermission('daily_reports.request_amendment')
  @Post(':id/correction-requests')
  @ApiZodBody(correctionRequestSchema)
  requestCorrection(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(correctionRequestSchema)) body: CorrectionRequestInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.amendments.requestCorrection(actor, id, body, meta);
  }
}

@ApiTags('daily resident reports')
@Controller()
export class ResidentReportsController {
  constructor(private readonly reports: DailyReportsService) {}

  @RequirePermission('daily_reports.read')
  @Get('residents/:residentId/daily-reports')
  history(
    @Param('residentId', ParseUUIDPipe) residentId: string,
    @Query(new ZodPipe(historyQuerySchema)) query: HistoryQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.reports.history(actor, residentId, query);
  }

  @RequirePermission('daily_reports.read')
  @Get('residents/:residentId/daily-reports-missing')
  missing(
    @Param('residentId', ParseUUIDPipe) residentId: string,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.reports.missingDays(actor, residentId);
  }

  @RequirePermission('daily_reports.read')
  @Get('residents/:residentId/daily-schedule')
  schedules(
    @Param('residentId', ParseUUIDPipe) residentId: string,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.reports.schedules(actor, residentId);
  }

  @RequirePermission('daily_reports.schedule')
  @Post('residents/:residentId/daily-schedule')
  @ApiZodBody(dailyScheduleSchema)
  addSchedule(
    @Param('residentId', ParseUUIDPipe) residentId: string,
    @Body(new ZodPipe(dailyScheduleSchema)) body: DailyScheduleInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.reports.addSchedule(actor, residentId, body, meta);
  }

  @RequirePermission('daily_reports.schedule')
  @Post('daily-schedule/:id/end')
  @HttpCode(200)
  endSchedule(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.reports.endSchedule(actor, id, meta);
  }
}

@ApiTags('exceptional record access')
@Controller('report-access-grants')
export class DailyGrantsController {
  constructor(private readonly service: DailyGrantsService) {}

  @RequirePermission('daily_reports.grant_access')
  @Get()
  list(@CurrentPrincipal() actor: Principal) {
    return this.service.list(actor);
  }

  @RequirePermission('daily_reports.grant_access')
  @Post()
  @ApiZodBody(accessGrantSchema)
  request(
    @Body(new ZodPipe(accessGrantSchema)) body: AccessGrantInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.request(actor, body, meta);
  }

  @RequirePermission('daily_reports.grant_access')
  @Post(':id/decision')
  @HttpCode(200)
  @ApiZodBody(accessDecisionGrantSchema)
  decide(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(accessDecisionGrantSchema)) body: AccessGrantDecisionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.decide(actor, id, body, meta);
  }

  @RequirePermission('daily_reports.grant_access')
  @Post(':id/revocation')
  @HttpCode(200)
  revoke(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.revoke(actor, id, meta);
  }
}

@Module({
  controllers: [DailyReportsController, ResidentReportsController, DailyGrantsController],
  providers: [
    StaffDirectory,
    DailyAccess,
    DailyReportsService,
    DailyAmendmentsService,
    DailyJobsService,
    DailyGrantsService,
    DailyStatisticsService,
  ],
})
export class DailyReportsModule {}
