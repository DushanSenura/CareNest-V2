import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import {
  archiveDocumentSchema,
  type ArchiveDocumentInput,
  uploadDocumentSchema,
  type UploadDocumentInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { DocumentsService, type UploadedDocument } from './documents.service.js';
import { MAX_FILE_BYTES } from './files.js';

/** One file per request, held in memory until it has been inspected. */
const upload = () =>
  UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 6, fieldSize: 2_000 },
    }),
  );

function required(file: UploadedDocument | undefined): UploadedDocument {
  if (file) return file;
  throw new BadRequestException({
    code: 'FILE_REFUSED',
    message: 'Choose a file.',
    details: [{ path: 'file', message: 'Choose a file.' }],
  });
}

@ApiTags('documents')
@Controller()
export class DocumentsController {
  constructor(private readonly service: DocumentsService) {}

  @RequirePermission('documents.read')
  @Get('residents/:id/documents')
  forResident(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() actor: Principal) {
    return this.service.list(actor, { residentId: id });
  }

  @RequirePermission('documents.upload')
  @Post('residents/:id/documents')
  @ApiConsumes('multipart/form-data')
  @upload()
  addToResident(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(uploadDocumentSchema)) body: UploadDocumentInput,
    @UploadedFile() file: UploadedDocument | undefined,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.upload(actor, { residentId: id }, body, required(file), meta);
  }

  @RequirePermission('documents.read')
  @Get('admissions/applications/:id/documents')
  forApplication(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() actor: Principal) {
    return this.service.list(actor, { applicationId: id });
  }

  @RequirePermission('documents.upload')
  @Post('admissions/applications/:id/documents')
  @ApiConsumes('multipart/form-data')
  @upload()
  addToApplication(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(uploadDocumentSchema)) body: UploadDocumentInput,
    @UploadedFile() file: UploadedDocument | undefined,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.upload(actor, { applicationId: id }, body, required(file), meta);
  }

  @RequirePermission('documents.read')
  @Get('documents/:id/download')
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ): Promise<StreamableFile> {
    const file = await this.service.download(actor, id, meta);
    return new StreamableFile(file.stream, {
      type: file.mimeType,
      length: file.size,
      // Saved, never displayed in the application's origin.
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    });
  }

  @RequirePermission('documents.upload')
  @Post('documents/:id/archive')
  @HttpCode(200)
  @ApiZodBody(archiveDocumentSchema)
  archive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(archiveDocumentSchema)) body: ArchiveDocumentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.archive(actor, id, body.reason, meta);
  }
}

@Module({ controllers: [DocumentsController], providers: [DocumentsService] })
export class DocumentsModule {}
