import type { Permission, Role } from '@carenest/permissions';
import type { Request } from 'express';

/** Tenant boundary of an account. Only platform administrators have no organization. */
export interface TenantScope {
  organizationId: string | null;
  facilityId: string | null;
  branchId: string | null;
}

/** The authenticated caller, rebuilt from the database on every request. */
export interface Principal {
  userId: string;
  sessionId: string;
  /** The role in use for this session. */
  assignmentId: string;
  role: Role;
  permissions: ReadonlySet<Permission>;
  /** The role's scope, narrowed to the chosen facility or branch. */
  scope: TenantScope;
  mustChangePassword: boolean;
  /** The policy requires two-step verification and this account has not turned it on. */
  mustEnableMfa: boolean;
  idleExpiresAt: Date;
}

export interface RequestMeta {
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}

export type AuthenticatedRequest = Request & { principal?: Principal; id?: unknown };

export function requestMeta(request: AuthenticatedRequest): RequestMeta {
  return {
    requestId: typeof request.id === 'string' ? request.id : null,
    ipAddress: request.ip?.slice(0, 64) ?? null,
    userAgent: request.headers['user-agent']?.slice(0, 400) ?? null,
  };
}
