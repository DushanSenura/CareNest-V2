import { describe, expect, it } from 'vitest';
import { disabledPermissions, FEATURE_KEYS, FEATURES, resolveFeature } from './features.js';
import { PERMISSIONS } from './permissions.js';

const none = { platform: {}, planExcludes: [], organization: {}, facility: {} };

describe('feature resolution', () => {
  it('leaves everything on until someone chooses otherwise', () => {
    expect(disabledPermissions(none).size).toBe(0);
  });

  it('lets the facility choose over the organization, beneath platform and plan', () => {
    const off = { ...none, organization: { meals: 'OFF' as const } };
    expect(resolveFeature('meals', off)).toEqual({ enabled: false, reason: 'organization' });
    const local = { ...off, facility: { meals: 'ON' as const } };
    expect(resolveFeature('meals', local)).toEqual({ enabled: true, reason: 'facility' });
    expect(resolveFeature('meals', { ...local, platform: { meals: 'OFF' } }).enabled).toBe(false);
    expect(resolveFeature('meals', { ...local, planExcludes: ['meals'] }).reason).toBe('plan');
  });

  it('keeps an opt-in feature off until it is turned on', () => {
    const optIn = { ...none, platform: { ai: 'OPT_IN' as const } };
    expect(resolveFeature('ai', optIn).enabled).toBe(false);
    expect(resolveFeature('ai', { ...optIn, organization: { ai: 'ON' } }).enabled).toBe(true);
  });

  it('switches off what depends on a switched-off feature', () => {
    const settings = { ...none, organization: { inventory: 'OFF' as const } };
    expect(resolveFeature('procurement', settings)).toEqual({
      enabled: false,
      reason: 'dependency',
    });
  });

  it('governs only real permissions, each by one feature, and no safety function', () => {
    const governed = FEATURE_KEYS.flatMap((key) => [...FEATURES[key].permissions]);
    expect(new Set(governed).size).toBe(governed.length);
    expect(governed.every((permission) => PERMISSIONS.includes(permission))).toBe(true);
    expect(
      governed.filter((permission) =>
        /^(medication|incidents|emergencies|daily_care|care_plans|residents|observations|audit)/.test(
          permission,
        ),
      ),
    ).toEqual([]);
  });
});
