import type { Named } from './residents.js';

export interface MaintenanceOptions {
  facilities: (Named & { today: string })[];
  rooms: (Named & { facilityId: string })[];
  assets: (Named & { facilityId: string })[];
  contractors: Named[];
  staff: (Named & { facilityId: string | null })[];
  suppliers: Named[];
  beds: (Named & { facilityId: string; roomId: string })[];
  vehicles: (Named & { facilityId: string })[];
}

export interface AssetEntry {
  id: string;
  facility: Named;
  tag: string;
  name: string;
  category: string;
  serialNumber: string | null;
  room: Named | null;
  location: string | null;
  supplier: Named | null;
  purchasedOn: string | null;
  purchaseCost: string | null;
  currency: string | null;
  warrantyExpiresOn: string | null;
  condition: 'GOOD' | 'FAIR' | 'POOR' | 'OUT_OF_ORDER';
  underRepair: boolean;
  retiredOn: string | null;
  note: string | null;
  assignedTo: string | null;
  disposalMethod: string | null;
  version: number;
}

export interface AssetDetail extends AssetEntry {
  documents: import('./inventory.js').RecordDocumentEntry[];
  /** A QR image of the asset tag, as a data URL. */
  qr: string;
  events: { id: string; kind: string; note: string; by: string; at: string }[];
  workOrders: { id: string; reference: string; title: string; status: string; dueOn: string }[];
}

export interface MaintenanceRequestEntry {
  id: string;
  reference: string;
  facility: Named;
  title: string;
  description: string;
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  room: Named | null;
  asset: Named | null;
  bed: Named | null;
  vehicle: Named | null;
  area: string | null;
  status: 'OPEN' | 'ACCEPTED' | 'DECLINED' | 'DONE' | 'CANCELLED';
  requestedBy: string;
  requestedByMe: boolean;
  decisionNote: string | null;
  workOrder: { id: string; reference: string; status: string } | null;
  createdAt: string;
  version: number;
}

export interface WorkOrderEntry {
  id: string;
  reference: string;
  facility: Named;
  title: string;
  kind: 'REPAIR' | 'PREVENTIVE' | 'INSPECTION' | 'SERVICE';
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  room: Named | null;
  asset: Named | null;
  bed: Named | null;
  vehicle: Named | null;
  area: string | null;
  assignee: Named | null;
  contractor: Named | null;
  dueOn: string;
  overdue: boolean;
  takesRoomOut: boolean;
  status: 'OPEN' | 'IN_PROGRESS' | 'ON_HOLD' | 'COMPLETED' | 'VERIFIED' | 'CANCELLED';
  version: number;
}

export interface WorkOrderDetail extends WorkOrderEntry {
  request: { id: string; reference: string; requestedBy: string } | null;
  outcome: string | null;
  completedBy: string | null;
  verifiedBy: string | null;
  mayVerify: boolean;
  checks: { position: number; label: string; result: string | null; note: string | null }[];
  costs: { id: string; description: string; amount: string; currency: string; by: string }[];
  events: { id: string; status: string; note: string | null; by: string; at: string }[];
}

export interface ScheduleEntry {
  id: string;
  facility: Named;
  title: string;
  kind: string;
  room: Named | null;
  asset: Named | null;
  everyDays: number;
  nextDueOn: string;
  due: boolean;
  checklist: string[];
  active: boolean;
  version: number;
}

export interface ContractorEntry {
  id: string;
  name: string;
  trade: string;
  phone: string | null;
  email: string | null;
  active: boolean;
  version: number;
}

export interface MaintenanceSummary {
  openRequests: number;
  urgent: number;
  openOrders: number;
  overdue: number;
  assignedToMe: number;
  awaitingVerification: number;
  schedulesDue: number | null;
  assetsOutOfOrder: number;
  warrantiesEnding: number;
}

export interface MaintenanceReport {
  from: string;
  to: string;
  raised: number;
  completed: number;
  /** Completed on or before the due date. */
  onTime: number;
  byKind: { kind: string; count: number }[];
  costs: { currency: string; amount: string }[];
}
