/** Tells attendees once that an appointment is coming, at the lead time chosen for it. */
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';

/** The longest lead time that can be chosen is a week. */
const HORIZON_MS = 8 * 24 * 3_600_000;

@Injectable()
export class AppointmentRemindersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Each row is claimed before anyone is told, so several API instances can run this. */
  async remindDue(now = new Date()): Promise<number> {
    const rows = await this.prisma.appointment.findMany({
      where: {
        status: 'SCHEDULED',
        remindedAt: null,
        remindMinutes: { not: null },
        startsAt: { gt: now, lte: new Date(now.getTime() + HORIZON_MS) },
      },
      include: { attendees: true },
      orderBy: { startsAt: 'asc' },
      take: 500,
    });
    let sent = 0;
    for (const row of rows) {
      if (row.startsAt.getTime() - row.remindMinutes! * 60_000 > now.getTime()) continue;
      const claimed = await this.prisma.appointment.updateMany({
        where: { id: row.id, remindedAt: null },
        data: { remindedAt: now },
      });
      if (!claimed.count) continue;
      sent += 1;
      await this.notifications.send({
        userIds: [...row.attendees.map((a) => a.userId), row.createdById],
        category: 'STAFF',
        title: 'An appointment is coming up',
        path: `appointments/${row.id}`,
      });
    }
    return sent;
  }
}
