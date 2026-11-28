import { ROLE_PERMISSIONS, ROLES } from '@carenest/permissions';
import { describe, expect, it } from 'vitest';
import { bottomNavigation, pagesFor, portalPath, roleOfPortal } from './config';

const labels = (role: (typeof ROLES)[number]) =>
  pagesFor(ROLE_PERMISSIONS[role]).map((page) => page.label);

describe('navigation', () => {
  it('gives all twenty roles a home, their account and their own portal', () => {
    for (const role of ROLES) {
      expect(labels(role)[0]).toBe('Home');
      expect(labels(role)).toContain('My account');
      expect(roleOfPortal(portalPath(role).slice(1))).toBe(role);
    }
  });

  it('shows management pages only to roles that may use them', () => {
    expect(labels('SUPER_ADMIN')).toContain('Organizations');
    expect(labels('ADMIN')).not.toContain('Organizations');
    expect(labels('HR_MANAGER')).toContain('Accounts');
    expect(labels('BRANCH_MANAGER')).toContain('Facilities & branches');
    expect(labels('NURSE')).toEqual([
      'Home',
      'Residents',
      'Daily care',
      'Care plans',
      'Tasks',
      'Shift handover',
      'Care reports',
      'Clinical records',
      'Vital signs',
      'Alert limits',
      'Escalations',
      'Laboratory',
      'Clinical reports',
      'Medication schedule',
      'Prescriptions',
      'Administration records',
      'Dispensing',
      'Medication catalogue',
      'Medication stock',
      'Stock movements',
      'Medication reports',
      'Rehabilitation plans',
      'Therapy sessions',
      'Assistive equipment',
      'Incidents',
      'Emergency alerts',
      'My account',
    ]);
    expect(labels('KITCHEN_MANAGER')).not.toContain('Care reports');
    expect(labels('HR_MANAGER')).not.toContain('Residents');
    expect(labels('SUPER_ADMIN')).not.toContain('Residents');
    expect(labels('SUPER_ADMIN')).not.toContain('Admissions');
    expect(labels('RECEPTIONIST')).toEqual([
      'Home',
      'Residents',
      'Admissions',
      'Enquiries',
      'Emergency alerts',
      'Rooms & beds',
      'Reservations',
      'Occupancy',
      'Buildings & categories',
      'My account',
    ]);
    expect(labels('CAREGIVER')).not.toContain('Rooms & beds');
  });

  it('keeps the bottom bar short', () => {
    for (const role of ROLES) {
      expect(bottomNavigation(ROLE_PERMISSIONS[role]).length).toBeLessThanOrEqual(4);
    }
  });

  it('does not invent portals', () => {
    expect(roleOfPortal('nope')).toBeUndefined();
    expect(roleOfPortal('__proto__')).toBeUndefined();
  });
});
