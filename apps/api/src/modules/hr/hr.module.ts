import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import {
  acknowledgeReviewSchema,
  type AcknowledgeReviewInput,
  archiveEmployeeDocumentSchema,
  type ArchiveEmployeeDocumentInput,
  attendanceQuerySchema,
  type AttendanceQuery,
  cancelLeaveSchema,
  type CancelLeaveInput,
  checklistItemSchema,
  type ChecklistItemInput,
  checklistToggleSchema,
  type ChecklistToggleInput,
  clockSchema,
  type ClockInput,
  completeOffboardingSchema,
  type CompleteOffboardingInput,
  contractSchema,
  type ContractInput,
  correctAttendanceSchema,
  type CorrectAttendanceInput,
  createAttendanceSchema,
  type CreateAttendanceInput,
  createCredentialSchema,
  type CreateCredentialInput,
  createEmployeeSchema,
  type CreateEmployeeInput,
  createPerformanceReviewSchema,
  type CreatePerformanceReviewInput,
  credentialQuerySchema,
  type CredentialQuery,
  decideLeaveSchema,
  type DecideLeaveInput,
  employeeQuerySchema,
  type EmployeeQuery,
  employmentStatusSchema,
  type EmploymentStatusInput,
  hrReportQuerySchema,
  type HrReportQuery,
  leaveBalanceSchema,
  type LeaveBalanceInput,
  leaveQuerySchema,
  type LeaveQuery,
  requestLeaveSchema,
  type RequestLeaveInput,
  shareReviewSchema,
  type ShareReviewInput,
  startOffboardingSchema,
  type StartOffboardingInput,
  updateCredentialSchema,
  type UpdateCredentialInput,
  updateEmployeeSchema,
  type UpdateEmployeeInput,
  updatePerformanceReviewSchema,
  type UpdatePerformanceReviewInput,
  uploadEmployeeDocumentSchema,
  type UploadEmployeeDocumentInput,
  leaveTypeSchema,
  type LeaveTypeInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { CareAccess } from '../care/common.js';
import { MAX_FILE_BYTES } from '../documents/files.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { UsersModule } from '../users/users.module.js';
import { AttendanceReviewService } from './attendance-review.service.js';
import { HrAccess } from './common.js';
import { EmployeesService } from './employees.service.js';
import { HrOverviewService } from './overview.service.js';
import { StaffRecordsService } from './records.service.js';
import { TimeService } from './time.service.js';
import { LeaveTypesService } from './leave-types.service.js';
import { TrainingService } from './training.service.js';
import { MyLeaveFilesController, WorkforceController } from './workforce.controllers.js';

type Id = string;
const upload = () =>
  UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 4, fieldSize: 2_000 },
    }),
  );

@ApiTags('employees')
@Controller('hr')
export class EmployeesController {
  constructor(
    private readonly service: EmployeesService,
    private readonly leaveTypeService: LeaveTypesService,
  ) {}

  @RequirePermission('staff.manage')
  @Get('options')
  options(@CurrentPrincipal() actor: Principal) {
    return this.service.options(actor);
  }

  @RequirePermission('staff.read')
  @Get('employees')
  list(
    @Query(new ZodPipe(employeeQuerySchema)) query: EmployeeQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('staff.read')
  @Get('employees/:id')
  detail(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.detail(actor, id);
  }

  @RequirePermission('staff.manage')
  @Post('employees')
  @ApiZodBody(createEmployeeSchema)
  create(
    @Body(new ZodPipe(createEmployeeSchema)) body: CreateEmployeeInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.create(actor, body, meta);
  }

  @RequirePermission('staff.manage')
  @Patch('employees/:id')
  @ApiZodBody(updateEmployeeSchema)
  update(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateEmployeeSchema)) body: UpdateEmployeeInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.update(actor, id, body, meta);
  }

  @RequirePermission('staff.manage')
  @Post('employees/:id/status')
  @HttpCode(200)
  @ApiZodBody(employmentStatusSchema)
  status(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(employmentStatusSchema)) body: EmploymentStatusInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.setStatus(actor, id, body, meta);
  }

  @RequirePermission('staff.manage')
  @Post('employees/:id/offboarding')
  @HttpCode(200)
  @ApiZodBody(startOffboardingSchema)
  offboard(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(startOffboardingSchema)) body: StartOffboardingInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.startOffboarding(actor, id, body, meta);
  }

  @RequirePermission('staff.manage')
  @Post('employees/:id/offboarding/completion')
  @HttpCode(200)
  @ApiZodBody(completeOffboardingSchema)
  complete(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(completeOffboardingSchema)) body: CompleteOffboardingInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.completeOffboarding(actor, id, body, meta);
  }

  @RequirePermission('staff.manage')
  @Post('employees/:id/checklist')
  @ApiZodBody(checklistItemSchema)
  addItem(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(checklistItemSchema)) body: ChecklistItemInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addChecklistItem(actor, id, body, meta);
  }

  @RequirePermission('staff.manage')
  @Post('checklist/:id')
  @HttpCode(200)
  @ApiZodBody(checklistToggleSchema)
  toggle(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(checklistToggleSchema)) body: ChecklistToggleInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.toggleChecklistItem(actor, id, body, meta);
  }

  @RequirePermission('staff.manage')
  @Post('employees/:id/photo')
  @HttpCode(200)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 0 } }),
  )
  setPhoto(
    @Param('id', ParseUUIDPipe) id: Id,
    @UploadedFile() file: { originalname: string; buffer: Buffer } | undefined,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    if (!file) {
      throw new BadRequestException({
        code: 'FILE_REFUSED',
        message: 'Choose a picture.',
        details: [{ path: 'file', message: 'Choose a picture.' }],
      });
    }
    return this.service.setPhoto(actor, id, file, meta);
  }

  @RequirePermission('staff.manage')
  @Post('employees/:id/photo/removal')
  @HttpCode(200)
  removePhoto(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.removePhoto(actor, id, meta);
  }

  @RequirePermission('staff.read')
  @Get('employees/:id/photo')
  async photo(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    const file = await this.service.photo(actor, id);
    return new StreamableFile(file.stream, { type: file.mimeType, disposition: 'inline' });
  }

  @RequirePermission('leave.request', 'leave.approve', 'staff.manage')
  @Get('leave-types')
  leaveTypes(@CurrentPrincipal() actor: Principal) {
    return this.leaveTypeService.list(actor);
  }

  @RequirePermission('staff.manage')
  @Put('leave-types')
  @ApiZodBody(leaveTypeSchema)
  saveLeaveType(
    @Body(new ZodPipe(leaveTypeSchema)) body: LeaveTypeInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.leaveTypeService.save(actor, body, meta);
  }

  @RequirePermission('staff.manage')
  @Post('employees/:id/contracts')
  @ApiZodBody(contractSchema)
  contract(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(contractSchema)) body: ContractInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addContract(actor, id, body, meta);
  }
}

