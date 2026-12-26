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
  /** Two-step verification must be turned on before anything else can be used. */
  mustEnableMfa: boolean;
  /** The organization lets care drafts wait on this device while there is no connection. */
  offlineCare: boolean;
  /** The organization's own name and logo version, when it has set them. */
  brand: { name: string | null; logo: number | null } | null;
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
  /** When it was closed for good. Restoring clears it. */
  archivedAt: string | null;
}

export interface FacilitySummary extends ContactFields {
  id: string;
  organizationId: string;
  organizationName: string;
  code: string;
  name: string;
  timezone: string;
  kind: string | null;
  capacity: number | null;
  branchCount: number;
  userCount: number;
  archivedAt: string | null;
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
  /** Set when a role change was asked for and waits for a second person. */
  pendingApproval?: RoleApprovalSummary;
}

export interface RoleApprovalSummary {
  id: string;
  kind: 'CREATE_ACCOUNT' | 'ADD_ROLE' | 'REPLACE_ROLE';
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  role: string;
  roleLabel: string;
  name: string;
  email: string;
  /** The organization, facility and branch the role would cover. */
  place: string;
  requestedBy: string;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  note: string | null;
  /** The signed-in person asked for it. */
  mine: boolean;
  canDecide: boolean;
}

/** The answer to creating an account whose role needs a second person. */
export interface PendingAccount {
  pendingApproval: RoleApprovalSummary;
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
