import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Permission } from '@carenest/permissions';
import { type AuthenticatedRequest, requestMeta } from './principal.js';

export const IS_PUBLIC = 'carenest:public';
export const AUTHENTICATED_ONLY = 'carenest:authenticated-only';
export const REQUIRED_PERMISSIONS = 'carenest:permissions';
export const ALLOW_PENDING_PASSWORD = 'carenest:allow-pending-password';
export const SENSITIVE_RATE_LIMIT = 'carenest:sensitive-rate-limit';
export const ALLOW_DURING_MAINTENANCE = 'carenest:allow-during-maintenance';
export const SIGNED_EXTERNAL = 'carenest:signed-external';

/** No session required. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Any signed-in user; the handler may only touch the caller's own records. */
export const AuthenticatedOnly = () => SetMetadata(AUTHENTICATED_ONLY, true);
/** The caller needs at least one of these. Record scope must still be checked by the service. */
export const RequirePermission = (...permissions: [Permission, ...Permission[]]) =>
  SetMetadata(REQUIRED_PERMISSIONS, permissions);
/** Reachable while a temporary password has not been replaced. */
export const AllowPendingPasswordChange = () => SetMetadata(ALLOW_PENDING_PASSWORD, true);
/** Account security actions stay available while the platform is in maintenance. */
export const AllowDuringMaintenance = () => SetMetadata(ALLOW_DURING_MAINTENANCE, true);
/**
 * A request from another server, which sends no origin. The handler must verify its signature
 * before doing anything with it. Never use this on a route a browser calls.
 */
export const SignedExternalRequest = () => SetMetadata(SIGNED_EXTERNAL, true);
/** Applies the stricter sign-in rate limit. */
export const SensitiveRateLimit = () => SetMetadata(SENSITIVE_RATE_LIMIT, true);

export const CurrentPrincipal = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const { principal } = context.switchToHttp().getRequest<AuthenticatedRequest>();
  if (!principal) throw new Error('CurrentPrincipal used on a route without authentication');
  return principal;
});

export const Meta = createParamDecorator((_: unknown, context: ExecutionContext) =>
  requestMeta(context.switchToHttp().getRequest<AuthenticatedRequest>()),
);
