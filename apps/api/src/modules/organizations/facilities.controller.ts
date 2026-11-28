import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  createFacilitySchema,
  type CreateFacilityInput,
  facilityQuerySchema,
  type FacilityQuery,
  updateFacilitySchema,
  type UpdateFacilityInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { OrganizationsService } from './organizations.service.js';

@ApiTags('facilities')
@Controller('facilities')
export class FacilitiesController {
  constructor(private readonly service: OrganizationsService) {}

  @RequirePermission('facilities.read')
  @Get()
  list(
    @Query(new ZodPipe(facilityQuerySchema)) query: FacilityQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.listFacilities(actor, query);
  }

  @RequirePermission('facilities.read')
  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() actor: Principal) {
    return this.service.getFacility(actor, id);
  }

  @RequirePermission('facilities.manage')
  @Post()
  @ApiZodBody(createFacilitySchema)
  create(
    @Body(new ZodPipe(createFacilitySchema)) body: CreateFacilityInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createFacility(actor, body, meta);
  }

  @RequirePermission('facilities.manage')
  @Patch(':id')
  @ApiZodBody(updateFacilitySchema)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updateFacilitySchema)) body: UpdateFacilityInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateFacility(actor, id, body, meta);
  }
}
