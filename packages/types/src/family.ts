import type { Named } from './residents.js';

export interface FamilyLinkEntry {
  id: string;
  resident: Named;
  account: { id: string; name: string; email: string; status: string };
  relationship: string;
  basis: 'RESIDENT_CONSENT' | 'LEGAL_AUTHORITY';
  basisNote: string | null;
  scopes: string[];
  expiresOn: string | null;
  expired: boolean;
  status: 'ACTIVE' | 'REVOKED';
  /** False when the consent this link rests on is no longer in force. */
  effective: boolean;
  createdBy: string;
  createdAt: string;
  revoked: { by: string; at: string; reason: string } | null;
  version: number;
}

export interface FamilyOptions {
  residents: (Named & { sharingConsent: boolean; photoConsent: boolean })[];
  accounts: (Named & { email: string })[];
}

export interface FamilyLinkResult {
  id: string;
  /** Shown once, for a newly created account. */
  temporaryPassword: string | null;
}

/** One family login asked for at registration, and what happened when the resident was admitted. */
export interface FamilyLoginOutcome {
  name: string;
  email: string;
  /** Shown once, when an account was created. */
  temporaryPassword: string | null;
  /** Why no account was created, when none was. */
  skipped: string | null;
}

export interface AdmitResult {
  familyLogins: FamilyLoginOutcome[];
}

export interface FamilyUpdateEntry {
  id: string;
  resident: Named;
  kind: string;
  title: string;
  body: string;
  photo: { documentId: string; title: string } | null;
  status: 'DRAFT' | 'PUBLISHED' | 'WITHDRAWN';
  author: string;
  authoredByMe: boolean;
  publishedBy: string | null;
  publishedAt: string | null;
  withdrawnNote: string | null;
  version: number;
}

export interface ShareableDocument {
  id: string;
  title: string;
  category: string;
  createdAt: string;
  shared: { by: string; at: string } | null;
}

export interface FamilyResidentSummary {
  resident: Named;
  facility: string;
  relationship: string;
  scopes: string[];
}

/** Only what the family member's link allows; everything else is null. */
export interface FamilyOverview extends FamilyResidentSummary {
  visitingHours: { from: string | null; to: string | null };
  updates: {
    id: string;
    kind: string;
    title: string;
    body: string;
    photoId: string | null;
    publishedAt: string;
  }[];
  appointments:
    { id: string; title: string; date: string; time: string; location: string | null }[] | null;
  activities: { title: string; date: string; startTime: string; status: string }[] | null;
  /** Consultations this person has been invited to. */
  consultations:
    { id: string; date: string; time: string; clinician: string; status: string }[] | null;
  visits:
    | {
        id: string;
        date: string;
        startTime: string;
        endTime: string;
        status: string;
        passNumber: string | null;
        note: string | null;
        mine: boolean;
        version: number;
      }[]
    | null;
  billing: {
    invoices: {
      id: string;
      number: string;
      issuedOn: string;
      dueOn: string;
      currency: string;
      total: string;
      balance: string;
      lines: { description: string; amount: string }[];
    }[];
    receipts: {
      number: string;
      receivedOn: string;
      currency: string;
      amount: string;
      method: string;
    }[];
    onlinePayment: boolean;
  } | null;
  documents: { id: string; title: string; fileName: string; sharedAt: string }[] | null;
  consents: { type: string; decision: string; effectiveOn: string }[];
}

export interface FamilyRequestEntry {
  id: string;
  resident: Named;
  from: string;
  kind: string;
  subject: string;
  message: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  replies: { id: string; by: string; mine: boolean; message: string; at: string }[];
  createdAt: string;
  version: number;
}
