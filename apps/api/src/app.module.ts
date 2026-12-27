import { type DynamicModule, type ExecutionContext, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response-envelope.interceptor.js';
import { assignRequestId } from './common/request-id.js';
import { SENSITIVE_RATE_LIMIT } from './common/security/decorators.js';
import { ConfigModule } from './config/config.module.js';
import { developmentLoginEnabled, type Env } from './config/env.js';
import { InfrastructureModule } from './infrastructure/infrastructure.module.js';
import { RedisService } from './infrastructure/redis/redis.service.js';
import { RedisThrottlerStorage } from './infrastructure/redis/throttler.storage.js';
import { AccommodationModule } from './modules/accommodation/accommodation.module.js';
import { AdmissionsModule } from './modules/admissions/admissions.module.js';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module.js';
import { CareModule } from './modules/care/care.module.js';
import { ClinicalModule } from './modules/clinical/clinical.module.js';
import { HrModule } from './modules/hr/hr.module.js';
import { IncidentsModule } from './modules/incidents/incidents.module.js';
import { PayrollModule } from './modules/payroll/payroll.module.js';
import { SchedulingModule } from './modules/scheduling/scheduling.module.js';
import { ActivitiesModule } from './modules/activities/activities.module.js';
import { AiModule } from './modules/ai/ai.module.js';
import { DailyReportsModule } from './modules/daily-reports/daily-reports.module.js';
import { DevicesModule } from './modules/devices/devices.module.js';
import { TelemedicineModule } from './modules/telemedicine/telemedicine.module.js';
import { ConfigurationModule } from './modules/configuration/configuration.module.js';
import { FeaturesModule } from './modules/features/features.module.js';
import { AlertsModule } from './modules/alerts/alerts.module.js';
import { FinanceModule } from './modules/finance/finance.module.js';
import { InventoryModule } from './modules/inventory/inventory.module.js';
import { MaintenanceModule } from './modules/maintenance/maintenance.module.js';
import { MealsModule } from './modules/meals/meals.module.js';
import { TransportModule } from './modules/transport/transport.module.js';
import { VisitorsModule } from './modules/visitors/visitors.module.js';
import { MedicationModule } from './modules/medication/medication.module.js';
import { MetricsModule } from './modules/monitoring/metrics.module.js';
import { RehabModule } from './modules/rehab/rehab.module.js';
import { DocumentsModule } from './modules/documents/documents.module.js';
import { FamilyModule } from './modules/family/family.module.js';
import { MessagingModule } from './modules/messaging/messaging.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { ReportingModule } from './modules/reporting/reporting.module.js';
import { SecurityAdminModule } from './modules/security-admin/security-admin.module.js';
import { SupportModule } from './modules/support/support.module.js';
import { DevelopmentLoginModule } from './modules/auth/development-login.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AuthGuard, OriginGuard, PermissionsGuard } from './modules/auth/guards.js';
import { HealthModule } from './modules/health/health.module.js';
import { OperationsModule } from './modules/operations/operations.module.js';
import { OrganizationsModule } from './modules/organizations/organizations.module.js';
import { PlatformModule } from './modules/platform/platform.module.js';
import { ResidentsModule } from './modules/residents/residents.module.js';
import { AccessControlModule } from './modules/access-control/access-control.module.js';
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
        NotificationsModule,
        HealthModule,
        AuthModule,
        ...(developmentLoginEnabled(env) ? [DevelopmentLoginModule] : []),
        OrganizationsModule,
        UsersModule,
        RolesModule,
        AccessControlModule,
        AuditLogsModule,
        OperationsModule,
        ResidentsModule,
        AdmissionsModule,
        AccommodationModule,
        CareModule,
        DailyReportsModule,
        ClinicalModule,
        RehabModule,
        IncidentsModule,
        MedicationModule,
        HrModule,
        PayrollModule,
        SchedulingModule,
        InventoryModule,
        MaintenanceModule,
        AlertsModule,
        ConfigurationModule,
        FeaturesModule,
        FinanceModule,
        MealsModule,
        ActivitiesModule,
        VisitorsModule,
        TransportModule,
        DocumentsModule,
        PlatformModule,
        SubscriptionsModule,
        MessagingModule,
        FamilyModule,
        ReportingModule,
        SecurityAdminModule,
        SupportModule,
        TelemedicineModule,
        DevicesModule,
        AiModule,
        MetricsModule,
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
