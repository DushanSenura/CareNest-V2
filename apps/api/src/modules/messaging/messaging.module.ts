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
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import {
  announcementQuerySchema,
  type AnnouncementQuery,
  announcementSchema,
  type AnnouncementInput,
  attachMessageSchema,
  type AttachMessageInput,
  conversationQuerySchema,
  type PaginationQuery,
  sendMessageSchema,
  type SendMessageInput,
  startConversationSchema,
  type StartConversationInput,
  withdrawAnnouncementSchema,
  type WithdrawAnnouncementInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { MAX_FILE_BYTES } from '../documents/files.js';
import { FamilyAccess } from '../family/access.js';
import { StaffDirectory } from '../incidents/staff.js';
import { AnnouncementsService } from './announcements.service.js';
import { type Attachment, MessagingService } from './messaging.service.js';

type Id = string;

@ApiTags('messages')
@Controller('conversations')
export class ConversationsController {
  constructor(private readonly service: MessagingService) {}

  @RequirePermission('messages.use')
  @Get('options')
  options(@CurrentPrincipal() actor: Principal) {
    return this.service.options(actor);
  }

  @RequirePermission('messages.use')
  @Get()
  list(
    @Query(new ZodPipe(conversationQuerySchema)) query: PaginationQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('messages.use')
  @Post()
  @ApiZodBody(startConversationSchema)
  start(
    @Body(new ZodPipe(startConversationSchema)) body: StartConversationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.start(actor, body, meta);
  }

  @RequirePermission('messages.use')
  @Get(':id')
  detail(
    @Param('id', ParseUUIDPipe) id: Id,
    @Query('before') before: string | undefined,
    @CurrentPrincipal() actor: Principal,
  ) {
    const valid = before && !Number.isNaN(Date.parse(before)) ? before : undefined;
    return this.service.detail(actor, id, valid);
  }

  @RequirePermission('messages.use')
  @Post(':id/messages')
  @ApiZodBody(sendMessageSchema)
  send(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(sendMessageSchema)) body: SendMessageInput,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.send(actor, id, body.body);
  }

  @RequirePermission('messages.use')
  @Post(':id/files')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 2, fieldSize: 8_000 },
    }),
  )
  attach(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(attachMessageSchema)) body: AttachMessageInput,
    @UploadedFile() file: Attachment | undefined,
    @CurrentPrincipal() actor: Principal,
  ) {
    if (!file) {
      throw new BadRequestException({ code: 'FILE_REFUSED', message: 'Choose a file.' });
    }
    return this.service.attach(actor, id, body.body, file);
  }

  @RequirePermission('messages.use')
  @Get(':id/messages/:messageId/file')
  async download(
    @Param('id', ParseUUIDPipe) id: Id,
    @Param('messageId', ParseUUIDPipe) messageId: Id,
    @CurrentPrincipal() actor: Principal,
  ): Promise<StreamableFile> {
    const file = await this.service.download(actor, id, messageId);
    return new StreamableFile(file.stream, {
      type: file.mimeType,
      length: file.size,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    });
  }

  @RequirePermission('messages.use')
  @Post(':id/leave')
  @HttpCode(200)
  async leave(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    await this.service.leave(actor, id);
    return { left: true };
  }
}

@ApiTags('announcements')
@Controller('announcements')
export class AnnouncementsController {
  constructor(private readonly service: AnnouncementsService) {}

  @RequirePermission('announcements.manage')
  @Get('options')
  options(@CurrentPrincipal() actor: Principal) {
    return this.service.options(actor);
  }

  @RequirePermission('announcements.read', 'announcements.manage')
  @Get()
  list(
    @Query(new ZodPipe(announcementQuerySchema)) query: AnnouncementQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('announcements.manage')
  @Post()
  @ApiZodBody(announcementSchema)
  create(
    @Body(new ZodPipe(announcementSchema)) body: AnnouncementInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.create(actor, body, meta);
  }

  @RequirePermission('announcements.manage')
  @Post(':id/withdrawal')
  @HttpCode(200)
  @ApiZodBody(withdrawAnnouncementSchema)
  withdraw(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(withdrawAnnouncementSchema)) body: WithdrawAnnouncementInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.withdraw(actor, id, body.version, meta);
  }

  @RequirePermission('announcements.read')
  @Post(':id/read')
  @HttpCode(200)
  async read(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    await this.service.read(actor, id, false);
    return { read: true };
  }

  @RequirePermission('announcements.read')
  @Post(':id/acknowledgement')
  @HttpCode(200)
  async acknowledge(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    await this.service.read(actor, id, true);
    return { acknowledged: true };
  }
}

@Module({
  controllers: [ConversationsController, AnnouncementsController],
  providers: [MessagingService, AnnouncementsService, StaffDirectory, FamilyAccess],
  exports: [AnnouncementsService],
})
export class MessagingModule {}
