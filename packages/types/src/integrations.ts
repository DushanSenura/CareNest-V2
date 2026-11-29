import type { Named } from './residents.js';

export interface PushState {
  /** False when the installation has no push keys. */
  available: boolean;
  publicKey: string | null;
  /** Browsers this account currently receives push on. */
  devices: number;
}

export interface AiStatus {
  provider: string | null;
  model: string | null;
  kinds: { kind: string; available: boolean; reason: string | null }[];
}

export interface AiOptions extends AiStatus {
  residents: Named[];
  incidents: Named[];
  reports: { key: string; title: string }[];
}

export interface AiDraftEntry {
  id: string;
  kind: string;
  status: 'DRAFT' | 'APPROVED' | 'REJECTED';
  title: string;
  output: string;
  reviewedText: string | null;
  provider: string;
  model: string;
  sources: { type: string; count: number };
  requestedBy: string;
  createdAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  version: number;
}

export interface ConsultationEntry {
  id: string;
  resident: Named;
  clinician: Named;
  date: string;
  startTime: string;
  durationMinutes: number;
  reason: string;
  status: string;
  invited: string | null;
  consent: { by: string; at: string } | null;
  /** Null for readers without access to clinical notes. */
  notes: string | null;
  followUpOn: string | null;
  cancelReason: string | null;
  /** Whether the caller is the clinician. */
  mine: boolean;
  version: number;
}

export interface ConsultationOptions {
  residents: Named[];
  clinicians: Named[];
  relatives: (Named & { residentId: string })[];
  /** False: no video provider is connected. */
  videoAvailable: boolean;
}

export interface DeviceEntry {
  id: string;
  name: string;
  model: string;
  serialNumber: string;
  status: 'ACTIVE' | 'DISABLED';
  facility: Named;
  resident: Named | null;
  batteryPercent: number | null;
  lastSeenAt: string | null;
  /** Assigned and active, but silent for more than a day. */
  silent: boolean;
  /** False when the resident's consent to device monitoring is no longer in force. */
  consented: boolean;
  version: number;
}

export interface DeviceOptions {
  facilities: Named[];
  residents: (Named & { facilityId: string; consent: boolean })[];
}

export interface DeviceKey {
  id: string;
  /** Shown once. */
  key: string;
}

export interface DeviceReadingEntry {
  id: string;
  type: string;
  value: number;
  quality: 'PLAUSIBLE' | 'OUT_OF_RANGE' | 'DELAYED';
  measuredAt: string;
  receivedAt: string;
}

export interface DeviceDetail extends DeviceEntry {
  readings: DeviceReadingEntry[];
  history: { action: string; by: string; at: string }[];
}

export interface ReadingsAccepted {
  accepted: number;
  duplicates: number;
}
