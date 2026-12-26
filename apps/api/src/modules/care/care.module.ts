import {
  BadRequestException,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import {
  type SupportActionInput,
  supportActionSchema,
  type SupportApprovalInput,
  supportApprovalSchema,
  type SupportPlanInput,
  supportPlanSchema,
  assigneeQuerySchema,
  assessmentRecordSchema,
  type AssessmentRecordInput,
  carePlanQuerySchema,
  type CarePlanQuery,
  careReportQuerySchema,
  type CareReportQuery,
  checklistQuerySchema,
  type ChecklistQuery,
  correctCareSchema,
  type CorrectCareInput,
  createCarePlanSchema,
  type CreateCarePlanInput,
  createHandoverSchema,
  type CreateHandoverInput,
  createTaskSchema,
  type CreateTaskInput,
  escalateTaskSchema,
  type EscalateTaskInput,
  taskDependencySchema,
  type TaskDependencyInput,
  verifyTaskSchema,
  type VerifyTaskInput,
  createTemplateSchema,
  type CreateTemplateInput,
  goalProgressSchema,
  type GoalProgressInput,
  handoverQuerySchema,
  type HandoverQuery,
  historyQuerySchema,
  type HistoryQuery,
  observationSchema,
  type ObservationInput,
  planActionSchema,
  type PlanActionInput,
  planReviewSchema,
  type PlanReviewInput,
  recordCareSchema,
  type RecordCareInput,
  returnPlanSchema,
  type ReturnPlanInput,
  taskQuerySchema,
  type TaskQuery,
  taskStatusSchema,
  type TaskStatusInput,
  updateCarePlanSchema,
  type UpdateCarePlanInput,
  updateTaskSchema,
  type UpdateTaskInput,
  updateTemplateSchema,
  type UpdateTemplateInput,
  taskCheckSchema,
  type TaskCheckInput,
  taskChecklistSchema,
  type TaskChecklistInput,
  taskCommentSchema,
  type TaskCommentInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { TaskCollaborationService } from './collaboration.service.js';
import { CareAccess } from './common.js';
import { MAX_FILE_BYTES } from '../documents/files.js';
import { DailyCareService } from './daily.service.js';
import { PlansService } from './plans.service.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { TeamworkService } from './teamwork.service.js';
import { SupportPlansService } from './support-plans.service.js';

type Id = string;

@ApiTags('care plans')
@Controller('care')
export class PlansController {
  constructor(private readonly service: PlansService) {}

  @RequirePermission('care_plans.read', 'daily_care.read', 'tasks.manage')
  @Get('residents')
  residents(@CurrentPrincipal() actor: Principal) {
    return this.service.residents(actor);
  }

  @RequirePermission('assessments.read')
  @Get('residents/:id/assessments')
  assessments(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.assessments(actor, id);
  }

  @RequirePermission('assessments.create')
  @Post('residents/:id/assessments')
  @ApiZodBody(assessmentRecordSchema)
  assess(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(assessmentRecordSchema)) body: AssessmentRecordInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.assess(actor, id, body, meta);
  }

  @RequirePermission('care_plans.read')
  @Get('plans')
  list(
    @Query(new ZodPipe(carePlanQuerySchema)) query: CarePlanQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('care_plans.read')
  @Get('plans/:id')
  detail(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.detail(actor, id);
  }

  @RequirePermission('care_plans.create')
  @Post('plans')
  @ApiZodBody(createCarePlanSchema)
  create(
    @Body(new ZodPipe(createCarePlanSchema)) body: CreateCarePlanInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.create(actor, body, meta);
  }

  @RequirePermission('care_plans.update')
  @Put('plans/:id')
  @ApiZodBody(updateCarePlanSchema)
  update(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateCarePlanSchema)) body: UpdateCarePlanInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.update(actor, id, body, meta);
  }

  @RequirePermission('care_plans.update')
  @Post('plans/:id/submit')
  @HttpCode(200)
  @ApiZodBody(planActionSchema)
  submit(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(planActionSchema)) body: PlanActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.submit(actor, id, body, meta);
  }

  @RequirePermission('care_plans.review')
  @Post('plans/:id/approve')
  @HttpCode(200)
  @ApiZodBody(planActionSchema)
  approve(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(planActionSchema)) body: PlanActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.approve(actor, id, body, meta);
  }

  @RequirePermission('care_plans.review')
  @Post('plans/:id/return')
  @HttpCode(200)
  @ApiZodBody(returnPlanSchema)
  return(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(returnPlanSchema)) body: ReturnPlanInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.return(actor, id, body, meta);
  }

  @RequirePermission('care_plans.review')
  @Post('plans/:id/reviews')
  @ApiZodBody(planReviewSchema)
  review(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(planReviewSchema)) body: PlanReviewInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.review(actor, id, body, meta);
  }

  @RequirePermission('care_plans.update', 'daily_care.create')
  @Post('goals/:id/progress')
  @ApiZodBody(goalProgressSchema)
  progress(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(goalProgressSchema)) body: GoalProgressInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.progress(actor, id, body, meta);
  }

  @RequirePermission('care_plans.read')
  @Get('templates')
  templates(@CurrentPrincipal() actor: Principal) {
    return this.service.templates(actor);
  }

  @RequirePermission('care_plans.create')
  @Post('templates')
  @ApiZodBody(createTemplateSchema)
  createTemplate(
    @Body(new ZodPipe(createTemplateSchema)) body: CreateTemplateInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createTemplate(actor, body, meta);
  }

  @RequirePermission('care_plans.create')
  @Put('templates/:id')
  @ApiZodBody(updateTemplateSchema)
  updateTemplate(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateTemplateSchema)) body: UpdateTemplateInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateTemplate(actor, id, body, meta);
  }
}

