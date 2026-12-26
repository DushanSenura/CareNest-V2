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
      'Daily reports',
      'Saved reports',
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
      'Diet requirements',
      'Meal orders',
      'Menus',
      'Meal reports',
      'Activities',
      'Activity reports',
      'Trips',
      'Calendar',
      'Shifts',
      'Appointments',
      'My work',
      'Maintenance requests',
      'Consultations',
      'Health devices',
      'AI drafts',
      'Messages',
      'Announcements',
      'Work alerts',
      'Notifications',
      'Family updates',
      'Report centre',
      'Support',
      'Help',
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
      'Visits',
      'Visitors',
      'Calls',
      'Deliveries',
      'Trips',
      'Calendar',
      'Shifts',
      'Appointments',
      'My work',
      'Rooms & beds',
      'Reservations',
      'Occupancy',
      'Buildings & categories',
      'Maintenance requests',
      'Messages',
      'Announcements',
      'Work alerts',
      'Notifications',
      'Family requests',
      'Support',
      'Help',
      'My account',
    ]);
    expect(labels('CAREGIVER')).not.toContain('Rooms & beds');
  });

  it('keeps the bottom bar short', () => {
    for (const role of ROLES) {
      const items = bottomNavigation(role, ROLE_PERMISSIONS[role]);
      expect(items, role).toHaveLength(4);
      expect(items[0]!.label).toBe('Home');
    }
  });

  it('puts each role’s own work on the bottom bar', () => {
    const bar = (role: (typeof ROLES)[number]) =>
      bottomNavigation(role, ROLE_PERMISSIONS[role]).map((item) => item.segment);
    expect(bar('SUPER_ADMIN')).toEqual(['', 'organizations', 'users', 'reports']);
    expect(bar('CAREGIVER')).toEqual(['', 'daily-care', 'residents', 'tasks']);
    expect(bar('NURSE')).toEqual(['', 'residents', 'medication-schedule', 'vitals']);
    expect(bar('GUEST')).toEqual(['', 'family', 'messages', 'requests']);
  });

  it('does not invent portals', () => {
    expect(roleOfPortal('nope')).toBeUndefined();
    expect(roleOfPortal('__proto__')).toBeUndefined();
  });
});
