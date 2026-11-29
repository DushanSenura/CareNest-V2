/**
 * In-app notifications with optional email. Titles are deliberately general: no resident, health
 * or money detail leaves the application in a notification.
 */
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { QUEUES } from '@carenest/constants';
import { isRole, ROLE_DETAILS } from '@carenest/permissions';
import type {
  NotificationCounts,
  NotificationEntry,
  NotificationPreferences,
  PushState,
} from '@carenest/types';
import {
  NOTIFICATION_CATEGORIES,
  type NotificationQuery,
  type PreferenceInput,
  type PushSubscribeInput,
} from '@carenest/validation';
import { QueueEvents } from 'bullmq';
import { Redis } from 'ioredis';
import { Page, pageArgs } from '../../common/pagination.js';
import type { Principal } from '../../common/security/principal.js';
import { ENV, type Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { NotificationCategory } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { EmailQueue } from '../../infrastructure/queue/email.queue.js';
import { PushQueue } from '../../infrastructure/queue/push.queue.js';

export interface Notice {
  userIds: string[];
  category: NotificationCategory;
  title: string;
  /** A path inside the recipient's portal. */
  path: string;
}

@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private watched: { events: QueueEvents; connection: Redis }[] = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailQueue,
    private readonly push: PushQueue,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Learns from the queue whether the worker delivered each message. */
  onModuleInit(): void {
    for (const name of [QUEUES.email, QUEUES.push]) this.watch(name);
  }

  private watch(name: string): void {
    // Reading an event stream blocks a connection, so each has its own.
    const connection = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    connection.on('error', (error) => this.logger.warn(`Delivery events: ${error.name}`));
    const events = new QueueEvents(name, { connection, prefix: this.env.QUEUE_PREFIX });
    events.on('error', (error) => this.logger.warn(`Delivery events: ${error.name}`));
    events.on('completed', ({ jobId }) => void this.delivered(jobId, 'SENT'));
    events.on('failed', ({ jobId, failedReason }) => {
      void this.delivered(jobId, 'FAILED', failedReason === 'GONE');
    });
    this.watched.push({ events, connection });
  }

  async onModuleDestroy(): Promise<void> {
    for (const { events, connection } of this.watched) {
      await events.close();
      connection.disconnect();
    }
  }

  /** A push job is named after its delivery and the browser it goes to: `delivery.browser`. */
  async delivered(jobId: string, status: 'SENT' | 'FAILED', gone = false): Promise<void> {
    const [id = '', subscriptionId] = jobId.split('.');
    // Other email jobs have numeric IDs and no delivery record.
    if (!/^[0-9a-f-]{36}$/.test(id)) return;
    try {
      if (gone && subscriptionId) {
        await this.prisma.pushSubscription.deleteMany({ where: { id: subscriptionId } });
      }
      await this.prisma.notificationDelivery.updateMany({
        // One browser receiving the message is enough, whatever happens at the others.
        where: { id, ...(status === 'FAILED' ? { status: { not: 'SENT' } } : {}) },
        data: {
          status,
          error: status === 'FAILED' ? 'The message was not accepted for delivery.' : null,
        },
      });
    } catch (error) {
      this.logger.warn(`Could not record delivery: ${error instanceof Error ? error.name : ''}`);
    }
  }

  /**
   * Notifies people. Call after the change it announces has been committed; a failure here is
   * logged and never undoes that change.
   */
  async send({ userIds, category, title, path }: Notice): Promise<void> {
    const ids = [...new Set(userIds)];
    if (ids.length === 0) return;
    try {
      const users = await this.prisma.user.findMany({
        where: { id: { in: ids }, status: 'ACTIVE' },
        select: { id: true, email: true, firstName: true },
      });
      const preferences = await this.prisma.notificationPreference.findMany({
        where: { userId: { in: ids }, category },
      });
      const wants = (userId: string, channel: 'email' | 'push') =>
        preferences.some((row) => row.userId === userId && row[channel]);
      for (const user of users) {
        const browsers = wants(user.id, 'push') ? await this.browsers(user.id) : [];
        const channels = [
          ...(wants(user.id, 'email') ? ['EMAIL'] : []),
          ...(browsers.length ? ['PUSH'] : []),
        ];
        const row = await this.prisma.notification.create({
          data: {
            userId: user.id,
            category,
            title,
            path,
            deliveries: { create: channels.map((channel) => ({ channel })) },
          },
          include: { deliveries: true },
        });
        const pushed = row.deliveries.find((item) => item.channel === 'PUSH');
        for (const browser of pushed ? browsers : []) {
          await this.push.send(
            {
              endpoint: browser.endpoint,
              p256dh: browser.p256dh,
              auth: browser.auth,
              path: await this.inbox(user.id),
            },
            `${pushed!.id}.${browser.id}`,
          );
        }
        const delivery = row.deliveries.find((item) => item.channel === 'EMAIL');
        if (delivery) {
          await this.email.send(
            {
              template: 'notification',
              to: user.email,
              firstName: user.firstName,
              link: this.env.APP_URL,
            },
            delivery.id,
          );
        }
      }
    } catch (error) {
      this.logger.error(`Could not notify: ${error instanceof Error ? error.name : 'unknown'}`);
    }
  }

  /**
   * The browsers a person may be pushed to: those whose sign-in has neither ended nor expired.
   * Signing out, or having a session revoked, stops push to that browser.
   */
  private async browsers(userId: string) {
    if (!this.pushKey()) return [];
    const rows = await this.prisma.pushSubscription.findMany({ where: { userId } });
    if (!rows.length) return [];
    const live = await this.prisma.userSession.findMany({
      where: {
        id: { in: rows.map((row) => row.sessionId) },
        userId,
        revokedAt: null,
        absoluteExpiresAt: { gt: new Date() },
      },
      select: { id: true },
    });
    const sessions = new Set(live.map((session) => session.id));
    const ended = rows.filter((row) => !sessions.has(row.sessionId));
    if (ended.length) {
      await this.prisma.pushSubscription.deleteMany({
        where: { id: { in: ended.map((row) => row.id) } },
      });
    }
    return rows.filter((row) => sessions.has(row.sessionId));
  }

  /** Where opening a push message leads. */
  private async inbox(userId: string): Promise<string> {
    const primary = await this.prisma.userRole.findFirst({
      where: { userId, isPrimary: true },
      select: { roleKey: true },
    });
    return primary && isRole(primary.roleKey)
      ? `${ROLE_DETAILS[primary.roleKey].portalPath}/notifications`
      : '/';
  }

  private pushKey(): string | null {
    const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = this.env;
    return /^[A-Za-z0-9_-]{87}$/.test(publicKey ?? '') &&
      /^[A-Za-z0-9_-]{43}$/.test(privateKey ?? '')
      ? publicKey!
      : null;
  }

  async pushState(actor: Principal): Promise<PushState> {
    const publicKey = this.pushKey();
    return {
      available: !!publicKey,
      publicKey,
      devices: (await this.browsers(actor.userId)).length,
    };
  }

  async subscribe(actor: Principal, input: PushSubscribeInput): Promise<void> {
    if (!this.pushKey()) {
      throw new BadRequestException({
        code: 'PUSH_UNAVAILABLE',
        message: 'Push notifications are not set up on this installation.',
      });
    }
    const owner = { userId: actor.userId, sessionId: actor.sessionId };
    // A browser belongs to whoever is signed in on it now.
    await this.prisma.pushSubscription.upsert({
      where: { endpoint: input.endpoint },
      create: { ...input, ...owner },
      update: { p256dh: input.p256dh, auth: input.auth, ...owner },
    });
  }

  async unsubscribe(actor: Principal, endpoint: string): Promise<void> {
    await this.prisma.pushSubscription.deleteMany({
      where: { endpoint, userId: actor.userId },
    });
  }

  /** Whether someone already has an unread notice for the same place. */
  async pending(userIds: string[], path: string): Promise<Set<string>> {
    const rows = await this.prisma.notification.findMany({
      where: { userId: { in: userIds }, path, readAt: null },
      select: { userId: true },
    });
    return new Set(rows.map((row) => row.userId));
  }

  async list(actor: Principal, query: NotificationQuery) {
    const where: Prisma.NotificationWhereInput = {
      userId: actor.userId,
      ...(query.unread ? { readAt: null } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        include: { deliveries: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.notification.count({ where }),
    ]);
    const items: NotificationEntry[] = rows.map((row) => ({
      id: row.id,
      category: row.category,
      title: row.title,
      path: row.path,
      createdAt: row.createdAt.toISOString(),
      readAt: row.readAt?.toISOString() ?? null,
      email: row.deliveries.find((item) => item.channel === 'EMAIL')?.status ?? null,
      push: row.deliveries.find((item) => item.channel === 'PUSH')?.status ?? null,
    }));
    return new Page(items, total, query);
  }

  async counts(actor: Principal): Promise<NotificationCounts> {
    const [unread, messages] = await this.prisma.$transaction([
      this.prisma.notification.count({ where: { userId: actor.userId, readAt: null } }),
      this.prisma.notification.count({
        where: { userId: actor.userId, readAt: null, category: 'MESSAGE' },
      }),
    ]);
    return { unread, messages };
  }

  async markRead(actor: Principal, id?: string): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { userId: actor.userId, readAt: null, id },
      data: { readAt: new Date() },
    });
  }

  /** Marks the notices about one place as read once the person has opened it. */
  async seen(userId: string, path: string): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { userId, path, readAt: null },
      data: { readAt: new Date() },
    });
  }

  async preferences(actor: Principal): Promise<NotificationPreferences> {
    const rows = await this.prisma.notificationPreference.findMany({
      where: { userId: actor.userId },
    });
    return {
      preferences: NOTIFICATION_CATEGORIES.map((category) => {
        const row = rows.find((item) => item.category === category);
        return { category, email: row?.email ?? false, push: row?.push ?? false };
      }),
    };
  }

  async savePreferences(actor: Principal, input: PreferenceInput): Promise<void> {
    await this.prisma.$transaction(
      input.preferences.map(({ category, email, push }) =>
        this.prisma.notificationPreference.upsert({
          where: { userId_category: { userId: actor.userId, category } },
          create: { userId: actor.userId, category, email, push },
          update: { email, push },
        }),
      ),
    );
  }
}
