export interface AlertEntry {
  id: string;
  kind: string;
  detail: string;
  resident: string | null;
  facility: string;
  /** A path inside the reader's portal. */
  path: string;
  state: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
  raisedAt: string;
  escalatedAt: string | null;
  acknowledged: { by: string; at: string } | null;
}

export interface AlertRuleEntry {
  kind: string;
  enabled: boolean;
  threshold: number;
  escalateAfterMinutes: number | null;
  approvedBy: string | null;
  /** Enabled, and approved where approval is needed. */
  active: boolean;
  mayApprove: boolean;
  version: number;
}
