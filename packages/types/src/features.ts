export interface FeatureItem {
  key: string;
  label: string;
  description: string;
  /** Labels of the features this one needs. */
  needs: string[];
}

export interface PlatformFeaturesView {
  features: (FeatureItem & { state: 'ON' | 'OPT_IN' | 'OFF' })[];
  plans: { id: string; name: string; excluded: string[] }[];
}

export interface FeaturesView {
  facilityId: string | null;
  features: (FeatureItem & {
    /** The choice made at this level, if any. */
    choice: 'ON' | 'OFF' | null;
    enabled: boolean;
    reason: 'default' | 'platform' | 'plan' | 'organization' | 'facility' | 'dependency';
  })[];
}

export interface FeatureChange {
  id: string;
  occurredAt: string;
  actor: string | null;
  feature: string;
  change: string;
}
