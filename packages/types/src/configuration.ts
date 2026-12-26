export interface OrganizationSettingsView {
  organization: string;
  displayName: string | null;
  hasLogo: boolean;
  defaultTimezone: string | null;
  offlineCare: boolean;
  carePlanSecondReview: boolean;
  version: number;
  storage: { usedBytes: number; limitBytes: number | null };
}

export interface BackupPolicyView {
  everyHours: number;
  keepDays: number;
  version: number;
}
