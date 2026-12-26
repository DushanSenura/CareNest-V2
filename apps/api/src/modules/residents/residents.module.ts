import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import {
  assignCarerSchema,
  type AssignCarerInput,
  changeStatusSchema,
  type ChangeStatusInput,
  createContactSchema,
  type CreateContactInput,
  dischargeResidentSchema,
  type DischargeResidentInput,
  recordConsentSchema,
  type RecordConsentInput,
  removeContactSchema,
  residentActivationSchema,
  type ResidentActivationInput,
  residentQuerySchema,
  type ResidentQuery,
  transferResidentSchema,
  type TransferResidentInput,
  updateContactSchema,
  type UpdateContactInput,
  updateResidentSchema,
  type UpdateResidentInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { MAX_FILE_BYTES } from '../documents/files.js';
import { ResidentsService } from './residents.service.js';

@ApiTags('residents')
@Controller('residents')
export class ResidentsController {
  constructor(private readonly service: ResidentsService) {}

  @RequirePermission('residents.read', 'residents.read_directory')
  @Get()
  list(
    @Query(new ZodPipe(residentQuerySchema)) query: ResidentQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('residents.read')
  @Get(':id')
  detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.detail(actor, id, meta);
  }

  @RequirePermission('residents.read')
  @Get(':id/timeline')
  timeline(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() actor: Principal) {
    return this.service.timeline(actor, id);
  }

  @RequirePermission('residents.update')
  @Patch(':id')
  @ApiZodBody(updateResidentSchema)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updateResidentSchema)) body: UpdateResidentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.update(actor, id, body, meta);
  }

  @RequirePermission('residents.read')
  @Get(':id/photo')
  async photo(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() actor: Principal) {
    const file = await this.service.photo(actor, id);
    return new StreamableFile(file.stream, { type: file.mimeType });
  }

  @RequirePermission('residents.update')
  @Post(':id/photo')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 0 } }),
  )
  setPhoto(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: { originalname: string; buffer: Buffer } | undefined,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    if (!file) throw new BadRequestException({ code: 'FILE_REFUSED', message: 'Choose a file.' });
    return this.service.setPhoto(actor, id, file, meta);
  }

  @RequirePermission('residents.update')
  @Post(':id/photo/removal')
  @HttpCode(200)
  removePhoto(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.removePhoto(actor, id, meta);
  }

  @RequirePermission('residents.update')
  @Post(':id/contacts')
  @ApiZodBody(createContactSchema)
  addContact(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(createContactSchema)) body: CreateContactInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addContact(actor, id, body, meta);
  }

  @RequirePermission('residents.update')
  @Patch(':id/contacts/:contactId')
  @ApiZodBody(updateContactSchema)
  updateContact(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('contactId', ParseUUIDPipe) contactId: string,
    @Body(new ZodPipe(updateContactSchema)) body: UpdateContactInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateContact(actor, id, contactId, body, meta);
  }

  @RequirePermission('residents.update')
  @Delete(':id/contacts/:contactId')
  @HttpCode(200)
  removeContact(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('contactId', ParseUUIDPipe) contactId: string,
    @Query(new ZodPipe(removeContactSchema)) query: { version: number },
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.removeContact(actor, id, contactId, query.version, meta);
  }

  @RequirePermission('residents.update')
  @Post(':id/consents')
  @ApiZodBody(recordConsentSchema)
  consent(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(recordConsentSchema)) body: RecordConsentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.recordConsent(actor, id, body, meta);
  }

  @RequirePermission('residents.assign_staff')
  @Get(':id/carers')
  carers(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() actor: Principal) {
    return this.service.carers(actor, id);
  }

  @RequirePermission('residents.assign_staff')
  @Post(':id/assignments')
  @ApiZodBody(assignCarerSchema)
  assign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(assignCarerSchema)) body: AssignCarerInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.assign(actor, id, body, meta);
  }

  @RequirePermission('residents.assign_staff')
  @Delete(':id/assignments/:assignmentId')
  @HttpCode(200)
  unassign(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.unassign(actor, id, assignmentId, meta);
  }

  @RequirePermission('residents.change_status')
  @Post(':id/status')
  @ApiZodBody(changeStatusSchema)
  status(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(changeStatusSchema)) body: ChangeStatusInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.changeStatus(actor, id, body, meta);
  }

  @RequirePermission('residents.deactivate')
  @Post(':id/deactivate')
  @ApiZodBody(residentActivationSchema)
  deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(residentActivationSchema)) body: ResidentActivationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.deactivate(actor, id, body, meta);
  }

  @RequirePermission('residents.deactivate')
  @Post(':id/reactivate')
  @ApiZodBody(residentActivationSchema)
  reactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(residentActivationSchema)) body: ResidentActivationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.reactivate(actor, id, body, meta);
  }

  @RequirePermission('residents.change_status')
  @Post(':id/transfer')
  @ApiZodBody(transferResidentSchema)
  transfer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(transferResidentSchema)) body: TransferResidentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.transfer(actor, id, body, meta);
  }

  @RequirePermission('residents.change_status')
  @Post(':id/discharge')
  @ApiZodBody(dischargeResidentSchema)
  discharge(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(dischargeResidentSchema)) body: DischargeResidentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.discharge(actor, id, body, meta);
  }
}

@Module({ controllers: [ResidentsController], providers: [ResidentsService] })
export class ResidentsModule {}