@ApiTags('staff records')
@Controller('hr')
export class StaffRecordsController {
  constructor(private readonly service: StaffRecordsService) {}

  @RequirePermission('training.manage', 'certifications.manage')
  @Get('credentials')
  credentials(
    @Query(new ZodPipe(credentialQuerySchema)) query: CredentialQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.credentials(actor, query);
  }

  @RequirePermission('training.manage', 'certifications.manage')
  @Post('credentials')
  @ApiZodBody(createCredentialSchema)
  addCredential(
    @Body(new ZodPipe(createCredentialSchema)) body: CreateCredentialInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addCredential(actor, body, meta);
  }

  @RequirePermission('training.manage', 'certifications.manage')
  @Patch('credentials/:id')
  @ApiZodBody(updateCredentialSchema)
  updateCredential(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateCredentialSchema)) body: UpdateCredentialInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateCredential(actor, id, body, meta);
  }

  @RequirePermission('staff_documents.manage')
  @Get('employees/:id/documents')
  documents(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.documents(actor, id);
  }

  @RequirePermission('staff_documents.manage')
  @Post('employees/:id/documents')
  @ApiConsumes('multipart/form-data')
  @upload()
  addDocument(
    @Param('id', ParseUUIDPipe) id: Id,
    @UploadedFile() file: { originalname: string; buffer: Buffer } | undefined,
    @Body(new ZodPipe(uploadEmployeeDocumentSchema)) body: UploadEmployeeDocumentInput,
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
    return this.service.upload(actor, id, body, file, meta);
  }

  @RequirePermission('staff_documents.manage')
  @Get('documents/:id/download')
  async download(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    const file = await this.service.download(actor, id, meta);
    return new StreamableFile(file.stream, {
      type: file.mimeType,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      length: file.size,
    });
  }

  @RequirePermission('staff_documents.manage')
  @Post('documents/:id/archive')
  @HttpCode(200)
  @ApiZodBody(archiveEmployeeDocumentSchema)
  archive(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(archiveEmployeeDocumentSchema)) body: ArchiveEmployeeDocumentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.archive(actor, id, body, meta);
  }

  @RequirePermission('staff.manage')
  @Get('employees/:id/reviews')
  reviews(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.reviews(actor, id);
  }

  @RequirePermission('staff.manage')
  @Post('employees/:id/reviews')
  @ApiZodBody(createPerformanceReviewSchema)
  addReview(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(createPerformanceReviewSchema)) body: CreatePerformanceReviewInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addReview(actor, id, body, meta);
  }

  @RequirePermission('staff.manage')
  @Put('reviews/:id')
  @ApiZodBody(updatePerformanceReviewSchema)
  updateReview(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updatePerformanceReviewSchema)) body: UpdatePerformanceReviewInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateReview(actor, id, body, meta);
  }

  @RequirePermission('staff.manage')
  @Post('reviews/:id/sharing')
  @HttpCode(200)
  @ApiZodBody(shareReviewSchema)
  share(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(shareReviewSchema)) body: ShareReviewInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.shareReview(actor, id, body, meta);
  }
}

@ApiTags('my work')
@Controller('me')
export class MyWorkController {
  constructor(
    private readonly time: TimeService,
    private readonly records: StaffRecordsService,
  ) {}

