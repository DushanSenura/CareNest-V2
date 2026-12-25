import { describe, expect, it } from 'vitest';
import { hasPermission, ROLE_PERMISSIONS } from './matrix.js';
import { PERMISSIONS, type Permission } from './permissions.js';
import { isRole, ROLE_DETAILS, ROLES } from './roles.js';

const rolesWith = (permission: Permission) =>
  ROLES.filter((role) => hasPermission(role, permission));

const residentData =
  /^(residents|admissions|assessments|care_plans|daily_care|health_reports|vitals|medical_history|diagnoses|treatment_plans|clinical_notes|allergies|lab_requests|observations|incidents|medications|billing|documents|linked_resident|clinical_)/;

describe('roles', () => {
  it('defines twenty roles with unique prefixes and portals', () => {
    expect(ROLES).toHaveLength(20);
    expect(new Set(ROLES.map((r) => ROLE_DETAILS[r].idPrefix)).size).toBe(20);
    expect(new Set(ROLES.map((r) => ROLE_DETAILS[r].portalPath)).size).toBe(20);
  });

  it('rejects unknown role names', () => {
    expect(isRole('NURSE')).toBe(true);
    expect(isRole('Nurse')).toBe(false);
    expect(isRole('__proto__')).toBe(false);
  });
});

describe('permission matrix', () => {
  it('uses resource.action identifiers without duplicates', () => {
    expect(new Set(PERMISSIONS).size).toBe(PERMISSIONS.length);
    for (const permission of PERMISSIONS) expect(permission).toMatch(/^[a-z_]+\.[a-z_]+$/);
    for (const role of ROLES) {
      expect(new Set(ROLE_PERMISSIONS[role]).size).toBe(ROLE_PERMISSIONS[role].length);
    }
  });

  it('leaves no permission unassigned', () => {
    for (const permission of PERMISSIONS) expect(rolesWith(permission)).not.toHaveLength(0);
  });

  it.each(['SUPER_ADMIN', 'HR_MANAGER'] as const)('gives %s no resident data access', (role) => {
    expect(ROLE_PERMISSIONS[role].filter((p) => residentData.test(p))).toEqual([]);
  });

  it('restricts guests to their own account and linked residents', () => {
    expect([...ROLE_PERMISSIONS.GUEST].sort()).toEqual([
      'account.manage_own',
      'announcements.read',
      'linked_resident.read',
      'messages.use',
      'notifications.read',
      'support.use',
    ]);
  });

  it('limits prescribing to doctors and administration to nurses', () => {
    expect(rolesWith('medications.prescribe')).toEqual(['DOCTOR']);
    expect(rolesWith('medications.administer')).toEqual(['NURSE']);
    expect(rolesWith('diagnoses.manage')).toEqual(['DOCTOR']);
  });

  it('keeps clinical data away from operational roles', () => {
    const clinical =
      /^(health_reports|vitals|medical_history|diagnoses|treatment_plans|clinical_notes|lab_requests)\./;
    for (const role of [
      'FACILITY_MANAGER',
      'BRANCH_MANAGER',
      'FINANCE_OFFICER',
      'KITCHEN_MANAGER',
      'ACTIVITIES_COORDINATOR',
      'INVENTORY_OFFICER',
      'MAINTENANCE_OFFICER',
      'RECEPTIONIST',
      'TRANSPORTATION_COORDINATOR',
    ] as const) {
      expect(
        ROLE_PERMISSIONS[role].filter((p) => clinical.test(p)),
        role,
      ).toEqual([]);
    }
  });

  it('lets only pharmacists dispense and only finance refund', () => {
    expect(rolesWith('medications.dispense')).toEqual(['PHARMACIST']);
    expect(rolesWith('payments.refund')).toEqual(['FINANCE_OFFICER']);
  });

  it('keeps admins from modifying clinical records', () => {
    const clinicalWrites: Permission[] = [
      'care_plans.create',
      'health_reports.create',
      'vitals.create',
      'clinical_notes.create',
      'diagnoses.manage',
      'medications.prescribe',
      'medications.administer',
    ];
    for (const permission of clinicalWrites) {
      expect(hasPermission('ADMIN', permission)).toBe(false);
    }
  });
});
