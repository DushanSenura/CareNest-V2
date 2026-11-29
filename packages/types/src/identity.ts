/** Shapes returned by the identity and organization endpoints. Dates are ISO strings. */

export type OperationalStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
export type UserStatus = 'ACTIVE' | 'SUSPENDED';

export interface NamedRef {
  id: string;
  name: string;
}

export interface RoleAssignment {
  id: string;
  primary: boolean;
  /** False while its organization, facility or branch is not active. */
  available: boolean;
  role: string;
  organization: NamedRef | null;
  facility: NamedRef | null;
  branch: NamedRef | null;
}

export interface CurrentUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  /** The role in use. */
  assignment: RoleAssignment;
  /** Every role the account holds. */
  assignments: RoleAssignment[];
  /** Whether this person may add test roles to their own account. */
  roleTesting: boolean;
  /** The facility and branch currently in view; null means everything the role covers. */
  context: { facility: NamedRef | null; branch: NamedRef | null };
  permissions: string[];
  mustChangePassword: boolean;
  emailVerified: boolean;
  mfaEnabled: boolean;
  session: { id: string; rememberMe: boolean; idleExpiresAt: string; absoluteExpiresAt: string };
}

export type LoginResult =
  | { status: 'authenticated'; user: CurrentUser }
  | { status: 'mfa_required'; challengeToken: string };

export interface SessionSummary {
  id: string;
  current: boolean;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  lastActivityAt: string;
}

export interface LoginHistoryEntry {
  id: string;
  action: string;
  outcome: 'SUCCESS' | 'FAILURE' | 'DENIED';
  ipAddress: string | null;
  occurredAt: string;
}

export interface MfaSetup {
  secret: string;
  qrCode: string;
}

export interface ContextOptions {
  facilities: (NamedRef & { branches: NamedRef[] })[];
}

interface ContactFields {
  addressLine: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  status: OperationalStatus;
  version: number;
}

export interface OrganizationSummary extends ContactFields {
  id: string;
  name: string;
  slug: string;
  facilityCount: number;
}

export interface FacilitySummary extends ContactFields {
  id: string;
  organizationId: string;
  organizationName: string;
  code: string;
  name: string;
  timezone: string;
  capacity: number | null;
  branchCount: number;
  userCount: number;
}

export interface BranchSummary extends ContactFields {
  id: string;
  organizationId: string;
  facilityId: string;
  facilityName: string;
  code: string;
  name: string;
  userCount: number;
}

export interface UserSummary {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  status: UserStatus;
  locked: boolean;
  emailVerified: boolean;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  version: number;
  /** The primary role. */
  assignment: RoleAssignment;
  assignments: RoleAssignment[];
  /** Whether the signed-in user may modify this account. */
  manageable: boolean;
}

export interface CreatedUser {
  user: UserSummary;
  /** Shown once to the creator; the account must change it at first sign-in. */
  temporaryPassword: string;
}

export interface TestRoleOverview {
  enabled: boolean;
  /** The caller's own test roles. */
  items: RoleAssignment[];
  organizations: {
    id: string;
    name: string;
    facilities: { id: string; name: string; branches: NamedRef[] }[];
  }[];
}
