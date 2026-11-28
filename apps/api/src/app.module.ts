import { type DynamicModule, type ExecutionContext, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response-envelope.interceptor.js';
import { assignRequestId } from './common/request-id.js';
import { SENSITIVE_RATE_LIMIT } from './common/security/decorators.js';
import { ConfigModule } from './config/config.module.js';
import type { Env } from './config/env.js';
import { InfrastructureModule } from './infrastructure/infrastructure.module.js';
import { RedisService } from './infrastructure/redis/redis.service.js';
import { RedisThrottlerStorage } from './infrastructure/redis/throttler.storage.js';
import { AccommodationModule } from './modules/accommodation/accommodation.module.js';
import { AdmissionsModule } from './modules/admissions/admissions.module.js';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module.js';
import { CareModule } from './modules/care/care.module.js';
import { ClinicalModule } from './modules/clinical/clinical.module.js';
import { IncidentsModule } from './modules/incidents/incidents.module.js';
import { MedicationModule } from './modules/medication/medication.module.js';
import { RehabModule } from './modules/rehab/rehab.module.js';
import { DocumentsModule } from './modules/documents/documents.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AuthGuard, OriginGuard, PermissionsGuard } from './modules/auth/guards.js';
import { HealthModule } from './modules/health/health.module.js';
import { OperationsModule } from './modules/operations/operations.module.js';
import { OrganizationsModule } from './modules/organizations/organizations.module.js';
import { PlatformModule } from './modules/platform/platform.module.js';
import { ResidentsModule } from './modules/residents/residents.module.js';
import { RolesModule } from './modules/roles/roles.module.js';
import { SecurityModule } from './modules/security.module.js';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module.js';
import { UsersModule } from './modules/users/users.module.js';

export const RATE_LIMIT = { ttl: 60_000, limit: 300 };

const isSensitive = (context: ExecutionContext): boolean =>
  Reflect.getMetadata(SENSITIVE_RATE_LIMIT, context.getHandler()) === true;

@Module({})
export class AppModule {
  static register(env: Env): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.register(env),
        LoggerModule.forRoot({
          pinoHttp: {
            level: env.LOG_LEVEL,
            genReqId: assignRequestId,
            // Headers, bodies and query strings can carry secrets or resident data.
            serializers: {
              req: (request: { id: string; method: string; url: string }) => ({
                id: request.id,
                method: request.method,
                path: request.url.split('?')[0],
              }),
              res: (response: { statusCode: number }) => ({ statusCode: response.statusCode }),
            },
          },
        }),
        InfrastructureModule,
        ThrottlerModule.forRootAsync({
          inject: [RedisService],
          useFactory: (redis: RedisService) => ({
            storage: new RedisThrottlerStorage(() => redis.client, env.QUEUE_PREFIX),
            throttlers: [
              { name: 'default', ...RATE_LIMIT },
              {
                name: 'auth',
                ttl: 60_000,
                limit: env.AUTH_RATE_LIMIT,
                skipIf: (context: ExecutionContext) => !isSensitive(context),
              },
            ],
          }),
        }),
        SecurityModule,
        HealthModule,
        AuthModule,
        OrganizationsModule,
        UsersModule,
        RolesModule,
        AuditLogsModule,
        OperationsModule,
        ResidentsModule,
        AdmissionsModule,
        AccommodationModule,
        CareModule,
        ClinicalModule,
        RehabModule,
        IncidentsModule,
        MedicationModule,
        DocumentsModule,
        PlatformModule,
        SubscriptionsModule,
      ],
      providers: [
        // Guards run in this order.
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: OriginGuard },
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_GUARD, useClass: PermissionsGuard },
        { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
      ],
    };
  }
}
