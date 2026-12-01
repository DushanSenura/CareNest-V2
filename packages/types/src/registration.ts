import type { ApplicationStatus, Confirmation, DocumentCategory } from './residents.js';

/** Step keys and field names are defined by `@carenest/validation`. */
export type RegistrationValues = Record<
  string,
  Record<string, string | boolean | Record<string, string | boolean>[]>
>;

export interface RegistrationDetail {
  id: string;
  reference: string;
  status: ApplicationStatus;
  version: number;
  facility: { id: string; name: string };
  branch: { id: string; name: string } | null;
  resident: { id: string; reference: string; status: string } | null;
  /** Only the steps the caller may see. */
  data: RegistrationValues;
  visible: string[];
  editable: string[];
  gaps: { step: string; message: string }[];
  warnings: { step: string; message: string }[];
  documents: { id: string; title: string; fileName: string; category: DocumentCategory }[];
  /** Display names of the beds, staff and documents referred to by identifier. */
  names: Record<string, string>;
  duplicateReview: { note: string; by: string; at: string } | null;
  createdBy: string;
  approvedBy: string | null;
  confirmation: Confirmation | null;
  createdAt: string;
  updatedAt: string;
}

export interface RegistrationOptions {
  beds: { id: string; label: string }[];
  staff: { userId: string; name: string; careRole: string }[];
}

export interface DuplicateMatch {
  kind: 'RESIDENT' | 'APPLICATION';
  reference: string;
  /** Withheld, with the date of birth, when the record is outside the caller's own scope. */
  name: string | null;
  dateOfBirth: string | null;
  status: string;
  matchedOn: string[];
}
