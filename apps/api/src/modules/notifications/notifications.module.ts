import { Body, Controller, Get, Global, HttpCode, Module, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  markReadSchema,
  type MarkReadInput,
  notificationQuerySchema,
  type NotificationQuery,
  preferenceSchema,
  type PreferenceInput,
  pushRemoveSchema,
  type PushRemoveInput,
  pushSubscribeSchema,
  type PushSubscribeInput,
} from '@carenest/validation';
import { CurrentPrincipal, RequirePermission } from '../../common/security/decorators.js';
import type { Principal } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { NotificationsService } from './notifications.service.js';

/** Every route here touches only the caller's own notifications. */
@ApiTags('notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @RequirePermission('notifications.read')
  @Get()
  list(
    @Query(new ZodPipe(notificationQuerySchema)) query: NotificationQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.list(actor, query);
  }

  @RequirePermission('notifications.read')
  @Get('counts')
  counts(@CurrentPrincipal() actor: Principal) {
    return this.service.counts(actor);
  }

  @RequirePermission('notifications.read')
  @Post('read')
  @HttpCode(200)
  @ApiZodBody(markReadSchema)
  async read(
    @Body(new ZodPipe(markReadSchema)) body: MarkReadInput,
    @CurrentPrincipal() actor: Principal,
  ) {
    await this.service.markRead(actor, body.id);
    return { read: true };
  }

  @RequirePermission('notifications.read')
  @Get('push')
  push(@CurrentPrincipal() actor: Principal) {
    return this.service.pushState(actor);
  }

  @RequirePermission('notifications.read')
  @Post('push')
  @HttpCode(200)
  @ApiZodBody(pushSubscribeSchema)
  async subscribe(
    @Body(new ZodPipe(pushSubscribeSchema)) body: PushSubscribeInput,
    @CurrentPrincipal() actor: Principal,
  ) {
    await this.service.subscribe(actor, body);
    return { subscribed: true };
  }

  @RequirePermission('notifications.read')
  @Post('push/removal')
  @HttpCode(200)
  @ApiZodBody(pushRemoveSchema)
  async unsubscribe(
    @Body(new ZodPipe(pushRemoveSchema)) body: PushRemoveInput,
    @CurrentPrincipal() actor: Principal,
  ) {
    await this.service.unsubscribe(actor, body.endpoint);
    return { subscribed: false };
  }

  @RequirePermission('notifications.read')
  @Get('preferences')
  preferences(@CurrentPrincipal() actor: Principal) {
    return this.service.preferences(actor);
  }

  @RequirePermission('notifications.read')
  @Put('preferences')
  @ApiZodBody(preferenceSchema)
  async savePreferences(
    @Body(new ZodPipe(preferenceSchema)) body: PreferenceInput,
    @CurrentPrincipal() actor: Principal,
  ) {
    await this.service.savePreferences(actor, body);
    return { saved: true };
  }
}

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
