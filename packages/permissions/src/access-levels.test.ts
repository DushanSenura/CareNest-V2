import { describe, expect, it } from 'vitest';
import {
  ACCESS_AREAS,
  isFixed,
  levelOf,
  permissionConflict,
  permissionsAtLevel,
  tierOf,
} from './access-levels.js';
import { PERMISSIONS } from './permissions.js';
import { ROLE_PERMISSIONS } from './matrix.js';

const area = (resource: string) => ACCESS_AREAS.find((item) => item.resource === resource)!;

describe('access levels', () => {
  it('sorts actions into levels, and treats what it does not know as Full', () => {
    expect(tierOf('residents.read')).toBe('VIEW');
    expect(tierOf('reports.export')).toBe('VIEW');
    expect(tierOf('care_plans.create')).toBe('EDIT');
    expect(tierOf('residents.update')).toBe('EDIT');
    expect(tierOf('residents.deactivate')).toBe('REMOVE');
    expect(tierOf('billing.manage')).toBe('FULL');
    expect(tierOf('admissions.approve')).toBe('FULL');
    expect(tierOf('something.unheard_of')).toBe('FULL');
  });

  it('covers every permission exactly once', () => {
    const all = ACCESS_AREAS.flatMap((item) => item.permissions.map((p) => p.key));
    expect([...all].sort()).toEqual([...PERMISSIONS].sort());
  });

  it('keeps platform, access and one-profession permissions out of reach', () => {
    for (const key of [
      'organizations.manage',
      'access_overrides.manage',
      'medications.prescribe',
      'admin_accounts.manage',
    ]) {
      expect(isFixed(key)).toBe(true);
    }
    expect(isFixed('residents.read')).toBe(false);
  });

  it('only offers the levels an area has something at', () => {
    const residents = area('residents');
    expect(residents.tiers).toContain('VIEW');
    expect(residents.tiers).toContain('REMOVE');
    // An area that only reads and manages has no Edit or Remove step.
    const reads = ACCESS_AREAS.find(
      (item) => item.tiers.join() === 'VIEW,FULL' && item.permissions.length === 2,
    );
    expect(reads).toBeDefined();
  });

  it('finds the level of a set of grants, and the grants of a level', () => {
    const residents = area('residents');
    for (const level of residents.tiers) {
      const granted = new Set(permissionsAtLevel(residents, level));
      expect(levelOf(residents, granted)).toBe(level);
    }
    expect(levelOf(residents, new Set())).toBeNull();
    // Edit without View follows no level.
    expect(levelOf(residents, new Set(['residents.update']))).toBe('CUSTOM');
    expect(permissionsAtLevel(residents, null)).toEqual([]);
  });

  it('is cumulative: each level holds everything of the one below', () => {
    const residents = area('residents');
    const view = permissionsAtLevel(residents, 'VIEW');
    const edit = permissionsAtLevel(residents, 'EDIT');
    expect(edit).toEqual(expect.arrayContaining(view));
    expect(edit.length).toBeGreaterThan(view.length);
  });

  it('knows the payroll pair must not be held together', () => {
    expect(permissionConflict(new Set(['payroll.prepare', 'payroll.approve']))).toEqual([
      'payroll.prepare',
      'payroll.approve',
    ]);
    expect(permissionConflict(new Set(['payroll.prepare', 'payroll.read']))).toBeNull();
  });

  it('is held by administrators only', () => {
    const holders = Object.entries(ROLE_PERMISSIONS)
      .filter(([, list]) => (list as readonly string[]).includes('access_overrides.manage'))
      .map(([role]) => role);
    expect(holders.sort()).toEqual(['ADMIN', 'SUPER_ADMIN']);
  });
});
