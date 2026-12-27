/** Switching optional features for the platform, plans, organizations and facilities. */
import { FEATURE_KEYS, type FeatureKey } from '@carenest/permissions';
import { z } from 'zod';

export const featureKeySchema = z.enum(FEATURE_KEYS as [FeatureKey, ...FeatureKey[]]);

export const platformFeatureSchema = z.strictObject({ state: z.enum(['ON', 'OPT_IN', 'OFF']) });

export const planFeaturesSchema = z.strictObject({
  excluded: z.array(featureKeySchema).max(FEATURE_KEYS.length),
});

export const featureChoiceSchema = z.strictObject({
  /** Left out for the organization's own choice. */
  facilityId: z.uuid().optional(),
  /** `INHERIT` removes the choice. */
  choice: z.enum(['ON', 'OFF', 'INHERIT']),
});

export const featureQuerySchema = z.strictObject({ facilityId: z.uuid().optional() });

export type PlatformFeatureInput = z.infer<typeof platformFeatureSchema>;
export type PlanFeaturesInput = z.infer<typeof planFeaturesSchema>;
export type FeatureChoiceInput = z.infer<typeof featureChoiceSchema>;
export type FeatureQuery = z.infer<typeof featureQuerySchema>;
