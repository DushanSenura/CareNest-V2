/**
 * Work that falls due by the clock: scheduled announcements, scheduled reports, staff record
 * reminders, overdue task escalation and alerts. Each claims its item before acting, so several API
 * instances can run this safely.
 */
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ENV, type Env } from '../../config/env.js';
import { AppointmentRemindersService } from '../scheduling/reminders.service.js';
import { TeamworkService } from '../care/teamwork.service.js';
import { TrainingService } from '../hr/training.service.js';
import { BackupPolicyService } from '../configuration/backup-policy.service.js';
import { AlertsService } from '../alerts/alerts.service.js';
import { AnnouncementsService } from '../messaging/announcements.service.js';
import { ReportsService } from './reports.service.js';

const EVERY_MS = 60_000;

@Injectable()
export class SchedulerService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(SchedulerService.name);
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly announcements: AnnouncementsService,
    private readonly reports: ReportsService,
    private readonly training: TrainingService,
    private readonly teamwork: TeamworkService,
    private readonly appointments: AppointmentRemindersService,
    private readonly alerts: AlertsService,
    private readonly backups: BackupPolicyService,
  ) {}

  onApplicationBootstrap(): void {
    // Tests call the due work directly.
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.announcements.dispatchDue();
      await this.reports.runDue();
      await this.training.remindDue();
      await this.teamwork.escalateOverdue();
      await this.appointments.remindDue();
      await this.alerts.scan();
      await this.backups.warnIfOverdue();
    } catch (error) {
      this.logger.error(
        `Scheduled work failed: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    } finally {
      this.running = false;
    }
  }
}
