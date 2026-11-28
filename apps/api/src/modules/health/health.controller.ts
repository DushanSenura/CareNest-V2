import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { APP } from '@carenest/constants';
import type { LivenessReport, ReadinessReport } from '@carenest/types';
import { Public } from '../../common/security/decorators.js';
import { HealthService } from './health.service.js';

/** Unauthenticated probes. They expose only coarse up/down state. */
@ApiTags('health')
@Public()
@SkipThrottle({ default: true, auth: true })
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get('live')
  @ApiOperation({ summary: 'Process is running' })
  @ApiOkResponse({ description: 'The API process is alive.' })
  live(): LivenessReport {
    return { status: 'ok', version: APP.version, uptimeSeconds: Math.floor(process.uptime()) };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Dependencies are reachable' })
  @ApiOkResponse({ description: 'Database, cache and object storage are reachable.' })
  @ApiServiceUnavailableResponse({ description: 'At least one dependency is unreachable.' })
  async ready(): Promise<ReadinessReport> {
    const report = await this.health.readiness();
    if (report.status !== 'ready') {
      throw new ServiceUnavailableException({
        code: 'SERVICE_UNAVAILABLE',
        message: 'One or more services are unavailable.',
        details: report,
      });
    }
    return report;
  }
}
