import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  assignDeviceSchema,
  type AssignDeviceInput,
  deviceKeySchema,
  type DeviceKeyInput,
  deviceQuerySchema,
  deviceReadingsSchema,
  type DeviceReadingsInput,
  deviceStatusSchema,
  type DeviceStatusInput,
  type PaginationQuery,
  registerDeviceSchema,
  type RegisterDeviceInput,
} from '@carenest/validation';
import {
  CurrentPrincipal,
  Meta,
  Public,
  RequirePermission,
  SignedExternalRequest,
} from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { CareAccess } from '../care/common.js';
import { FamilyAccess } from '../family/access.js';
import { DevicesService } from './devices.service.js';

type Id = string;

@ApiTags('health devices')
@Controller('devices')
export class DevicesController {
  constructor(private readonly service: DevicesService) {}

  @RequirePermission('devices.manage')
  @Get('options')
  options(@CurrentPrincipal() actor: Principal) {
    return this.service.options(actor);
  }

  @RequirePermission('devices.read')
  @Get()
  list(
    @Query(new ZodPipe(deviceQuerySchema)) query: PaginationQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('devices.manage')
  @Post()
  @ApiZodBody(registerDeviceSchema)
  register(
    @Body(new ZodPipe(registerDeviceSchema)) body: RegisterDeviceInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.register(actor, body, meta);
  }

  @RequirePermission('devices.read')
  @Get(':id')
  detail(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.detail(actor, id, meta);
  }

  @RequirePermission('devices.manage')
  @Post(':id/assignment')
  @HttpCode(200)
  @ApiZodBody(assignDeviceSchema)
  assign(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(assignDeviceSchema)) body: AssignDeviceInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.assign(actor, id, body.residentId ?? null, body.version, meta);
  }

  @RequirePermission('devices.manage')
  @Post(':id/status')
  @HttpCode(200)
  @ApiZodBody(deviceStatusSchema)
  status(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(deviceStatusSchema)) body: DeviceStatusInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.setStatus(actor, id, body.status, body.version, meta);
  }

  @RequirePermission('devices.manage')
  @Post(':id/key')
  @HttpCode(200)
  @ApiZodBody(deviceKeySchema)
  rotate(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(deviceKeySchema)) body: DeviceKeyInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.rotate(actor, id, body.version, meta);
  }
}

/** Called by devices, not browsers: no session and no cookie, only the device's own key. */
@ApiTags('health devices')
@Controller('device-readings')
export class DeviceReadingsController {
  constructor(private readonly service: DevicesService) {}

  @Public()
  @SignedExternalRequest()
  @Post()
  @HttpCode(200)
  @ApiZodBody(deviceReadingsSchema)
  ingest(
    @Headers('authorization') authorization: string | undefined,
    @Body(new ZodPipe(deviceReadingsSchema)) body: DeviceReadingsInput,
  ) {
    return this.service.ingest(authorization, body);
  }
}

@Module({
  controllers: [DevicesController, DeviceReadingsController],
  providers: [DevicesService, CareAccess, FamilyAccess],
})
export class DevicesModule {}
