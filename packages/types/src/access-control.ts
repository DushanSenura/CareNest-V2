/** Access control: widening or narrowing what a role, or one person, may do in an organization. */

export interface AccessOrganization {
  id: string;
  name: string;
}

export interface AccessRoleEntry {
  key: string;
  label: string;
  /** People holding the role in the organization. */
  members: number;
  /** Permissions changed for the whole role. */
  changes: number;
}

export interface AccessMemberEntry {
  id: string;
  name: string;
  email: string;
  status: string;
  roles: { key: string; label: string }[];
  /** Permissions changed for this person alone. */
  changes: number;
}

export interface AccessOverrideEntry {
  permission: string;
  effect: 'GRANT' | 'REVOKE';
  reason: string;
  by: string;
  at: string;
}

export interface AccessDetail {
  organizationId: string;
  subject:
    | { kind: 'ROLE'; key: string; label: string; members: number }
    | {
        kind: 'USER';
        id: string;
        name: string;
        email: string;
        roles: { key: string; label: string }[];
      };
  /**
   * What the subject has before the changes shown here: for a role, the grants it comes with;
   * for a person, what their roles give them in this organization.
   */
  base: string[];
  overrides: AccessOverrideEntry[];
  /** What the subject has now. */
  effective: string[];
  /** The permissions the signed-in person may give. The rest cannot be switched on by them. */
  grantable: string[];
}