@ApiTags('daily care')
@Controller('care')
export class DailyCareController {
  constructor(private readonly service: DailyCareService) {}

  @RequirePermission('care_plans.read', 'daily_care.read', 'tasks.read')
  @Get('summary')
  summary(@CurrentPrincipal() actor: Principal) {
    return this.service.summary(actor);
  }

  @RequirePermission('daily_care.read')
  @Get('checklist')
  checklist(
    @Query(new ZodPipe(checklistQuerySchema)) query: ChecklistQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.checklist(actor, query);
  }

  @RequirePermission('daily_care.create')
  @Post('records')
  @ApiZodBody(recordCareSchema)
  create(
    @Body(new ZodPipe(recordCareSchema)) body: RecordCareInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
    @Headers('idempotency-key') key: string | undefined,
  ) {
    return this.service.create(actor, body, meta, key);
  }

  @RequirePermission('daily_care.create', 'daily_care.review')
  @Post('records/:id/corrections')
  @ApiZodBody(correctCareSchema)
  correct(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(correctCareSchema)) body: CorrectCareInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.correct(actor, id, body, meta);
  }

  @RequirePermission('daily_care.read')
  @Get('residents/:id/records')
  history(
    @Param('id', ParseUUIDPipe) id: Id,
    @Query(new ZodPipe(historyQuerySchema)) query: HistoryQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.history(actor, id, query);
  }

  @RequirePermission('observations.read')
  @Get('residents/:id/observations')
  observations(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.observations(actor, id);
  }

  @RequirePermission('observations.create')
  @Post('residents/:id/observations')
  @ApiZodBody(observationSchema)
  observe(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(observationSchema)) body: ObservationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.observe(actor, id, body, meta);
  }

  @RequirePermission('reports.read')
  @Get('reports')
  report(
    @Query(new ZodPipe(careReportQuerySchema)) query: CareReportQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.report(actor, query);
  }

  @RequirePermission('reports.export')
  @Post('reports/export')
  @HttpCode(200)
  @ApiZodBody(careReportQuerySchema)
  export(
    @Body(new ZodPipe(careReportQuerySchema)) body: CareReportQuery,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.export(actor, body, meta);
  }
}

@ApiTags('care teamwork')
@Controller('care')
export class TeamworkController {
  constructor(private readonly service: TeamworkService) {}

  @RequirePermission('tasks.read')
  @Get('tasks')
  tasks(
    @Query(new ZodPipe(taskQuerySchema)) query: TaskQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.tasks(actor, query);
  }

  @RequirePermission('tasks.manage')
  @Get('assignees')
  assignees(
    @Query(new ZodPipe(assigneeQuerySchema)) query: { facilityId: string; residentId?: string },
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.assignees(actor, query.facilityId, query.residentId);
  }

  @RequirePermission('tasks.manage')
  @Post('tasks')
  @ApiZodBody(createTaskSchema)
  createTask(
    @Body(new ZodPipe(createTaskSchema)) body: CreateTaskInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createTask(actor, body, meta);
  }

