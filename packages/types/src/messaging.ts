import type { Named } from './residents.js';

export interface MessagingOptions {
  /** People the caller may start a conversation with. */
  people: (Named & { role: string })[];
  departments: Named[];
  /** Residents whose family conversations the caller may start. */
  residents: Named[];
}

export interface ConversationEntry {
  id: string;
  kind: string;
  title: string;
  resident: Named | null;
  members: string[];
  lastMessage: { by: string; body: string; at: string } | null;
  unread: number;
}

export interface MessageEntry {
  id: string;
  by: string;
  mine: boolean;
  body: string;
  file: { name: string; sizeBytes: number } | null;
  at: string;
}

export interface ConversationDetail {
  id: string;
  kind: string;
  title: string;
  resident: Named | null;
  members: { id: string; name: string; readAt: string | null }[];
  /** Newest last. */
  messages: MessageEntry[];
  earlier: boolean;
}

export interface AnnouncementEntry {
  id: string;
  title: string;
  body: string;
  audience: string;
  publishAt: string;
  expiresAt: string | null;
  requiresAck: boolean;
  status: 'PUBLISHED' | 'WITHDRAWN';
  state: 'SCHEDULED' | 'CURRENT' | 'EXPIRED' | 'WITHDRAWN';
  by: string;
  read: boolean;
  acknowledged: boolean;
  /** Counts for those who manage announcements. */
  reach: { read: number; acknowledged: number } | null;
  mayWithdraw: boolean;
  version: number;
}

export interface AnnouncementOptions {
  /** Whether the caller may address a whole organization or platform. */
  wide: boolean;
  facilities: Named[];
  branches: (Named & { facilityId: string })[];
  departments: (Named & { facilityId: string })[];
  roles: { key: string; label: string }[];
}

export interface NotificationEntry {
  id: string;
  category: string;
  title: string;
  path: string;
  createdAt: string;
  readAt: string | null;
  email: 'QUEUED' | 'SENT' | 'FAILED' | null;
  push: 'QUEUED' | 'SENT' | 'FAILED' | null;
}

export interface NotificationCounts {
  unread: number;
  messages: number;
}

export interface NotificationPreferences {
  preferences: { category: string; email: boolean; push: boolean }[];
}
