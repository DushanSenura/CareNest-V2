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
  monthSchema,
  type MorningDraftInput,
  morningDraftSchema,
  type MorningScheduleInput,
  morningScheduleSchema,
  type RoundRecordInput,
  roundRecordSchema,
  type RoundViewQuery,
  roundViewQuerySchema,
  type ChartsQuery,
  type ReportListQuery,
  reportListQuerySchema,
  chartsQuerySchema,
  type TimelineQuery,
  timelineQuerySchema,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { StaffDirectory } from '../incidents/staff.js';
import { DailyAccess } from './access.js';
import { DailyAmendmentsService } from './amendments.service.js';
import { DailyGrantsService } from './grants.service.js';
import { DailyJobsService } from './jobs.service.js';
import { DailyMorningService } from './morning.service.js';
import { DailyReportsService } from './reports.service.js';
import { DailyRoundsService } from './rounds.service.js';
import { DailyBrowseService } from './browse.service.js';
import { DailyChartsService } from './charts.service.js';
import { DailyInstructionsService } from './instructions.service.js';
import { DailySummaryService } from './summary.service.js';
import { DailyTimelineService } from './timeline.service.js';
import { DailyStatisticsService } from './statistics.service.js';

const CATEGORY = Object.fromEntries(DAILY_CATEGORIES.map((key) => [key, key]));

const CONTRIBUTE = [
  'daily_reports.add_care_entry',
  'daily_reports.add_nursing_entry',
  'daily_reports.add_medical_entry',
] as const;

const CONFIGURE = [
  'daily_reports.schedule',
  'support_plans.write_clinical',
  'facility_settings.manage',
] as const;

/**
 * The working view holds plans, medicines and needs, so it is for those who give or oversee
 * care, not everyone who reads reports.
 */
const MORNING_READERS = ['daily_care.read', ...CONTRIBUTE] as const;

@ApiTags('daily resident reports')
@Controller('daily-reports/morning')
export class DailyMorningController {
  constructor(private readonly morning: DailyMorningService) {}

  @RequirePermission(...MORNING_READERS)
  @Get('residents')
  residents(@CurrentPrincipal() actor: Principal) {
    return this.morning.residents(actor);
  }

  @RequirePermission(...MORNING_READERS)
  @Get('residents/:residentId')
  view(
    @Param('residentId', ParseUUIDPipe) residentId: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.morning.view(actor, residentId, meta);
  }

  @RequirePermission(...MORNING_READERS)
  @Get('residents/:residentId/bowel/:month')
  bowel(
    @Param('residentId', ParseUUIDPipe) residentId: string,
    @Param('month', new ZodPipe(monthSchema)) month: string,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.morning.bowel(actor, residentId, month);
  }

  @RequirePermission(...CONFIGURE)
  @Post('residents/:residentId/schedules')
  @ApiZodBody(morningScheduleSchema)
  addSchedule(
    @Param('residentId', ParseUUIDPipe) residentId: string,
    @Body(new ZodPipe(morningScheduleSchema)) body: MorningScheduleInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.morning.addSchedule(actor, residentId, body, meta);
  }

  @RequirePermission(...CONFIGURE)
  @Post('residents/:residentId/schedules/:id/end')
  @HttpCode(200)
  endSchedule(
    @Param('residentId', ParseUUIDPipe) residentId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.morning.endSchedule(actor, residentId, id, meta);
  }
}

/** The afternoon, evening and night rounds, and the morning's day at a glance. */
@ApiTags('daily resident reports')
@Controller('daily-reports/rounds')
export class DailyRoundsController {
  constructor(private readonly rounds: DailyRoundsService) {}

  @RequirePermission(...MORNING_READERS)
  @Get('residents/:residentId')
  view(
    @Param('residentId', ParseUUIDPipe) residentId: string,
    @Query(new ZodPipe(roundViewQuerySchema)) query: RoundViewQuery,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.rounds.view(actor, residentId, query, meta);
  }

