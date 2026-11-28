import {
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
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  addBedSchema,
  type AddBedInput,
  allocateSchema,
  type AllocateInput,
  bedConditionSchema,
  type BedConditionInput,
  calendarQuerySchema,
  type CalendarQuery,
  cancelReservationSchema,
  type CancelReservationInput,
  cleaningSchema,
  type CleaningInput,
  createBuildingSchema,
  type CreateBuildingInput,
  createFloorSchema,
  type CreateFloorInput,
  createRoomSchema,
  type CreateRoomInput,
  createRoomTypeSchema,
  type CreateRoomTypeInput,
  endAllocationSchema,
  type EndAllocationInput,
  facilityParamSchema,
  inspectionSchema,
  type InspectionInput,
  occupancyQuerySchema,
  type OccupancyQuery,
  removeBedSchema,
  reservationQuerySchema,
  type ReservationQuery,
  reserveSchema,
  type ReserveInput,
  updateBuildingSchema,
  type UpdateBuildingInput,
  updateRoomSchema,
  type UpdateRoomInput,
  updateRoomTypeSchema,
  type UpdateRoomTypeInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { AllocationsService } from './allocations.service.js';
import { OccupancyService } from './occupancy.service.js';
import { RoomsService } from './rooms.service.js';

@ApiTags('accommodation')
@Controller('accommodation')
export class RoomsController {
  constructor(private readonly service: RoomsService) {}

  @RequirePermission('rooms.read')
  @Get('layout')
  layout(
    @Query(new ZodPipe(facilityParamSchema)) query: { facilityId: string },
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.layout(actor, query.facilityId);
  }

  @RequirePermission('rooms.read')
  @Get('rooms/:id')
  room(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() actor: Principal) {
    return this.service.room(actor, id);
  }

  @RequirePermission('rooms.manage')
  @Post('buildings')
  @ApiZodBody(createBuildingSchema)
  createBuilding(
    @Body(new ZodPipe(createBuildingSchema)) body: CreateBuildingInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createBuilding(actor, body, meta);
  }

  @RequirePermission('rooms.manage')
  @Patch('buildings/:id')
  @ApiZodBody(updateBuildingSchema)
  updateBuilding(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updateBuildingSchema)) body: UpdateBuildingInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateBuilding(actor, id, body, meta);
  }

  @RequirePermission('rooms.manage')
  @Post('floors')
  @ApiZodBody(createFloorSchema)
  createFloor(
    @Body(new ZodPipe(createFloorSchema)) body: CreateFloorInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createFloor(actor, body, meta);
  }

  @RequirePermission('rooms.read')
  @Get('room-types')
  roomTypes(@CurrentPrincipal() actor: Principal) {
    return this.service.roomTypes(actor);
  }

  @RequirePermission('rooms.manage')
  @Post('room-types')
  @ApiZodBody(createRoomTypeSchema)
  createRoomType(
    @Body(new ZodPipe(createRoomTypeSchema)) body: CreateRoomTypeInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createRoomType(actor, body, meta);
  }

  @RequirePermission('rooms.manage')
  @Patch('room-types/:id')
  @ApiZodBody(updateRoomTypeSchema)
  updateRoomType(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updateRoomTypeSchema)) body: UpdateRoomTypeInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateRoomType(actor, id, body, meta);
  }

  @RequirePermission('rooms.manage')
  @Post('rooms')
  @ApiZodBody(createRoomSchema)
  createRoom(
    @Body(new ZodPipe(createRoomSchema)) body: CreateRoomInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createRoom(actor, body, meta);
  }

  @RequirePermission('rooms.manage')
  @Patch('rooms/:id')
  @ApiZodBody(updateRoomSchema)
  updateRoom(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updateRoomSchema)) body: UpdateRoomInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateRoom(actor, id, body, meta);
  }

  @RequirePermission('rooms.manage', 'rooms.allocate', 'maintenance.manage')
  @Post('rooms/:id/cleaning')
  @HttpCode(200)
  @ApiZodBody(cleaningSchema)
  cleaning(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(cleaningSchema)) body: CleaningInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.setCleaning(actor, id, body, meta);
  }

  @RequirePermission('rooms.manage', 'maintenance.manage')
  @Post('rooms/:id/inspections')
  @ApiZodBody(inspectionSchema)
  inspect(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(inspectionSchema)) body: InspectionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.inspect(actor, id, body, meta);
  }

  @RequirePermission('rooms.manage')
  @Post('rooms/:id/beds')
  @ApiZodBody(addBedSchema)
  addBed(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(addBedSchema)) body: AddBedInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addBed(actor, id, body, meta);
  }

  @RequirePermission('rooms.manage', 'maintenance.manage')
  @Post('beds/:id/condition')
  @HttpCode(200)
  @ApiZodBody(bedConditionSchema)
  bedCondition(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(bedConditionSchema)) body: BedConditionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.setBedCondition(actor, id, body, meta);
  }

  @RequirePermission('rooms.manage')
  @Delete('beds/:id')
  @HttpCode(200)
  removeBed(
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodPipe(removeBedSchema)) query: { version: number },
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.removeBed(actor, id, query.version, meta);
  }
}

