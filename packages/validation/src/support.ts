/** Support tickets. */
import { z } from 'zod';
import { paginationQuerySchema } from './pagination.js';

const required = (max: number) => z.string().trim().min(1, 'Required').max(max);
const version = z.number().int().min(1);

export const SUPPORT_CATEGORIES = [
  'ACCOUNT',
  'ACCESS',
  'TECHNICAL',
  'BILLING',
  'TRAINING',
  'OTHER',
] as const;
export const SUPPORT_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export const SUPPORT_STATUSES = ['OPEN', 'IN_PROGRESS', 'WAITING', 'RESOLVED', 'CLOSED'] as const;

export const supportTicketSchema = z.strictObject({
  category: z.enum(SUPPORT_CATEGORIES, 'Choose one'),
  priority: z.enum(SUPPORT_PRIORITIES, 'Choose one'),
  subject: required(160),
  description: required(4000),
});
export const supportReplySchema = z.strictObject({
  message: required(4000),
  /** Seen by those who handle the ticket, never by the person who raised it. */
  internal: z.boolean().default(false),
  version,
});
export const supportUpdateSchema = z.strictObject({
  version,
  status: z.enum(SUPPORT_STATUSES),
  priority: z.enum(SUPPORT_PRIORITIES),
  assigneeId: z.union([z.literal('').transform(() => null), z.uuid()]).nullable(),
});
export const supportEscalateSchema = z.strictObject({ version, reason: required(1000) });
export const supportCloseSchema = z.strictObject({ version });
export const supportQuerySchema = paginationQuerySchema.extend({
  view: z.enum(['mine', 'managed']).default('mine'),
  status: z.enum(SUPPORT_STATUSES).optional(),
  priority: z.enum(SUPPORT_PRIORITIES).optional(),
});

export type SupportTicketInput = z.infer<typeof supportTicketSchema>;
export type SupportReplyInput = z.infer<typeof supportReplySchema>;
export type SupportUpdateInput = z.infer<typeof supportUpdateSchema>;
export type SupportEscalateInput = z.infer<typeof supportEscalateSchema>;
export type SupportCloseInput = z.infer<typeof supportCloseSchema>;
export type SupportQuery = z.infer<typeof supportQuerySchema>;