  @RequirePermission(...CONTRIBUTE)
  @Post('residents/:residentId/records')
  @ApiZodBody(roundRecordSchema)
  @ApiHeader({ name: 'idempotency-key', required: false })
  record(
    @Param('residentId', ParseUUIDPipe) residentId: string,
    @Body(new ZodPipe(roundRecordSchema)) body: RoundRecordInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
    @Headers('idempotency-key') key: string | undefined,
  ) {
    return this.rounds.record(actor, residentId, body, meta, key);
  }
}

/** A resident's day in the order it happened, from every place care is recorded. */
@ApiTags('daily resident reports')
@Controller('daily-reports/timeline')
export class DailyTimelineController {
  constructor(private readonly timeline: DailyTimelineService) {}

  @RequirePermission('daily_reports.read', ...MORNING_READERS)
  @Get('residents/:residentId')
  view(
    @Param('residentId', ParseUUIDPipe) residentId: string,
    @Query(new ZodPipe(timelineQuerySchema)) query: TimelineQuery,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.timeline.view(actor, residentId, query, meta);
  }
}

/** The plans that tell staff how to help one resident, read together. */
@ApiTags('daily resident reports')
@Controller('daily-reports/instructions')
export class DailyInstructionsController {
  constructor(private readonly instructions: DailyInstructionsService) {}

  @RequirePermission('daily_reports.read', ...MORNING_READERS)
  @Get('residents/:residentId')
  view(
    @Param('residentId', ParseUUIDPipe) residentId: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.instructions.view(actor, residentId, meta);
  }
}

/** Measures recorded for a resident over a period, as figures to chart. */
@ApiTags('daily resident reports')
@Controller('daily-reports/charts')
export class DailyChartsController {
  constructor(private readonly charts: DailyChartsService) {}

  @RequirePermission('daily_reports.read', ...MORNING_READERS)
  @Get('residents/:residentId')
  view(
    @Param('residentId', ParseUUIDPipe) residentId: string,
    @Query(new ZodPipe(chartsQuerySchema)) query: ChartsQuery,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.charts.view(actor, residentId, query, meta);
  }
}

/** A resident's day at a glance, for handover. */
@ApiTags('daily resident reports')
@Controller('daily-reports/summary')
export class DailySummaryController {
  constructor(private readonly summary: DailySummaryService) {}

  @RequirePermission('daily_reports.read', ...MORNING_READERS)
  @Get('residents/:residentId')
  view(
    @Param('residentId', ParseUUIDPipe) residentId: string,
    @Query(new ZodPipe(timelineQuerySchema)) query: TimelineQuery,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.summary.view(actor, residentId, query, meta);
  }
}

/** No route finalizes, unlocks or deletes a report. */
@ApiTags('daily resident reports')
@Controller('daily-reports')
export class DailyReportsController {
  constructor(
    private readonly reports: DailyReportsService,
    private readonly amendments: DailyAmendmentsService,
    private readonly jobs: DailyJobsService,
    private readonly counts: DailyStatisticsService,
    private readonly browse: DailyBrowseService,
  ) {}

  /** Saved reports, or drafts, across days. Declared before `:id`, which would take `list`. */
  @RequirePermission('daily_reports.read')
  @Get('list')
  list(
    @Query(new ZodPipe(reportListQuerySchema)) query: ReportListQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.browse.list(actor, query);
  }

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
  @Put(':id/morning-draft')
  @ApiZodBody(morningDraftSchema)
  saveMorningDraft(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(morningDraftSchema)) body: MorningDraftInput,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.reports.saveMorningDraft(actor, id, body);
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
  controllers: [
    DailyMorningController,
    DailyRoundsController,
    DailyTimelineController,
    DailySummaryController,
    DailyChartsController,
    DailyInstructionsController,
    DailyReportsController,
    ResidentReportsController,
    DailyGrantsController,
  ],
  providers: [
    StaffDirectory,
    DailyAccess,
    DailyReportsService,
    DailyMorningService,
    DailyRoundsService,
    DailyTimelineService,
    DailySummaryService,
    DailyChartsService,
    DailyBrowseService,
    DailyInstructionsService,
    DailyAmendmentsService,
    DailyJobsService,
    DailyGrantsService,
    DailyStatisticsService,
  ],
})
export class DailyReportsModule {}