  @RequirePermission('shifts.read_own')
  @Get('work')
  work(@CurrentPrincipal() actor: Principal) {
    return this.time.myWork(actor);
  }

  @RequirePermission('shifts.read_own')
  @Post('clock-in')
  @ApiZodBody(clockSchema)
  clockIn(
    @Body(new ZodPipe(clockSchema)) body: ClockInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.time.clockIn(actor, body, meta);
  }

  @RequirePermission('shifts.read_own')
  @Post('clock-out')
  @HttpCode(200)
  clockOut(@CurrentPrincipal() actor: Principal, @Meta() meta: RequestMeta) {
    return this.time.clockOut(actor, meta);
  }

  @RequirePermission('leave.request')
  @Post('leave')
  @ApiZodBody(requestLeaveSchema)
  requestLeave(
    @Body(new ZodPipe(requestLeaveSchema)) body: RequestLeaveInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.time.requestLeave(actor, body, meta);
  }

  @RequirePermission('leave.request')
  @Post('leave/:id/cancellation')
  @HttpCode(200)
  @ApiZodBody(cancelLeaveSchema)
  cancelLeave(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(cancelLeaveSchema)) body: CancelLeaveInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.time.cancelLeave(actor, id, body, meta, false);
  }

  @RequirePermission('shifts.read_own')
  @Post('reviews/:id/acknowledgement')
  @HttpCode(200)
  @ApiZodBody(acknowledgeReviewSchema)
  acknowledge(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(acknowledgeReviewSchema)) body: AcknowledgeReviewInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.records.acknowledgeReview(actor, id, body, meta);
  }
}

@ApiTags('attendance and leave')
@Controller('hr')
export class TimeController {
  constructor(
    private readonly time: TimeService,
    private readonly overview: HrOverviewService,
  ) {}

  @RequirePermission('attendance.read', 'attendance.manage')
  @Get('attendance')
  attendance(
    @Query(new ZodPipe(attendanceQuerySchema)) query: AttendanceQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.time.attendanceList(actor, query);
  }

  @RequirePermission('attendance.manage')
  @Post('attendance')
  @ApiZodBody(createAttendanceSchema)
  addAttendance(
    @Body(new ZodPipe(createAttendanceSchema)) body: CreateAttendanceInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.time.addAttendance(actor, body, meta);
  }

  @RequirePermission('attendance.manage')
  @Post('attendance/:id/corrections')
  @ApiZodBody(correctAttendanceSchema)
  correct(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(correctAttendanceSchema)) body: CorrectAttendanceInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.time.correctAttendance(actor, id, body, meta);
  }

  @RequirePermission('leave.approve')
  @Get('leave')
  leave(
    @Query(new ZodPipe(leaveQuerySchema)) query: LeaveQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.time.leave(actor, query);
  }

  @RequirePermission('leave.approve')
  @Post('leave/:id/decision')
  @HttpCode(200)
  @ApiZodBody(decideLeaveSchema)
  decide(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(decideLeaveSchema)) body: DecideLeaveInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.time.decideLeave(actor, id, body, meta);
  }

  @RequirePermission('leave.approve')
  @Post('leave/:id/cancellation')
  @HttpCode(200)
  @ApiZodBody(cancelLeaveSchema)
  cancel(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(cancelLeaveSchema)) body: CancelLeaveInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.time.cancelLeave(actor, id, body, meta, true);
  }

  @RequirePermission('leave.approve')
  @Get('employees/:id/leave-balances')
  balances(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.time.balances(actor, id);
  }

  @RequirePermission('leave.approve')
  @Put('employees/:id/leave-balances')
  @ApiZodBody(leaveBalanceSchema)
  setBalance(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(leaveBalanceSchema)) body: LeaveBalanceInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.time.setBalance(actor, id, body, meta);
  }

  @RequirePermission('staff.read', 'attendance.read', 'leave.approve', 'payroll.read')
  @Get('summary')
  summary(@CurrentPrincipal() actor: Principal) {
    return this.overview.summary(actor);
  }

  @RequirePermission('reports.read')
  @Get('reports')
  report(
    @Query(new ZodPipe(hrReportQuerySchema)) query: HrReportQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    // A workforce report needs both reporting and staff access.
    return this.overview.report(actor, query);
  }

  @RequirePermission('reports.export')
  @Post('reports/export')
  @HttpCode(200)
  @ApiZodBody(hrReportQuerySchema)
  export(
    @Body(new ZodPipe(hrReportQuerySchema)) body: HrReportQuery,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.overview.export(actor, body, meta);
  }
}

@Module({
  imports: [UsersModule, NotificationsModule],
  controllers: [
    EmployeesController,
    StaffRecordsController,
    MyWorkController,
    TimeController,
    WorkforceController,
    MyLeaveFilesController,
  ],
  providers: [
    CareAccess,
    HrAccess,
    EmployeesService,
    StaffRecordsService,
    TimeService,
    HrOverviewService,
    TrainingService,
    LeaveTypesService,
    AttendanceReviewService,
  ],
  exports: [TrainingService],
})
export class HrModule {}
