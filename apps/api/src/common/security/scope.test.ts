import { describe, expect, it } from 'vitest';
import type { Principal } from './principal.js';
import { branchScope, facilityScope, organizationScope, userScope } from './scope.js';

function principal(role: Principal['role'], scope: Partial<Principal['scope']> = {}): Principal {
  return {
    userId: 'u',
    sessionId: 's',
    assignmentId: 'a',
    role,
    permissions: new Set(),
    scope: { organizationId: null, facilityId: null, branchId: null, ...scope },
    mustChangePassword: false,
    mustEnableMfa: false,
    idleExpiresAt: new Date(),
  };
}

describe('tenant scope', () => {
  it('limits a facility account to its organization and facility', () => {
    const admin = principal('ADMIN', { organizationId: 'o1', facilityId: 'f1' });
    expect(organizationScope(admin)).toEqual({ id: 'o1' });
    expect(facilityScope(admin)).toEqual({ organizationId: 'o1', id: 'f1' });
    expect(branchScope(admin)).toEqual({ organizationId: 'o1', facilityId: 'f1' });
    expect(userScope(admin)).toEqual({
      // Roles a platform administrator added for testing do not bring them into a tenant.
      assignments: { some: { organizationId: 'o1', facilityId: 'f1', testing: false } },
    });
  });

  it('matches nothing when a tenant account has no organization', () => {
    const broken = principal('ADMIN');
    for (const scope of [organizationScope, facilityScope, branchScope, userScope]) {
      expect(scope(broken)).toEqual({ id: { in: [] } });
    }
  });

  it('shows platform administrators only administrator accounts', () => {
    expect(userScope(principal('SUPER_ADMIN'))).toEqual({
      assignments: { some: { roleKey: { in: ['SUPER_ADMIN', 'ADMIN'] } } },
    });
  });
});