  @RequirePermission('tasks.manage')
  @Patch('tasks/:id')
  @ApiZodBody(updateTaskSchema)
  updateTask(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateTaskSchema)) body: UpdateTaskInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateTask(actor, id, body, meta);
  }

  @RequirePermission('tasks.update_assigned', 'tasks.manage')
  @Post('tasks/:id/status')
  @HttpCode(200)
  @ApiZodBody(taskStatusSchema)
  status(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(taskStatusSchema)) body: TaskStatusInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.setStatus(actor, id, body, meta);
  }

  @RequirePermission('tasks.manage')
  @Post('tasks/:id/verification')
  @HttpCode(200)
  @ApiZodBody(verifyTaskSchema)
  verify(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(verifyTaskSchema)) body: VerifyTaskInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.verify(actor, id, body, meta);
  }

  @RequirePermission('tasks.update_assigned', 'tasks.manage')
  @Post('tasks/:id/escalation')
  @HttpCode(200)
  @ApiZodBody(escalateTaskSchema)
  escalate(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(escalateTaskSchema)) body: EscalateTaskInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.escalate(actor, id, body, meta);
  }

  @RequirePermission('tasks.manage')
  @Post('tasks/:id/dependencies')
  @HttpCode(200)
  @ApiZodBody(taskDependencySchema)
  addDependency(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(taskDependencySchema)) body: TaskDependencyInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addDependency(actor, id, body, meta);
  }

  @RequirePermission('tasks.manage')
  @Post('tasks/:id/dependencies/removal')
  @HttpCode(200)
  @ApiZodBody(taskDependencySchema)
  removeDependency(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(taskDependencySchema)) body: TaskDependencyInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.removeDependency(actor, id, body, meta);
  }

  @RequirePermission('daily_care.read')
  @Get('handovers')
  handovers(
    @Query(new ZodPipe(handoverQuerySchema)) query: HandoverQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.handovers(actor, query);
  }

  @RequirePermission('daily_care.create', 'observations.create')
  @Post('handovers')
  @ApiZodBody(createHandoverSchema)
  createHandover(
    @Body(new ZodPipe(createHandoverSchema)) body: CreateHandoverInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createHandover(actor, body, meta);
  }

  @RequirePermission('daily_care.read')
  @Post('handovers/:id/acknowledgement')
  @HttpCode(200)
  acknowledge(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.acknowledge(actor, id, meta);
  }
}

@ApiTags('task collaboration')
@Controller('care')
export class CollaborationController {
  constructor(private readonly service: TaskCollaborationService) {}

  @RequirePermission('tasks.read')
  @Get('tasks/:id')
  detail(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.detail(actor, id);
  }

  @RequirePermission('tasks.update_assigned', 'tasks.manage')
  @Post('tasks/:id/checklist')
  @ApiZodBody(taskChecklistSchema)
  addItem(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(taskChecklistSchema)) body: TaskChecklistInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addItem(actor, id, body, meta);
  }

  @RequirePermission('tasks.update_assigned', 'tasks.manage')
  @Post('task-items/:id')
  @HttpCode(200)
  @ApiZodBody(taskCheckSchema)
  check(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(taskCheckSchema)) body: TaskCheckInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.check(actor, id, body, meta);
  }

  @RequirePermission('tasks.update_assigned', 'tasks.manage')
  @Post('tasks/:id/comments')
  @ApiZodBody(taskCommentSchema)
  comment(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(taskCommentSchema)) body: TaskCommentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.comment(actor, id, body, meta);
  }

  @RequirePermission('tasks.update_assigned', 'tasks.manage')
  @Post('tasks/:id/attachments')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 1 } }),
  )
  attach(
    @Param('id', ParseUUIDPipe) id: Id,
    @UploadedFile() file: { originalname: string; buffer: Buffer } | undefined,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    if (!file) {
      throw new BadRequestException({
        code: 'FILE_REFUSED',
        message: 'Choose a file.',
        details: [{ path: 'file', message: 'Choose a file.' }],
      });
    }
    return this.service.attach(actor, id, file, meta);
  }

  @RequirePermission('tasks.read')
  @Get('task-attachments/:id/download')
  async download(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    const file = await this.service.download(actor, id);
    return new StreamableFile(file.stream, {
      type: file.mimeType,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      length: file.sizeBytes,
    });
  }
}

@ApiTags('interim support plans')
@Controller('care/residents/:residentId/support-plan')
export class SupportPlansController {
  constructor(private readonly service: SupportPlansService) {}

  @RequirePermission('care_plans.read')
  @Get()
  view(
    @Param('residentId', ParseUUIDPipe) residentId: string,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.view(actor, residentId);
  }

  @RequirePermission('support_plans.write', 'support_plans.write_clinical')
  @Put()
  @ApiZodBody(supportPlanSchema)
  save(
    @Param('residentId', ParseUUIDPipe) residentId: string,
    @Body(new ZodPipe(supportPlanSchema)) body: SupportPlanInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.save(actor, residentId, body, meta);
  }

  @RequirePermission('support_plans.write_clinical')
  @Post('clinical-signature')
  @HttpCode(200)
  @ApiZodBody(supportActionSchema)
  sign(
    @Param('residentId', ParseUUIDPipe) residentId: string,
    @Body(new ZodPipe(supportActionSchema)) body: SupportActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.signClinical(actor, residentId, body, meta);
  }

  @RequirePermission('support_plans.approve')
  @Post('approval')
  @HttpCode(200)
  @ApiZodBody(supportApprovalSchema)
  approve(
    @Param('residentId', ParseUUIDPipe) residentId: string,
    @Body(new ZodPipe(supportApprovalSchema)) body: SupportApprovalInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.approve(actor, residentId, body, meta);
  }
}

@Module({
  imports: [NotificationsModule],
  exports: [TeamworkService],
  controllers: [
    PlansController,
    DailyCareController,
    TeamworkController,
    CollaborationController,
    SupportPlansController,
  ],
  providers: [
    SupportPlansService,
    CareAccess,
    DailyCareService,
    PlansService,
    TeamworkService,
    TaskCollaborationService,
  ],
})
export class CareModule {}
