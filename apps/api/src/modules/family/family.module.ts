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
  createFamilyLinkSchema,
  type CreateFamilyLinkInput,
  createFamilyUpdateSchema,
  type CreateFamilyUpdateInput,
  editFamilyUpdateSchema,
  type EditFamilyUpdateInput,
  familyLinkQuerySchema,
  type FamilyLinkQuery,
  familyReplySchema,
  type FamilyReplyInput,
  familyRequestQuerySchema,
  type FamilyRequestQuery,
  familyRequestSchema,
  type FamilyRequestInput,
  familyUpdateQuerySchema,
  type FamilyUpdateQuery,
  familyVisitSchema,
  type FamilyVisitInput,
  publishFamilyUpdateSchema,
  type PublishFamilyUpdateInput,
  revokeFamilyLinkSchema,
  type RevokeFamilyLinkInput,
  updateFamilyLinkSchema,
  type UpdateFamilyLinkInput,
  visitActionSchema,
  type VisitActionInput,
  withdrawFamilyUpdateSchema,
  type WithdrawFamilyUpdateInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { CareAccess } from '../care/common.js';
import { FinanceModule } from '../finance/finance.module.js';
import { StaffDirectory } from '../incidents/staff.js';
import { FamilyAccess } from './access.js';
import { FamilyPortalService } from './portal.service.js';
import { FamilyRequestsService } from './requests.service.js';
import { FamilyStaffService } from './staff.service.js';

type Id = string;

@ApiTags('family access')
@Controller('family-access')
export class FamilyAccessController {
  constructor(private readonly service: FamilyStaffService) {}

  @RequirePermission('family_access.manage')
  @Get('options')
  options(@CurrentPrincipal() actor: Principal) {
    return this.service.options(actor);
  }

  @RequirePermission('family_access.manage')
  @Get('links')
  links(
    @Query(new ZodPipe(familyLinkQuerySchema)) query: FamilyLinkQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.links(actor, query);
  }

  @RequirePermission('family_access.manage')
  @Post('links')
  @ApiZodBody(createFamilyLinkSchema)
  createLink(
    @Body(new ZodPipe(createFamilyLinkSchema)) body: CreateFamilyLinkInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createLink(actor, body, meta);
  }

  @RequirePermission('family_access.manage')
  @Put('links/:id')
  @ApiZodBody(updateFamilyLinkSchema)
  updateLink(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateFamilyLinkSchema)) body: UpdateFamilyLinkInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateLink(actor, id, body, meta);
  }

  @RequirePermission('family_access.manage')
  @Post('links/:id/revocation')
  @HttpCode(200)
  @ApiZodBody(revokeFamilyLinkSchema)
  revokeLink(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(revokeFamilyLinkSchema)) body: RevokeFamilyLinkInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.revokeLink(actor, id, body.version, body.reason, meta);
  }

  @RequirePermission('family_updates.write', 'family_updates.publish')
  @Get('residents')
  residents(@CurrentPrincipal() actor: Principal) {
    return this.service.writableResidents(actor);
  }

  @RequirePermission('family_updates.write', 'family_updates.publish')
  @Get('residents/:id/photographs')
  photographs(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.photographs(actor, id);
  }

  @RequirePermission('family_updates.write', 'family_updates.publish')
  @Get('updates')
  updates(
    @Query(new ZodPipe(familyUpdateQuerySchema)) query: FamilyUpdateQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.updates(actor, query);
  }

  @RequirePermission('family_updates.write')
  @Post('updates')
  @ApiZodBody(createFamilyUpdateSchema)
  draft(
    @Body(new ZodPipe(createFamilyUpdateSchema)) body: CreateFamilyUpdateInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.draft(actor, body, meta);
  }

  @RequirePermission('family_updates.write')
  @Put('updates/:id')
  @ApiZodBody(editFamilyUpdateSchema)
  edit(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(editFamilyUpdateSchema)) body: EditFamilyUpdateInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.edit(actor, id, body, meta);
  }

  @RequirePermission('family_updates.publish')
  @Post('updates/:id/publication')
  @HttpCode(200)
  @ApiZodBody(publishFamilyUpdateSchema)
  publish(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(publishFamilyUpdateSchema)) body: PublishFamilyUpdateInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.publish(actor, id, body.version, meta);
  }

  @RequirePermission('family_updates.write', 'family_updates.publish')
  @Post('updates/:id/withdrawal')
  @HttpCode(200)
  @ApiZodBody(withdrawFamilyUpdateSchema)
  withdraw(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(withdrawFamilyUpdateSchema)) body: WithdrawFamilyUpdateInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.withdraw(actor, id, body.version, body.note, meta);
  }

  @RequirePermission('family_updates.publish', 'family_access.manage')
  @Get('residents/:id/documents')
  documents(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.documents(actor, id);
  }

  @RequirePermission('family_updates.publish', 'family_access.manage')
  @Post('documents/:id/share')
  @HttpCode(200)
  share(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.share(actor, id, meta);
  }

  @RequirePermission('family_updates.publish', 'family_access.manage')
  @Post('documents/:id/unshare')
  @HttpCode(200)
  unshare(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.unshare(actor, id, meta);
  }
}

@ApiTags('family requests')
@Controller('family-requests')
export class FamilyRequestsController {
  constructor(private readonly service: FamilyRequestsService) {}

  @RequirePermission('linked_resident.read', 'family_requests.handle')
  @Get()
  list(
    @Query(new ZodPipe(familyRequestQuerySchema)) query: FamilyRequestQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('linked_resident.read')
  @Post()
  @ApiZodBody(familyRequestSchema)
  create(
    @Body(new ZodPipe(familyRequestSchema)) body: FamilyRequestInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.create(actor, body, meta);
  }

  @RequirePermission('linked_resident.read', 'family_requests.handle')
  @Post(':id/replies')
  @ApiZodBody(familyReplySchema)
  reply(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(familyReplySchema)) body: FamilyReplyInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.reply(actor, id, body, meta);
  }
}

@ApiTags('family portal')
@Controller('family')
export class FamilyPortalController {
  constructor(private readonly service: FamilyPortalService) {}

  @RequirePermission('linked_resident.read')
  @Get('residents')
  residents(@CurrentPrincipal() actor: Principal) {
    return this.service.residents(actor);
  }

  @RequirePermission('linked_resident.read')
  @Get('residents/:id')
  overview(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.overview(actor, id, meta);
  }

  @RequirePermission('linked_resident.read')
  @Post('residents/:id/visits')
  @ApiZodBody(familyVisitSchema)
  requestVisit(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(familyVisitSchema)) body: FamilyVisitInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.requestVisit(actor, id, body, meta);
  }

  @RequirePermission('linked_resident.read')
  @Post('visits/:id/cancellation')
  @HttpCode(200)
  @ApiZodBody(visitActionSchema)
  cancelVisit(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(visitActionSchema)) body: VisitActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.cancelVisit(actor, id, body.version, meta);
  }

  @RequirePermission('linked_resident.read')
  @Get('documents/:id/file')
  async file(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ): Promise<StreamableFile> {
    const file = await this.service.file(actor, id, meta);
    return new StreamableFile(file.stream, {
      type: file.mimeType,
      length: file.size,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    });
  }
}

@Module({
  imports: [FinanceModule],
  controllers: [FamilyAccessController, FamilyRequestsController, FamilyPortalController],
  providers: [
    CareAccess,
    StaffDirectory,
    FamilyAccess,
    FamilyStaffService,
    FamilyRequestsService,
    FamilyPortalService,
  ],
  exports: [FamilyStaffService],
})
export class FamilyModule {}
