/**
 * Measurements for a monitoring system, in the Prometheus text format. Counts and states only:
 * no names, addresses or identifiers. Off unless a token is configured.
 */
import {
  Controller,
  Get,
  Headers,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  type OnModuleDestroy,
  StreamableFile,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { QUEUES, WORKER_HEARTBEAT } from '@carenest/constants';
import { Queue } from 'bullmq';
import { Public } from '../../common/security/decorators.js';
import { safeEqual } from '../../common/security/crypto.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';
import { HealthModule } from '../health/health.module.js';
import { HealthService } from '../health/health.service.js';
import { RequestCounters } from './counters.js';

@Injectable()
export class MetricsService implements OnModuleDestroy {
  private readonly queues: Queue[];

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly health: HealthService,
    private readonly counters: RequestCounters,
    @Inject(ENV) env: Env,
  ) {
    this.queues = Object.values(QUEUES).map(
      (name) => new Queue(name, { connection: redis.client, prefix: env.QUEUE_PREFIX }),
    );
    for (const queue of this.queues) queue.on('error', () => undefined);
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all(this.queues.map((queue) => queue.close()));
  }

  async render(): Promise<string> {
    const lines: string[] = [];
    const metric = (name: string, type: 'gauge' | 'counter', help: string) =>
      lines.push(`# HELP ${name} ${help}`, `# TYPE ${name} ${type}`);
    const value = (name: string, amount: number, labels = '') =>
      lines.push(`${name}${labels ? `{${labels}}` : ''} ${amount}`);

    const { dependencies } = await this.health.readiness();
    metric('carenest_dependency_up', 'gauge', 'Whether a dependency answers');
    for (const [name, state] of Object.entries(dependencies)) {
      value('carenest_dependency_up', state === 'up' ? 1 : 0, `dependency="${name}"`);
    }
    metric('carenest_process_uptime_seconds', 'gauge', 'Seconds the API has been running');
    value('carenest_process_uptime_seconds', Math.floor(process.uptime()));
    metric('carenest_process_resident_memory_bytes', 'gauge', 'Memory held by the API');
    value('carenest_process_resident_memory_bytes', process.memoryUsage().rss);

    metric('carenest_http_requests_total', 'counter', 'Requests answered, by status class');
    for (const [status, count] of this.counters.requests) {
      value('carenest_http_requests_total', count, `status="${status}"`);
    }
    metric('carenest_http_request_seconds_total', 'counter', 'Time spent answering requests');
    value('carenest_http_request_seconds_total', this.counters.seconds);

    if (dependencies.cache === 'up') {
      metric('carenest_worker_up', 'gauge', 'Whether the background worker reported recently');
      value('carenest_worker_up', (await this.redis.client.get(WORKER_HEARTBEAT.key)) ? 1 : 0);
      metric('carenest_queue_jobs', 'gauge', 'Jobs by queue and state');
      for (const queue of this.queues) {
        const counts = await queue.getJobCounts('waiting', 'active', 'delayed', 'failed');
        for (const [state, count] of Object.entries(counts)) {
          value('carenest_queue_jobs', count, `queue="${queue.name}",state="${state}"`);
        }
      }
    }
    if (dependencies.database === 'up') {
      const [good, checked] = await Promise.all([
        this.prisma.backupJob.findFirst({
          where: { status: 'SUCCEEDED' },
          orderBy: { startedAt: 'desc' },
        }),
        this.prisma.backupJob.findFirst({
          where: { verifiedAt: { not: null } },
          orderBy: { verifiedAt: 'desc' },
        }),
      ]);
      const age = (date: Date) => Math.floor((Date.now() - date.getTime()) / 1000);
      // Absent, not zero, when there is none: alert on absence too.
      if (good) {
        metric('carenest_backup_age_seconds', 'gauge', 'Age of the newest successful backup');
        value('carenest_backup_age_seconds', age(good.startedAt));
      }
      if (checked?.verifiedAt) {
        metric('carenest_backup_verified_age_seconds', 'gauge', 'Age of the newest restore check');
        value('carenest_backup_verified_age_seconds', age(checked.verifiedAt));
      }
    }
    return `${lines.join('\n')}\n`;
  }
}

@ApiTags('monitoring')
@Controller('metrics')
export class MetricsController {
  constructor(
    private readonly service: MetricsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Public()
  @Get()
  async metrics(@Headers('authorization') authorization: string | undefined) {
    const token = this.env.METRICS_TOKEN;
    if (!token) throw new NotFoundException('Not found.');
    if (!safeEqual(authorization ?? '', `Bearer ${token}`)) {
      throw new UnauthorizedException({
        code: 'UNAUTHENTICATED',
        message: 'The monitoring token was not accepted.',
      });
    }
    // A file response is sent as it is, without the usual JSON envelope.
    return new StreamableFile(Buffer.from(await this.service.render()), {
      type: 'text/plain; version=0.0.4; charset=utf-8',
    });
  }
}

@Module({
  imports: [HealthModule],
  controllers: [MetricsController],
  providers: [MetricsService],
})
export class MetricsModule {}
