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
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  approveTripSchema,
  type ApproveTripInput,
  assignTripSchema,
  type AssignTripInput,
  cancelTripSchema,
  type CancelTripInput,
  completeTripSchema,
  type CompleteTripInput,
  createDriverSchema,
  type CreateDriverInput,
  createVehicleSchema,
  type CreateVehicleInput,
  dateRangeSchema,
  type DateRange,
  requestTripSchema,
  type RequestTripInput,
  scheduleTripSchema,
  type ScheduleTripInput,
  startTripSchema,
  type StartTripInput,
  tripQuerySchema,
  type TripQuery,
  updateDriverSchema,
  type UpdateDriverInput,
  updateVehicleSchema,
  type UpdateVehicleInput,
  vehicleLogSchema,
  type VehicleLogInput,
  availabilityQuerySchema,
  type AvailabilityQuery,
  boardingSchema,
  type BoardingInput,
  vehicleFaultSchema,
  type VehicleFaultInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { CareAccess } from '../care/common.js';
import { FleetService } from './fleet.service.js';
import { TripsService } from './trips.service.js';

type Id = string;

@ApiTags('transport')
@Controller('transport')
export class TransportController {
  constructor(
    private readonly trips: TripsService,
    private readonly fleet: FleetService,
  ) {}

  @RequirePermission('transportation.read', 'transportation.request', 'transportation.manage')
  @Get('options')
  options(@CurrentPrincipal() actor: Principal) {
    return this.trips.options(actor);
  }

  @RequirePermission('transportation.read', 'transportation.manage')
  @Get('availability')
  availability(
    @Query(new ZodPipe(availabilityQuerySchema)) query: AvailabilityQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.trips.availability(actor, query);
  }

  @RequirePermission('transportation.manage')
  @Post('trips/:id/boarding')
  @HttpCode(200)
  @ApiZodBody(boardingSchema)
  boarding(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(boardingSchema)) body: BoardingInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.trips.boarding(actor, id, body, meta);
  }

  @RequirePermission('transportation.manage')
  @Post('vehicles/:id/faults')
  @ApiZodBody(vehicleFaultSchema)
  fault(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(vehicleFaultSchema)) body: VehicleFaultInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.fleet.fault(actor, id, body, meta);
  }

  @RequirePermission('transportation.read', 'transportation.manage')
  @Get('summary')
  summary(@CurrentPrincipal() actor: Principal) {
    return this.trips.summary(actor);
  }

  @RequirePermission('transportation.read', 'transportation.manage')
  @Get('report')
  report(
    @Query(new ZodPipe(dateRangeSchema)) query: DateRange,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.trips.report(actor, query);
  }

  @RequirePermission('transportation.read', 'transportation.request', 'transportation.manage')
  @Get('trips')
  list(
    @Query(new ZodPipe(tripQuerySchema)) query: TripQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.trips.list(actor, query);
  }

  @RequirePermission('transportation.read', 'transportation.request', 'transportation.manage')
  @Get('trips/:id')
  detail(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.trips.detail(actor, id);
  }

  @RequirePermission('transportation.request', 'transportation.manage')
  @Post('trips')
  @ApiZodBody(requestTripSchema)
  request(
    @Body(new ZodPipe(requestTripSchema)) body: RequestTripInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.trips.request(actor, body, meta);
  }

  @RequirePermission('transportation.manage')
  @Post('trips/:id/approval')
  @HttpCode(200)
  @ApiZodBody(approveTripSchema)
  approve(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(approveTripSchema)) body: ApproveTripInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.trips.approve(actor, id, body.version, meta);
  }

  @RequirePermission('transportation.manage')
  @Put('trips/:id/schedule')
  @ApiZodBody(scheduleTripSchema)
  schedule(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(scheduleTripSchema)) body: ScheduleTripInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.trips.schedule(actor, id, body, meta);
  }

  @RequirePermission('transportation.manage')
  @Post('trips/:id/assignment')
  @HttpCode(200)
  @ApiZodBody(assignTripSchema)
  assign(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(assignTripSchema)) body: AssignTripInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.trips.assign(actor, id, body, meta);
  }

  @RequirePermission('transportation.manage')
  @Post('trips/:id/start')
  @HttpCode(200)
  @ApiZodBody(startTripSchema)
  start(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(startTripSchema)) body: StartTripInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.trips.start(actor, id, body, meta);
  }

  @RequirePermission('transportation.manage')
  @Post('trips/:id/completion')
  @HttpCode(200)
  @ApiZodBody(completeTripSchema)
  complete(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(completeTripSchema)) body: CompleteTripInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.trips.complete(actor, id, body, meta);
  }

  @RequirePermission('transportation.request', 'transportation.manage')
  @Post('trips/:id/cancellation')
  @HttpCode(200)
  @ApiZodBody(cancelTripSchema)
  cancel(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(cancelTripSchema)) body: CancelTripInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.trips.cancel(actor, id, body.version, body.reason, meta);
  }

  @RequirePermission('transportation.read', 'transportation.manage')
  @Get('vehicles')
  vehicles(@CurrentPrincipal() actor: Principal) {
    return this.fleet.vehicles(actor);
  }

  @RequirePermission('transportation.manage')
  @Post('vehicles')
  @ApiZodBody(createVehicleSchema)
  createVehicle(
    @Body(new ZodPipe(createVehicleSchema)) body: CreateVehicleInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.fleet.createVehicle(actor, body, meta);
  }

  @RequirePermission('transportation.manage')
  @Put('vehicles/:id')
  @ApiZodBody(updateVehicleSchema)
  updateVehicle(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateVehicleSchema)) body: UpdateVehicleInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.fleet.updateVehicle(actor, id, body, meta);
  }

  @RequirePermission('transportation.read', 'transportation.manage')
  @Get('logs')
  logs(@CurrentPrincipal() actor: Principal) {
    return this.fleet.logs(actor);
  }

  @RequirePermission('transportation.manage')
  @Post('vehicles/:id/logs')
  @ApiZodBody(vehicleLogSchema)
  log(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(vehicleLogSchema)) body: VehicleLogInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.fleet.log(actor, id, body, meta);
  }

  @RequirePermission('transportation.read', 'transportation.manage')
  @Get('drivers')
  drivers(@CurrentPrincipal() actor: Principal) {
    return this.fleet.drivers(actor);
  }

  @RequirePermission('transportation.manage')
  @Post('drivers')
  @ApiZodBody(createDriverSchema)
  createDriver(
    @Body(new ZodPipe(createDriverSchema)) body: CreateDriverInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.fleet.createDriver(actor, body, meta);
  }

  @RequirePermission('transportation.manage')
  @Put('drivers/:id')
  @ApiZodBody(updateDriverSchema)
  updateDriver(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateDriverSchema)) body: UpdateDriverInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.fleet.updateDriver(actor, id, body, meta);
  }
}

@Module({
  controllers: [TransportController],
  providers: [CareAccess, FleetService, TripsService],
  exports: [TripsService],
})
export class TransportModule {}
