import { describe, expect, it } from 'vitest';
import { pickAssignment } from './assignment.js';

const open = { status: 'ACTIVE' };
const at = (id: string, status = 'ACTIVE') => ({
  id,
  organization: open,
  facility: { status },
  branch: null,
});

describe('pickAssignment', () => {
  it('prefers the chosen role, then the first usable one', () => {
    const roles = [at('primary'), at('second')];
    expect(pickAssignment(roles, 'second')?.id).toBe('second');
    expect(pickAssignment(roles, null)?.id).toBe('primary');
    expect(pickAssignment(roles, 'removed')?.id).toBe('primary');
  });

  it('never selects a role in a suspended place', () => {
    const roles = [at('primary', 'SUSPENDED'), at('second')];
    expect(pickAssignment(roles, 'primary')?.id).toBe('second');
    expect(pickAssignment([at('only', 'INACTIVE')], 'only')).toBeUndefined();
  });
});
