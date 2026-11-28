import { ROLES } from '@carenest/permissions';
import { describe, expect, it } from 'vitest';
import { allRoleCounts, roleSlices } from './role-slices';

const counted = ROLES.map((role, index) => ({ role, accounts: index }));

describe('role distribution', () => {
  it('lists all twenty roles, including unheld ones', () => {
    const all = allRoleCounts(ROLES, [{ role: 'NURSE', accounts: 3 }]);
    expect(all).toHaveLength(20);
    expect(all[0]).toEqual({ role: 'NURSE', accounts: 3 });
    expect(all.at(-1)?.accounts).toBe(0);
  });

  it('groups the smaller roles without losing any assignment', () => {
    const all = allRoleCounts(ROLES, counted);
    const slices = roleSlices(all);
    expect(slices).toHaveLength(6);
    expect(slices.at(-1)?.role).toBeNull();
    const sum = (items: { accounts: number }[]) => items.reduce((n, i) => n + i.accounts, 0);
    expect(sum(slices)).toBe(sum(all));
  });

  it('names every role while six or fewer are held', () => {
    const slices = roleSlices(allRoleCounts(ROLES, counted.slice(0, 7)));
    expect(slices).toHaveLength(6);
    expect(slices.every((slice) => slice.role)).toBe(true);
  });
});
