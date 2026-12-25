import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  archiveSchema,
  type ArchiveInput,
  createOrganizationSchema,
  type CreateOrganizationInput,
  organizationQuerySchema,
  type PaginationQuery,
  updateOrganizationSchema,
  type UpdateOrganizationInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { OrganizationsService } from './organizations.service.js';

@ApiTags('organizations')
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly service: OrganizationsService) {}

  @RequirePermission('facilities.read')
  @Get()
  list(
    @Query(new ZodPipe(organizationQuerySchema)) query: PaginationQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.listOrganizations(actor, query);
  }

  @RequirePermission('facilities.read')
  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() actor: Principal) {
    return this.service.getOrganization(actor, id);
  }

  @RequirePermission('organizations.manage')
  @Post()
  @ApiZodBody(createOrganizationSchema)
  create(
    @Body(new ZodPipe(createOrganizationSchema)) body: CreateOrganizationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createOrganization(actor, body, meta);
  }

  @RequirePermission('organizations.manage')
  @Patch(':id')
  @ApiZodBody(updateOrganizationSchema)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updateOrganizationSchema)) body: UpdateOrganizationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateOrganization(actor, id, body, meta);
  }

  @RequirePermission('organizations.manage')
  @Post(':id/archive')
  @HttpCode(200)
  @ApiZodBody(archiveSchema)
  archive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(archiveSchema)) body: ArchiveInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.archiveOrganization(actor, id, body, meta);
  }

  @RequirePermission('organizations.manage')
  @Post(':id/restore')
  @HttpCode(200)
  @ApiZodBody(archiveSchema)
  restore(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(archiveSchema)) body: ArchiveInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.restoreOrganization(actor, id, body, meta);
  }
}
