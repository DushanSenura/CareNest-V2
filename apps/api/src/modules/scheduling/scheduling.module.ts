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
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  answerSwapSchema,
  type AnswerSwapInput,
  appointmentQuerySchema,
  type AppointmentQuery,
  availabilitySchema,
  type AvailabilityInput,
  bookingAvailabilitySchema,
  type BookingAvailabilityQuery,
  cancelShiftSchema,
  type CancelShiftInput,
  closeAppointmentSchema,
  type CloseAppointmentInput,
  createAppointmentSchema,
  type CreateAppointmentInput,
  createShiftPatternSchema,
  type CreateShiftPatternInput,
  createShiftsSchema,
  type CreateShiftsInput,
  decideSwapSchema,
  type DecideSwapInput,
  requestSwapSchema,
  type RequestSwapInput,
  rosterQuerySchema,
  type RosterQuery,
  scheduleCalendarQuerySchema,
  type ScheduleCalendarQuery,
  updateAppointmentSchema,
  type UpdateAppointmentInput,
  updateShiftPatternSchema,
  type UpdateShiftPatternInput,
  updateShiftSchema,
  type UpdateShiftInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { TransportModule } from '../transport/transport.module.js';
import { AppointmentsService } from './appointments.service.js';
import { CalendarService } from './calendar.service.js';
import { ScheduleAccess } from './common.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { AppointmentRemindersService } from './reminders.service.js';
import { ShiftsService } from './shifts.service.js';

type Id = string;

@ApiTags('shifts')
@Controller('schedule')
export class ShiftsController {
  constructor(private readonly service: ShiftsService) {}

  @RequirePermission('shifts.read_own', 'schedule.read', 'appointments.manage')
  @Get('options')
  options(@CurrentPrincipal() actor: Principal) {
    return this.service.options(actor);
  }

  @RequirePermission('shifts.manage')
  @Get('workload')
  workload(
    @Query(new ZodPipe(rosterQuerySchema)) query: RosterQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.workload(actor, query);
  }

  @RequirePermission('shifts.manage')
  @Post('patterns')
  @ApiZodBody(createShiftPatternSchema)
  createPattern(
    @Body(new ZodPipe(createShiftPatternSchema)) body: CreateShiftPatternInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createPattern(actor, body, meta);
  }

  @RequirePermission('shifts.manage')
  @Patch('patterns/:id')
  @ApiZodBody(updateShiftPatternSchema)
  updatePattern(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateShiftPatternSchema)) body: UpdateShiftPatternInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updatePattern(actor, id, body, meta);
  }

  @RequirePermission('shifts.read_own', 'shifts.read')
  @Get('shifts')
  roster(
    @Query(new ZodPipe(rosterQuerySchema)) query: RosterQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.roster(actor, query);
  }

  @RequirePermission('shifts.manage')
  @Post('shifts')
  @ApiZodBody(createShiftsSchema)
  create(
    @Body(new ZodPipe(createShiftsSchema)) body: CreateShiftsInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.create(actor, body, meta);
  }

  @RequirePermission('shifts.manage')
  @Put('shifts/:id')
  @ApiZodBody(updateShiftSchema)
  update(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateShiftSchema)) body: UpdateShiftInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.update(actor, id, body, meta);
  }

  @RequirePermission('shifts.manage')
  @Post('shifts/:id/cancellation')
  @HttpCode(200)
  @ApiZodBody(cancelShiftSchema)
  cancel(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(cancelShiftSchema)) body: CancelShiftInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.cancel(actor, id, body, meta);
  }

  @RequirePermission('shifts.read_own')
  @Get('availability')
  availability(@CurrentPrincipal() actor: Principal) {
    return this.service.availability(actor);
  }

  @RequirePermission('shifts.read_own')
  @Post('availability')
  @ApiZodBody(availabilitySchema)
  addAvailability(
    @Body(new ZodPipe(availabilitySchema)) body: AvailabilityInput,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.addAvailability(actor, body);
  }

  @RequirePermission('shifts.read_own')
  @Delete('availability/:id')
  removeAvailability(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.removeAvailability(actor, id);
  }

  @RequirePermission('shifts.read_own', 'shifts.manage')
  @Get('swaps')
  swaps(@CurrentPrincipal() actor: Principal) {
    return this.service.swaps(actor);
  }

  @RequirePermission('shifts.read_own')
  @Post('swaps')
  @ApiZodBody(requestSwapSchema)
  requestSwap(
    @Body(new ZodPipe(requestSwapSchema)) body: RequestSwapInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.requestSwap(actor, body, meta);
  }

  @RequirePermission('shifts.read_own')
  @Post('swaps/:id/answer')
  @HttpCode(200)
  @ApiZodBody(answerSwapSchema)
  answerSwap(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(answerSwapSchema)) body: AnswerSwapInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.answerSwap(actor, id, body, meta);
  }

  @RequirePermission('shifts.manage')
  @Post('swaps/:id/decision')
  @HttpCode(200)
  @ApiZodBody(decideSwapSchema)
  decideSwap(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(decideSwapSchema)) body: DecideSwapInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.decideSwap(actor, id, body, meta);
  }

  @RequirePermission('shifts.read_own')
  @Post('swaps/:id/withdrawal')
  @HttpCode(200)
  withdrawSwap(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.withdrawSwap(actor, id, meta);
  }
}

