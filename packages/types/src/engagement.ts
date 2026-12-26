import type { Named } from './residents.js';

export interface ActivityEntry {
  id: string;
  facility: Named;
  title: string;
  category: string;
  description: string | null;
  activityDate: string;
  startTime: string;
  endTime: string;
  location: string | null;
  capacity: number | null;
  resources: string | null;
  leader: Named | null;
  assistants: Named[];
  status: 'PLANNED' | 'COMPLETED' | 'CANCELLED';
  outcome: string | null;
  enrolled: number;
  attended: number;
  version: number;
}

export interface ParticipantEntry {
  resident: Named;
  status: 'ENROLLED' | 'ATTENDED' | 'DECLINED' | 'ABSENT' | 'WITHDRAWN';
  engagement: string | null;
  enjoyment: number | null;
  feedback: string | null;
  recordedBy: string;
}

export interface ActivityDetail extends ActivityEntry {
  participants: ParticipantEntry[];
}

export interface EngagementProfile {
  interests: string | null;
  declines: string[];
  consentNote: string | null;
  restrictions: {
    id: string;
    categories: string[];
    reason: string;
    approvedBy: string;
    at: string;
    lifted: { by: string; at: string; note: string } | null;
  }[];
  history: {
    activityId: string;
    title: string;
    date: string;
    status: string;
    engagement: string | null;
  }[];
}

export interface EngagementReport {
  from: string;
  to: string;
  activities: number;
  attendances: number;
  residentsInvolved: number;
  residentsWithout: number;
  byCategory: { category: string; held: number; attended: number }[];
  averageEnjoyment: number | null;
}

export interface VisitEntry {
  id: string;
  facility: Named;
  resident: Named;
  visitor: { id: string; name: string; phone: string | null };
  relationship: string | null;
  purpose: string;
  visitDate: string;
  startTime: string;
  endTime: string;
  partySize: number;
  status:
    'REQUESTED' | 'APPROVED' | 'REJECTED' | 'CHECKED_IN' | 'CHECKED_OUT' | 'CANCELLED' | 'NO_SHOW';
  hoursOverride: string | null;
  passNumber: string | null;
  decisionNote: string | null;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  restricted: boolean;
  version: number;
}

export interface VisitorEntry {
  id: string;
  name: string;
  phone: string | null;
  consentOn: string | null;
  consentNote: string | null;
  visits: number;
  restrictions: {
    id: string;
    resident: Named | null;
    reason: string;
    by: string;
    at: string;
    lifted: boolean;
  }[];
}

export interface ReceptionSummary {
  today: { expected: number; onSite: number; departed: number } | null;
  awaitingApproval: number | null;
  callsToFollowUp: number | null;
  deliveriesWaiting: number | null;
  visitingHours: { facility: string; from: string | null; to: string | null }[];
}

export interface CallEntry {
  id: string;
  facility: Named;
  callerName: string;
  callerPhone: string | null;
  subject: string;
  forName: string | null;
  note: string | null;
  followUpNeeded: boolean;
  followedUp: { by: string; at: string } | null;
  receivedBy: string;
  receivedAt: string;
}

export interface DeliveryEntry {
  id: string;
  facility: Named;
  recipient: string;
  resident: Named | null;
  description: string;
  carrier: string | null;
  receivedBy: string;
  receivedAt: string;
  handed: { to: string; by: string; at: string } | null;
}

export interface TripEntry {
  id: string;
  reference: string;
  facility: Named;
  resident: Named | null;
  appointment: { id: string; title: string } | null;
  purpose: string;
  pickup: string;
  destination: string;
  tripDate: string;
  departTime: string;
  returnTime: string;
  passengers: number;
  wheelchairRequired: boolean;
  status:
    'REQUESTED' | 'APPROVED' | 'SCHEDULED' | 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  vehicle: Named | null;
  driver: Named | null;
  notes: string | null;
  outcome: string | null;
  odometerStart: number | null;
  odometerEnd: number | null;
  requestedBy: string;
  version: number;
}

export interface TripDetail extends TripEntry {
  pickedUpAt: string | null;
  droppedOffAt: string | null;
  /** Whether the caller asked for this trip. */
  requestedByMe: boolean;
  events: { id: string; status: string; note: string | null; by: string; at: string }[];
}

export interface VehicleEntry {
  /** Faults the maintenance team has not finished with. */
  faults: { reference: string; title: string; status: string }[];
  id: string;
  facility: Named;
  registration: string;
  name: string;
  seats: number;
  wheelchairSpaces: number;
  status: 'AVAILABLE' | 'OUT_OF_SERVICE' | 'RETIRED';
  serviceDueOn: string | null;
  insuranceExpiresOn: string | null;
  permitExpiresOn: string | null;
  note: string | null;
  /** Dates that are due or passed within 30 days. */
  alerts: string[];
  version: number;
}

export interface VehicleLogEntry {
  id: string;
  vehicle: string;
  trip: string | null;
  kind: string;
  loggedOn: string;
  litres: string | null;
  cost: string | null;
  odometer: number | null;
  note: string;
  by: string;
}

export interface DriverEntry {
  id: string;
  facility: Named;
  name: string;
  userId: string | null;
  phone: string | null;
  licenceClass: string | null;
  licenceExpiresOn: string;
  licence: 'OK' | 'EXPIRING' | 'EXPIRED';
  qualifications: string | null;
  active: boolean;
  version: number;
}

export interface TransportOptions {
  facilities: Named[];
  residents: (Named & { facilityId: string })[];
  /** Upcoming appointments that asked for transport and have no trip yet. */
  appointments: {
    id: string;
    title: string;
    facilityId: string;
    resident: Named | null;
    date: string;
    time: string;
    location: string | null;
    note: string | null;
  }[];
  vehicles: VehicleEntry[];
  drivers: DriverEntry[];
}

export interface TransportReport {
  from: string;
  to: string;
  trips: { status: string; count: number }[];
  distance: number;
  litres: string;
  cost: string;
}

export interface TransportSummary {
  tripsToday: number;
  requestsWaiting: number;
  vehiclesAvailable: number | null;
  driversActive: number | null;
  appointmentsNeedingTransport: number | null;
  vehicleAlerts: number | null;
}

export interface ActivityOptions {
  facilities: (Named & { today: string })[];
  residents: (Named & { facilityId: string })[];
  staff: (Named & { facilityId: string | null })[];
}

export interface VisitOptions {
  facilities: (Named & {
    today: string;
    visitingFrom: string | null;
    visitingTo: string | null;
  })[];
  residents: (Named & { facilityId: string })[];
}

export interface VisitReport {
  from: string;
  to: string;
  visits: number;
  checkedIn: number;
  visitors: number;
  outsideHours: number;
  restrictionsAdded: number;
  byStatus: { status: string; count: number }[];
}

export interface FleetAvailability {
  vehicles: { id: string; name: string; unavailable: string | null }[];
  drivers: { id: string; name: string; unavailable: string | null }[];
}
