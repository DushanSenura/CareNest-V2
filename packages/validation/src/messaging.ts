/** Messages, announcements and notifications. */
import { z } from 'zod';
import { paginationQuerySchema } from './pagination.js';

const id = z.uuid('Choose one');
const required = (max: number) => z.string().trim().min(1, 'Required').max(max);
const optionalId = z.union([z.literal('').transform(() => null), z.uuid()]).nullish();
const optionalInstant = z
  .union([z.literal('').transform(() => null), z.iso.datetime({ offset: true })])
  .nullish();

export const CONVERSATION_KINDS = ['DIRECT', 'GROUP', 'DEPARTMENT', 'FAMILY'] as const;
export const NOTIFICATION_CATEGORIES = [
  'ALERT',
  'MESSAGE',
  'ANNOUNCEMENT',
  'FAMILY_UPDATE',
  'DOCUMENT',
  'VISIT',
  'REQUEST',
  'REPORT',
  'STAFF',
  'SUPPORT',
] as const;

export const startConversationSchema = z
  .strictObject({
    kind: z.enum(CONVERSATION_KINDS),
    title: z.string().trim().max(160).default(''),
    memberIds: z.array(z.uuid()).max(50).default([]),
    departmentId: optionalId,
    residentId: optionalId,
    message: required(4000),
  })
  .superRefine((value, context) => {
    const fail = (path: string, message: string) =>
      context.addIssue({ code: 'custom', path: [path], message });
    if (value.kind === 'DIRECT' && value.memberIds.length !== 1) {
      fail('memberIds', 'Choose one person');
    }
    if (value.kind === 'GROUP' && value.memberIds.length < 1) {
      fail('memberIds', 'Choose who to include');
    }
    if (value.kind === 'GROUP' && !value.title) fail('title', 'Name the conversation');
    if (value.kind === 'DEPARTMENT' && !value.departmentId) {
      fail('departmentId', 'Choose a department');
    }
    if (value.kind === 'FAMILY' && !value.residentId) fail('residentId', 'Choose a resident');
  });
export const sendMessageSchema = z.strictObject({ body: required(4000) });
/** Sent with a file as multipart form data. */
export const attachMessageSchema = z.strictObject({
  body: z.string().trim().max(4000).default(''),
});
export const conversationQuerySchema = paginationQuerySchema;
export const messageQuerySchema = paginationQuerySchema;

export const announcementSchema = z
  .strictObject({
    title: required(160),
    body: required(4000),
    facilityId: optionalId,
    branchId: optionalId,
    departmentId: optionalId,
    /** Empty means all staff in the chosen place; family accounts must be named. */
    roles: z.array(z.string().max(32)).max(20).default([]),
    /** Empty publishes now. */
    publishAt: optionalInstant,
    expiresAt: optionalInstant,
    requiresAck: z.boolean(),
  })
  .refine(
    (v) =>
      !v.expiresAt ||
      Date.parse(v.expiresAt) > (v.publishAt ? Date.parse(v.publishAt) : Date.now()),
    { path: ['expiresAt'], message: 'Expire after it is published' },
  );
export const withdrawAnnouncementSchema = z.strictObject({
  version: z.number().int().min(1),
});
export const announcementQuerySchema = paginationQuerySchema.extend({
  view: z.enum(['current', 'managed']).default('current'),
});

export const notificationQuerySchema = paginationQuerySchema.extend({
  unread: z.enum(['true']).optional(),
});
export const preferenceSchema = z.strictObject({
  preferences: z
    .array(
      z.strictObject({
        category: z.enum(NOTIFICATION_CATEGORIES),
        email: z.boolean(),
        push: z.boolean(),
      }),
    )
    .max(NOTIFICATION_CATEGORIES.length),
});
export const markReadSchema = z.strictObject({
  /** Omitted marks everything read. */
  id: id.optional(),
});

export type StartConversationInput = z.output<typeof startConversationSchema>;
export type SendMessageInput = z.output<typeof sendMessageSchema>;
export type AttachMessageInput = z.output<typeof attachMessageSchema>;
export type AnnouncementInput = z.output<typeof announcementSchema>;
export type WithdrawAnnouncementInput = z.output<typeof withdrawAnnouncementSchema>;
export type AnnouncementQuery = z.output<typeof announcementQuerySchema>;
export type NotificationQuery = z.output<typeof notificationQuerySchema>;
export type PreferenceInput = z.output<typeof preferenceSchema>;
export type MarkReadInput = z.output<typeof markReadSchema>;
