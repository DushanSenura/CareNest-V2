import {
  Body,
  Controller,
  Get,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  createDepartmentSchema,
  type CreateDepartmentInput,
  createServiceSchema,
  type CreateServiceInput,
  facilitySettingsSchema,
  type FacilitySettingsInput,
  organizationProfileSchema,
  type OrganizationProfileInput,
  unitQuerySchema,
  type UnitQuery,
  updateDepartmentSchema,
  type UpdateDepartmentInput,
  updateServiceSchema,
  type UpdateServiceInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { OperationsService } from './operations.service.js';

@ApiTags('operations')
@Controller('operations')
export class OperationsController {
  constructor(private readonly service: OperationsService) {}

  @RequirePermission(
    'facilities.read',
    'branches.read',
    'residents.read',
    'residents.read_directory',
    'admissions.read',
    'admission_enquiries.manage',
    // Filtering the daily report board.
    'daily_reports.read',
    // Choosing where a new account works.
    'staff.manage',
  )
  @Get('places')
  places(@CurrentPrincipal() actor: Principal) {
    return this.service.places(actor);
  }

  @RequirePermission(
    'facilities.read',
    'branches.read',
    'residents.read',
    'residents.read_directory',
    'admissions.read',
  )
  @Get('summary')
  summary(@CurrentPrincipal() actor: Principal) {
    return this.service.summary(actor);
  }

  @RequirePermission('facilities.read', 'branches.read')
  @Get('departments')
  departments(
    @Query(new ZodPipe(unitQuerySchema)) query: UnitQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.listDepartments(actor, query);
  }

  @RequirePermission('facilities.manage')
  @Get('facilities/:id/staff')
  staff(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() actor: Principal) {
    return this.service.headOptions(actor, id);
  }

  @RequirePermission('facilities.manage')
  @Post('departments')
  @ApiZodBody(createDepartmentSchema)
  createDepartment(
    @Body(new ZodPipe(createDepartmentSchema)) body: CreateDepartmentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createDepartment(actor, body, meta);
  }

  @RequirePermission('facilities.manage')
  @Patch('departments/:id')
  @ApiZodBody(updateDepartmentSchema)
  updateDepartment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updateDepartmentSchema)) body: UpdateDepartmentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateDepartment(actor, id, body, meta);
  }

  @RequirePermission('facilities.read', 'branches.read')
  @Get('services')
  services(
    @Query(new ZodPipe(unitQuerySchema)) query: UnitQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.listServices(actor, query);
  }

  @RequirePermission('facilities.manage')
  @Post('services')
  @ApiZodBody(createServiceSchema)
  createService(
    @Body(new ZodPipe(createServiceSchema)) body: CreateServiceInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createService(actor, body, meta);
  }

  @RequirePermission('facilities.manage')
  @Patch('services/:id')
  @ApiZodBody(updateServiceSchema)
  updateService(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updateServiceSchema)) body: UpdateServiceInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateService(actor, id, body, meta);
  }

  @RequirePermission('facilities.read', 'facility_settings.manage')
  @Get('facilities/:id/settings')
  settings(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() actor: Principal) {
    return this.service.settings(actor, id);
  }

  @RequirePermission('facility_settings.manage')
  @Put('facilities/:id/settings')
  @ApiZodBody(facilitySettingsSchema)
  saveSettings(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(facilitySettingsSchema)) body: FacilitySettingsInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.saveSettings(actor, id, body, meta);
  }

  @RequirePermission('organization_profile.manage')
  @Get('organization')
  organization(@CurrentPrincipal() actor: Principal) {
    return this.service.organization(actor);
  }

  @RequirePermission('organization_profile.manage')
  @Patch('organization')
  @ApiZodBody(organizationProfileSchema)
  saveOrganization(
    @Body(new ZodPipe(organizationProfileSchema)) body: OrganizationProfileInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.saveOrganization(actor, body, meta);
  }
}

@Module({ controllers: [OperationsController], providers: [OperationsService] })
export class OperationsModule {}
