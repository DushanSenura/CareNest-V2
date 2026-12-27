import { Global, Module } from '@nestjs/common';
import { EmailQueue } from '../infrastructure/queue/email.queue.js';
import { PushQueue } from '../infrastructure/queue/push.queue.js';
import { AuditService } from './audit-logs/audit.service.js';
import { CredentialService } from './auth/credential.service.js';
import { PasswordService } from './auth/password.service.js';
import { SessionService } from './auth/session.service.js';
import { TokenService } from './auth/token.service.js';
import { FeatureService } from './features/feature.service.js';
import { PolicyService } from './platform/policy.service.js';
import { SettingsService } from './platform/settings.service.js';
import { RequestCounters } from './monitoring/counters.js';
import { RoleSyncService } from './roles/role-sync.service.js';
import { SubscriptionLimits } from './subscriptions/limits.js';

const providers = [
  AuditService,
  CredentialService,
  EmailQueue,
  FeatureService,
  PasswordService,
  PolicyService,
  PushQueue,
  RequestCounters,
  RoleSyncService,
  SessionService,
  SettingsService,
  SubscriptionLimits,
  TokenService,
];

/** Services shared by the global guards and several feature modules. */
@Global()
@Module({ providers, exports: providers })
export class SecurityModule {}
