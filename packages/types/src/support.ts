export interface SupportTicketSummary {
  id: string;
  number: number;
  category: string;
  priority: string;
  status: string;
  subject: string;
  from: string;
  assignee: string | null;
  escalated: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SupportTicketDetail extends SupportTicketSummary {
  description: string;
  version: number;
  entries: {
    id: string;
    kind: string;
    message: string;
    internal: boolean;
    by: string;
    mine: boolean;
    at: string;
  }[];
  /** What the caller may do with this ticket now. */
  may: { manage: boolean; reply: boolean; close: boolean; escalate: boolean };
  /** Who may be given the ticket. Empty unless the caller handles it. */
  assignees: { id: string; name: string }[];
  assigneeId: string | null;
}