@ApiTags('accommodation')
@Controller('accommodation')
export class AllocationsController {
  constructor(
    private readonly service: AllocationsService,
    private readonly occupancy: OccupancyService,
  ) {}

  @RequirePermission('rooms.allocate')
  @Get('beds/:id/candidates')
  candidates(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() actor: Principal) {
    return this.service.candidates(actor, id);
  }

  @RequirePermission('rooms.allocate')
  @Post('allocations')
  @ApiZodBody(allocateSchema)
  allocate(
    @Body(new ZodPipe(allocateSchema)) body: AllocateInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.allocate(actor, body, meta);
  }

  @RequirePermission('rooms.allocate')
  @Post('allocations/:id/end')
  @HttpCode(200)
  @ApiZodBody(endAllocationSchema)
  end(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(endAllocationSchema)) body: EndAllocationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.end(actor, id, body, meta);
  }

  @RequirePermission('rooms.read')
  @Get('reservations')
  reservations(
    @Query(new ZodPipe(reservationQuerySchema)) query: ReservationQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.reservations(actor, query);
  }

  @RequirePermission('rooms.allocate')
  @Post('reservations')
  @ApiZodBody(reserveSchema)
  reserve(
    @Body(new ZodPipe(reserveSchema)) body: ReserveInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.reserve(actor, body, meta);
  }

  @RequirePermission('rooms.allocate')
  @Post('reservations/:id/cancel')
  @HttpCode(200)
  @ApiZodBody(cancelReservationSchema)
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(cancelReservationSchema)) body: CancelReservationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.cancel(actor, id, body, meta);
  }

  /** The service limits this to residents the caller may see. */
  @RequirePermission('residents.read', 'rooms.allocate')
  @Get('residents/:id')
  resident(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() actor: Principal) {
    return this.service.forResident(actor, id);
  }

  @RequirePermission('rooms.read')
  @Get('occupancy')
  report(
    @Query(new ZodPipe(occupancyQuerySchema)) query: OccupancyQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.occupancy.report(actor, query);
  }

  @RequirePermission('reports.export')
  @Post('occupancy/export')
  @HttpCode(200)
  @ApiZodBody(occupancyQuerySchema)
  export(
    @Body(new ZodPipe(occupancyQuerySchema)) body: OccupancyQuery,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.occupancy.export(actor, body, meta);
  }

  @RequirePermission('rooms.read')
  @Get('calendar')
  calendar(
    @Query(new ZodPipe(calendarQuerySchema)) query: CalendarQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.occupancy.calendar(actor, query);
  }
}

@Module({
  controllers: [RoomsController, AllocationsController],
  providers: [RoomsService, AllocationsService, OccupancyService],
})
export class AccommodationModule {}