@ApiTags('appointments')
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly service: AppointmentsService) {}

  @RequirePermission('schedule.read', 'schedule.manage', 'appointments.manage')
  @Get()
  list(
    @Query(new ZodPipe(appointmentQuerySchema)) query: AppointmentQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('schedule.manage', 'appointments.manage')
  @Get('availability')
  availability(
    @Query(new ZodPipe(bookingAvailabilitySchema)) query: BookingAvailabilityQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.availability(actor, query);
  }

  @RequirePermission('schedule.read', 'schedule.manage', 'appointments.manage')
  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.detail(actor, id);
  }

  @RequirePermission('schedule.manage', 'appointments.manage')
  @Post()
  @ApiZodBody(createAppointmentSchema)
  create(
    @Body(new ZodPipe(createAppointmentSchema)) body: CreateAppointmentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.create(actor, body, meta);
  }

  @RequirePermission('schedule.manage', 'appointments.manage')
  @Put(':id')
  @ApiZodBody(updateAppointmentSchema)
  update(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateAppointmentSchema)) body: UpdateAppointmentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.update(actor, id, body, meta);
  }

  @RequirePermission('schedule.manage', 'appointments.manage')
  @Post(':id/closure')
  @HttpCode(200)
  @ApiZodBody(closeAppointmentSchema)
  close(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(closeAppointmentSchema)) body: CloseAppointmentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.close(actor, id, body, meta);
  }
}

@ApiTags('calendar')
@Controller()
export class CalendarController {
  constructor(private readonly service: CalendarService) {}

  @RequirePermission('shifts.read_own', 'schedule.read')
  @Get('calendar')
  events(
    @Query(new ZodPipe(scheduleCalendarQuerySchema)) query: ScheduleCalendarQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.events(actor, query);
  }

  @RequirePermission('shifts.read_own', 'schedule.read')
  @Post('calendar/export')
  @HttpCode(200)
  @ApiZodBody(scheduleCalendarQuerySchema)
  export(
    @Body(new ZodPipe(scheduleCalendarQuerySchema)) body: ScheduleCalendarQuery,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.export(actor, body, meta);
  }

  @RequirePermission('shifts.read_own', 'schedule.read')
  @Get('reminders')
  reminders(@CurrentPrincipal() actor: Principal) {
    return this.service.reminders(actor);
  }
}

@Module({
  imports: [TransportModule, NotificationsModule],
  controllers: [ShiftsController, AppointmentsController, CalendarController],
  providers: [
    ScheduleAccess,
    ShiftsService,
    AppointmentsService,
    CalendarService,
    AppointmentRemindersService,
  ],
  exports: [AppointmentRemindersService],
})
export class SchedulingModule {}
