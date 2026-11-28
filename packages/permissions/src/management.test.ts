import { describe, expect, it } from 'vitest';
import { canManageRole, MANAGEABLE_ROLES, roleConflict } from './management.js';
import { hasPermission, ROLE_PERMISSIONS } from './matrix.js';
import { ROLES } from './roles.js';

describe('account management rules', () => {
  it('lets only the platform administrator create administrators', () => {
    for (const actor of ROLES.filter((role) => role !== 'SUPER_ADMIN')) {
      expect(canManageRole(actor, 'ADMIN')).toBe(false);
      expect(canManageRole(actor, 'SUPER_ADMIN')).toBe(false);
    }
  });

  it('stops HR granting management, finance or HR authority', () => {
    for (const role of [
      'HR_MANAGER',
      'FINANCE_OFFICER',
      'FACILITY_MANAGER',
      'BRANCH_MANAGER',
    ] as const) {
      expect(canManageRole('HR_MANAGER', role)).toBe(false);
    }
  });

  it('gives manageable roles only to roles holding an account permission', () => {
    for (const role of ROLES) {
      const permitted =
        hasPermission(role, 'staff.manage') || hasPermission(role, 'admin_accounts.manage');
      expect(MANAGEABLE_ROLES[role].length > 0).toBe(permitted);
    }
  });
});

describe('segregation of duties', () => {
  it('keeps payroll preparation and approval apart, in roles and in combinations', () => {
    for (const role of ROLES) {
      const both = ['payroll.prepare', 'payroll.approve'].every((p) =>
        (ROLE_PERMISSIONS[role] as readonly string[]).includes(p),
      );
      expect(both, role).toBe(false);
    }
    const preparers = ROLES.filter((r) => hasPermission(r, 'payroll.prepare'));
    const approvers = ROLES.filter((r) => hasPermission(r, 'payroll.approve'));
    for (const preparer of preparers) {
      for (const approver of approvers) {
        expect(roleConflict([preparer, approver])).not.toBeNull();
      }
    }
  });

  it('never combines platform administration with a tenant role', () => {
    expect(roleConflict(['SUPER_ADMIN', 'NURSE'])).toEqual(['SUPER_ADMIN', 'NURSE']);
    expect(roleConflict(['NURSE', 'CARE_MANAGER'])).toBeNull();
    expect(roleConflict(['SUPER_ADMIN'])).toBeNull();
  });
});
