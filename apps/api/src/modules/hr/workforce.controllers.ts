/** Routes for probation, verification, training requirements, attendance review and leave files. */
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import {
  attendanceApprovalSchema,
  type AttendanceApprovalInput,
  attendanceMonthQuerySchema,
  type AttendanceMonthQuery,
  paginationQuerySchema,
  type PaginationQuery,
  probationSchema,
  type ProbationInput,
  trainingRequirementSchema,
  type TrainingRequirementInput,
  verifyCredentialSchema,
  type VerifyCredentialInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { MAX_FILE_BYTES } from '../documents/files.js';
import { AttendanceReviewService } from './attendance-review.service.js';
import { EmployeesService } from './employees.service.js';
import { StaffRecordsService } from './records.service.js';
import { TimeService } from './time.service.js';
import { TrainingService } from './training.service.js';

type Id = string;

const attachment = (file: {
  stream: ConstructorParameters<typeof StreamableFile>[0];
  fileName: string;
  mimeType: string;
  size: number;
}) =>
  new StreamableFile(file.stream as never, {
    type: file.mimeType,
    disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    length: file.size,
  });

@ApiTags('employees')
@Controller('hr')
export class WorkforceController {
  constructor(
    private readonly employees: EmployeesService,
    private readonly records: StaffRecordsService,
    private readonly training: TrainingService,
    private readonly review: AttendanceReviewService,
  ) {}

  @RequirePermission('staff.manage')
  @Post('employees/:id/probation')
  @HttpCode(200)
  @ApiZodBody(probationSchema)
  probation(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(probationSchema)) body: ProbationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.employees.decideProbation(actor, id, body, meta);
  }

  @RequirePermission('training.manage', 'certifications.manage')
  @Post('credentials/:id/verification')
  @HttpCode(200)
  @ApiZodBody(verifyCredentialSchema)
  verify(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(verifyCredentialSchema)) body: VerifyCredentialInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.records.verifyCredential(actor, id, body.version, meta);
  }

  @RequirePermission('training.manage', 'certifications.manage')
  @Get('training-requirements')
  requirements(@CurrentPrincipal() actor: Principal) {
    return this.training.requirements(actor);
  }

  @RequirePermission('training.manage', 'certifications.manage')
  @Get('training-requirements/compliance')
  compliance(
    @Query(new ZodPipe(paginationQuerySchema)) query: PaginationQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.training.compliance(actor, query);
  }

  @RequirePermission('training.manage')
  @Post('training-requirements')
  @ApiZodBody(trainingRequirementSchema)
  addRequirement(
    @Body(new ZodPipe(trainingRequirementSchema)) body: TrainingRequirementInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.training.addRequirement(actor, body, meta);
  }

  @RequirePermission('training.manage')
  @Post('training-requirements/:id/removal')
  @HttpCode(200)
  retireRequirement(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.training.retireRequirement(actor, id, meta);
  }

  @RequirePermission('attendance.read', 'attendance.manage')
  @Get('attendance/months')
  months(
    @Query(new ZodPipe(attendanceMonthQuerySchema)) query: AttendanceMonthQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.review.month(actor, query);
  }

  @RequirePermission('attendance.manage')
  @Post('attendance/approvals')
  @HttpCode(200)
  @ApiZodBody(attendanceApprovalSchema)
  approveAttendance(
    @Body(new ZodPipe(attendanceApprovalSchema)) body: AttendanceApprovalInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.review.approve(actor, body, meta);
  }

  @RequirePermission('leave.approve')
  @Get('leave/:id/document')
  async leaveDocument(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return attachment(await this.records.leaveDocument(actor, id, meta));
  }
}

@ApiTags('my work')
@Controller('me')
export class MyLeaveFilesController {
  constructor(
    private readonly time: TimeService,
    private readonly records: StaffRecordsService,
  ) {}

  @RequirePermission('leave.request')
  @Post('leave/:id/document')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 1, fieldSize: 200 },
    }),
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
    return this.time.attachLeaveDocument(actor, id, file, meta);
  }

  @RequirePermission('leave.request')
  @Get('leave/:id/document')
  async download(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return attachment(await this.records.leaveDocument(actor, id, meta));
  }
}
