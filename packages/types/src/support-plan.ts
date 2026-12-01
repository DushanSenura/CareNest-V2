export type SupportAnswers = Record<
  string,
  {
    options: string[];
    level: 'NOT_ASSESSED' | 'INDEPENDENT' | 'SOME' | 'FULL' | 'NOT_APPLICABLE';
    detail: string;
    service: string;
  }
>;

export interface SupportPlanEntry {
  id: string;
  number: number;
  status: 'DRAFT' | 'APPROVED';
  doctor: string;
  diagnosis: string;
  sections: SupportAnswers;
  reviewOn: string;
  effectiveFrom: string | null;
  effectiveUntil: string | null;
  author: string;
  createdAt: string;
  approvedBy: string | null;
  approvedAt: string | null;
  /** The nurse or doctor who confirmed the clinical instructions. */
  clinicalBy: string | null;
  clinicalAt: string | null;
  version: number;
}

export interface SupportPlanView {
  today: string;
  resident: {
    id: string;
    name: string;
    reference: string;
    dateOfBirth: string;
    room: string | null;
    /** Null when the caller may not read allergies. */
    allergies: import('./clinical.js').AllergyWarning | null;
  };
  current: SupportPlanEntry | null;
  draft: SupportPlanEntry | null;
  /** The draft changes clinical instructions that nobody has confirmed yet. */
  awaitingClinical: boolean;
  history: SupportPlanEntry[];
  may: { write: boolean; clinical: boolean; approve: boolean };
}
