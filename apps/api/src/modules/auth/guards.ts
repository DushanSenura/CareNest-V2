import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AUTH_COOKIES, CSRF_HEADER } from '@carenest/constants';
import type { Permission } from '@carenest/permissions';
import type { Response } from 'express';
import {
  ALLOW_DURING_MAINTENANCE,
  ALLOW_PENDING_PASSWORD,
  AUTHENTICATED_ONLY,
  IS_PUBLIC,
  REQUIRED_PERMISSIONS,
  SIGNED_EXTERNAL,
} from '../../common/security/decorators.js';
import { type AuthenticatedRequest, requestMeta } from '../../common/security/principal.js';
import { ENV, type Env } from '../../config/env.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { SettingsService } from '../platform/settings.service.js';
import { SessionService, unauthenticated } from './session.service.js';
import { TokenService } from './token.service.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const csrfRejected = () =>
  new ForbiddenException({
    code: 'CSRF_REJECTED',
    message: 'The request could not be verified. Reload the page and try again.',
  });

/** Every state-changing request, signed in or not, must come from the web app's own origin. */
@Injectable()
export class OriginGuard implements CanActivate {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    // Only a route that is public and authenticates its caller by signature is exempt.
    if (
      this.reflector.getAllAndOverride<boolean>(SIGNED_EXTERNAL, targets) &&
      this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)
    ) {
      return true;
    }
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (SAFE_METHODS.has(request.method)) return true;
    const { origin } = request.headers;
    if (origin && this.env.WEB_ORIGINS.includes(origin)) return true;
    throw csrfRejected();
  }
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly sessions: SessionService,
    private readonly settings: SettingsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token: unknown = request.cookies?.[AUTH_COOKIES.access];
    const claims = typeof token === 'string' ? await this.tokens.verifyAccess(token) : null;
    const principal = claims && (await this.sessions.resolve(claims.userId, claims.sessionId));
    if (!principal) throw unauthenticated();

    if (
      !SAFE_METHODS.has(request.method) &&
      !this.tokens.isCsrfTokenValid(principal.sessionId, request.headers[CSRF_HEADER])
    ) {
      throw csrfRejected();
    }
    if (
      principal.mustChangePassword &&
      !this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_PASSWORD, targets)
    ) {
      throw new ForbiddenException({
        code: 'PASSWORD_CHANGE_REQUIRED',
        message: 'Replace your temporary password before continuing.',
      });
    }
    // The same few account routes stay open while two-step verification is being set up.
    if (
      principal.mustEnableMfa &&
      !this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_PASSWORD, targets)
    ) {
      throw new ForbiddenException({
        code: 'MFA_REQUIRED',
        message: 'Turn on two-step verification to continue.',
      });
    }
    // Maintenance pauses changes; reading stays possible and platform administrators continue.
    if (
      !SAFE_METHODS.has(request.method) &&
      principal.role !== 'SUPER_ADMIN' &&
      !this.reflector.getAllAndOverride<boolean>(ALLOW_DURING_MAINTENANCE, targets)
    ) {
      const maintenance = await this.settings.get('maintenance');
      if (maintenance.enabled) {
        throw new ServiceUnavailableException({
          code: 'MAINTENANCE',
          message: maintenance.message,
        });
      }
    }
    request.principal = principal;
    context
      .switchToHttp()
      .getResponse<Response>()
      .setHeader('x-session-expires', principal.idleExpiresAt.toISOString());
    return true;
  }
}

/** Default deny: a protected route that declares no rule is refused. */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const required = this.reflector.getAllAndOverride<Permission[]>(REQUIRED_PERMISSIONS, targets);
    if (!required && this.reflector.getAllAndOverride<boolean>(AUTHENTICATED_ONLY, targets)) {
      return true;
    }
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const { principal } = request;
    if (principal && required?.some((permission) => principal.permissions.has(permission))) {
      return true;
    }
    if (principal) {
      await this.audit.record(
        {
          category: 'SECURITY',
          action: 'authorization.denied',
          resourceType: 'route',
          outcome: 'DENIED',
          severity: 'WARNING',
          actorId: principal.userId,
          actorRole: principal.role,
          organizationId: principal.scope.organizationId,
          facilityId: principal.scope.facilityId,
          metadata: {
            method: request.method,
            route: (request.route as { path?: string } | undefined)?.path ?? null,
          },
        },
        requestMeta(request),
      );
    }
    throw new ForbiddenException({
      code: 'FORBIDDEN',
      message: 'You do not have permission to perform this action.',
    });
  }
}
